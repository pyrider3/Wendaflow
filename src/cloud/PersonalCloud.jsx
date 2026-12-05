import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  cloudRequest,
  queuedJobs,
  putJob,
  removeJob,
  signature,
  fingerprint,
  downloadJSON,
} from './client.mjs';
import {
  readAutoSyncPreference,
  writeAutoSyncPreference,
  shouldAutoSyncLocalCanvas,
  classifyOutboxJob,
  resolveConflictStrategy,
} from './syncHelpers.mjs';
import './personal-cloud.css';

const sigOf = (name, state) =>
  signature(String(name || '').trim(), state || { nodes: [], collapsedIds: [] });

export function PersonalCloud({
  base,
  current,
  changeToken,
  activeNodeCount = 0,
  activeTrashed = false,
  getSnapshot,
  canReceive,
  onOpen,
  onAttach,
  onDetach = null,
  onLogout,
  onNew,
  onStateChange,
  actionsRef,
  showTrigger = true,
  localCanvases = [],
  localUploadCount = 0,
  localLinkedDocs = null,
  collectBatchTargets = null,
  onAfterBatchUpload = null,
}) {
  const say = (zh, en) =>
    String(localStorage.getItem('wendaflow-ui-language') || 'zh-CN').startsWith('zh') ? zh : en;

  const [open, setOpen] = useState(false);
  const [user, setUser] = useState(null);
  const [mode, setMode] = useState('login');
  const [busy, setBusy] = useState(false);
  const [loadingDocId, setLoadingDocId] = useState(null);
  const [batchProgress, setBatchProgress] = useState(null);
  const [autoSync, setAutoSync] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState(() => say('未登录', 'Not signed in'));
  const [documents, setDocuments] = useState([]);
  const [history, setHistory] = useState(null);
  const [recovery, setRecovery] = useState('');
  const [conflict, setConflict] = useState(null);
  const [remoteUpdate, setRemoteUpdate] = useState(false);

  const userRef = useRef(null);
  const latest = useRef({});
  const running = useRef(false);
  const mounted = useRef(true);
  const baselines = useRef(new Map());
  const revisions = useRef(new Map());
  const authEpoch = useRef(0);
  const autoUploadInFlight = useRef(new Set());
  const documentsRef = useRef([]);
  const conflictedKeysRef = useRef(new Set());
  const pendingQueueFlushRef = useRef(null);
  const pendingCanvasSwitchRef = useRef(null);
  const broadcastRef = useRef(null);

  latest.current = {
    current,
    localCanvases,
    conflict,
    getSnapshot,
    canReceive,
    onOpen,
    onAttach,
    onDetach,
    onLogout,
    onNew,
    onStateChange,
    collectBatchTargets,
    onAfterBatchUpload,
    busy,
    say,
  };

  const api = (path, body) => cloudRequest(base, path, body, userRef.current?.id);

  function broadcastSync(owner, docId, revision) {
    try {
      broadcastRef.current?.postMessage({ type: 'cloud-saved', owner, id: docId, revision });
    } catch {}
  }

  useEffect(() => {
    latest.current.onStateChange?.({ user, documents, status, autoSync });
  }, [user, documents, status, autoSync]);

  async function primeBaseline() {
    const c = latest.current.current;
    if (c?.cloud?.owner === userRef.current?.id && c.cloud.fingerprint && !baselines.current.has(c.cloud.id)) {
      const state = await latest.current.getSnapshot(false, c.id);
      if ((await fingerprint(c.name, state)) === c.cloud.fingerprint) {
        baselines.current.set(c.cloud.id, sigOf(c.name, state));
      }
    }
  }

  async function pruneStaleOutbox(docs) {
    const owner = userRef.current?.id;
    if (!owner || !Array.isArray(docs)) return;
    const locals = latest.current.localCanvases || [];
    const jobs = (await queuedJobs()).filter((j) => j.owner === owner);
    let pruned = false;
    for (const job of jobs) {
      const verdict = classifyOutboxJob(job, docs, locals, owner);
      if (verdict === 'keep') continue;
      pruned = true;
      await removeJob(job.key);
      conflictedKeysRef.current.delete(job.key);
      if (latest.current.conflict?.key === job.key) {
        setConflict(null);
        setError('');
      }
      if (verdict === 'drop-deleted') {
        latest.current.onDetach?.(job.id, owner);
      }
    }
    const deletedIds = new Set(docs.filter((d) => d?.deleted).map((d) => d.id));
    if (deletedIds.size > 0) {
      const candidates = locals.length ? locals : latest.current.current ? [latest.current.current] : [];
      for (const canvas of candidates) {
        if (canvas?.cloud?.owner === owner && deletedIds.has(canvas.cloud.id)) {
          latest.current.onDetach?.(canvas.cloud.id, owner);
          revisions.current.delete(canvas.cloud.id);
          baselines.current.delete(canvas.cloud.id);
          const key = `${owner}:${canvas.cloud.id}`;
          conflictedKeysRef.current.delete(key);
          if (latest.current.conflict?.key === key) {
            setConflict(null);
            setError('');
          }
          pruned = true;
        }
      }
    }
    if (pruned && conflictedKeysRef.current.size === 0 && mounted.current) {
      const remaining = (await queuedJobs()).filter((j) => j.owner === owner);
      if (remaining.length === 0) {
        setStatus(latest.current.say('已同步到云端', 'Synced to cloud'));
        setError('');
      }
    }
  }

  async function refresh() {
    if (!userRef.current) return [];
    await primeBaseline();
    const result = await api('documents');
    if (!mounted.current) return [];
    documentsRef.current = result.documents;
    setDocuments(result.documents);
    await pruneStaleOutbox(result.documents);
    if (!mounted.current || !userRef.current) return result.documents;
    const c = latest.current.current;
    if (c?.cloud?.owner === userRef.current?.id) {
      const remote = result.documents.find((d) => d.id === c.cloud.id);
      const newer = !!remote && !remote.deleted && remote.revision > (revisions.current.get(c.cloud.id) || c.cloud.revision);
      setRemoteUpdate(newer);
      if (newer && latest.current.canReceive && baselines.current.has(c.cloud.id) && !running.current) {
        const pending = (await queuedJobs()).some(
          (j) => j.owner === userRef.current?.id && j.id === c.cloud.id,
        );
        const baseline = baselines.current.get(c.cloud.id);
        if (!pending && sigOf(c.name, await latest.current.getSnapshot(false, c.id)) === baseline) {
          const owner = userRef.current.id;
          const data = await api(`documents/${c.cloud.id}`);
          if (
            latest.current.current?.id === c.id &&
            latest.current.canReceive &&
            userRef.current?.id === owner &&
            sigOf(latest.current.current.name, await latest.current.getSnapshot(false, c.id)) === baseline
          ) {
            const opened = await latest.current.onOpen(data, owner);
            const loaded = opened?.state || opened || data.state;
            const localId = opened?.localId || `cloud-${owner}-${data.id}`;
            baselines.current.set(data.id, sigOf(data.name, loaded));
            revisions.current.set(data.id, data.revision);
            conflictedKeysRef.current.delete(`${owner}:${data.id}`);
            latest.current.onAttach(localId, {
              owner,
              id: data.id,
              revision: data.revision,
              fingerprint: await fingerprint(data.name, loaded),
            });
            setRemoteUpdate(false);
            setStatus(latest.current.say('已同步到云端', 'Synced to cloud'));
          }
        }
      }
    } else {
      setRemoteUpdate(false);
    }
    return result.documents;
  }

  async function flush() {
    if (!userRef.current) return;
    if (running.current) {
      await running.current;
      return;
    }
    let release;
    running.current = new Promise((resolve) => {
      release = resolve;
    });
    const owner = userRef.current.id;
    const epoch = authEpoch.current;
    try {
      if (documentsRef.current.length > 0) {
        await pruneStaleOutbox(documentsRef.current);
      }
      for (const job of (await queuedJobs()).filter((j) => j.owner === owner)) {
        if (epoch !== authEpoch.current) break;
        if (conflictedKeysRef.current.has(job.key)) continue;
        if (documentsRef.current.length > 0) {
          const verdict = classifyOutboxJob(job, documentsRef.current, latest.current.localCanvases || [], owner);
          if (verdict !== 'keep') {
            await removeJob(job.key);
            if (verdict === 'drop-deleted') latest.current.onDetach?.(job.id, owner);
            continue;
          }
        }
        const baseRevision = revisions.current.get(job.id) ?? job.baseRevision;
        try {
          setStatus(latest.current.say('同步中…', 'Syncing…'));
          const saved = await api(`documents/${job.id}`, {
            name: job.name,
            state: job.state,
            baseRevision,
          });
          if (epoch !== authEpoch.current) break;
          revisions.current.set(job.id, saved.revision);
          baselines.current.set(job.id, sigOf(job.name, job.state));
          const pending = (await queuedJobs()).find((j) => j.key === job.key);
          if (pending?.stamp === job.stamp) await removeJob(job.key);
          else if (pending) await putJob({ ...pending, baseRevision: saved.revision });
          latest.current.onAttach(
            job.localId,
            {
              owner,
              id: job.id,
              revision: saved.revision,
              fingerprint: await fingerprint(job.name, job.state),
            },
            job.id,
          );
          broadcastSync(owner, job.id, saved.revision);
          setStatus(latest.current.say('已同步到云端', 'Synced to cloud'));
          setError('');
        } catch (e) {
          if (e.status === 409) {
            let remote = null;
            try {
              remote = await api(`documents/${job.id}`);
            } catch (fetchErr) {
              if (fetchErr?.status === 404) {
                await removeJob(job.key);
                conflictedKeysRef.current.delete(job.key);
                latest.current.onDetach?.(job.id, owner);
                continue;
              }
            }
            if (epoch !== authEpoch.current) break;
            const strategy = remote
              ? resolveConflictStrategy({
                  jobSignature: sigOf(job.name, job.state),
                  remoteSignature: sigOf(remote.name, remote.state),
                  remoteDeleted: !!remote.deleted,
                  baselineSignature: baselines.current.get(job.id) || null,
                })
              : 'conflict';

            if (strategy === 'drop-deleted') {
              await removeJob(job.key);
              conflictedKeysRef.current.delete(job.key);
              latest.current.onDetach?.(job.id, owner);
              if (latest.current.conflict?.key === job.key) setConflict(null);
              setError('');
              setStatus(latest.current.say('已同步到云端', 'Synced to cloud'));
              void refresh().catch(() => {});
              continue;
            }

            if (strategy === 'already-synced') {
              revisions.current.set(job.id, remote.revision);
              baselines.current.set(job.id, sigOf(remote.name, remote.state));
              const pending = (await queuedJobs()).find((j) => j.key === job.key);
              if (pending?.stamp === job.stamp) await removeJob(job.key);
              else if (pending) await putJob({ ...pending, baseRevision: remote.revision });
              conflictedKeysRef.current.delete(job.key);
              latest.current.onAttach(
                job.localId,
                {
                  owner,
                  id: job.id,
                  revision: remote.revision,
                  fingerprint: await fingerprint(remote.name, remote.state),
                },
                job.id,
              );
              if (latest.current.conflict?.key === job.key) setConflict(null);
              setRemoteUpdate(false);
              setError('');
              setStatus(latest.current.say('已同步到云端', 'Synced to cloud'));
              continue;
            }

            if (strategy === 'retry-rebase') {
              try {
                const rebased = await api(`documents/${job.id}`, {
                  name: job.name,
                  state: job.state,
                  baseRevision: remote.revision,
                });
                if (epoch !== authEpoch.current) break;
                revisions.current.set(job.id, rebased.revision);
                baselines.current.set(job.id, sigOf(job.name, job.state));
                const pending = (await queuedJobs()).find((j) => j.key === job.key);
                if (pending?.stamp === job.stamp) await removeJob(job.key);
                else if (pending) await putJob({ ...pending, baseRevision: rebased.revision });
                conflictedKeysRef.current.delete(job.key);
                latest.current.onAttach(
                  job.localId,
                  {
                    owner,
                    id: job.id,
                    revision: rebased.revision,
                    fingerprint: await fingerprint(job.name, job.state),
                  },
                  job.id,
                );
                broadcastSync(owner, job.id, rebased.revision);
                if (latest.current.conflict?.key === job.key) setConflict(null);
                setRemoteUpdate(false);
                setError('');
                setStatus(latest.current.say('已同步到云端', 'Synced to cloud'));
                continue;
              } catch {
                // Server changed concurrently during rebase; fall through to interactive conflict card.
              }
            }

            conflictedKeysRef.current.add(job.key);
            setConflict({
              ...job,
              remoteRevision: remote?.revision ?? null,
              remoteUpdated: remote?.updated ?? null,
            });
            setStatus(latest.current.say('版本冲突 · 请选择处理方式', 'Conflict · action needed'));
            setError('');
            continue;
          }
          setStatus(
            e.status === 401
              ? latest.current.say('登录已过期 · 本地已保留', 'Session expired · kept locally')
              : latest.current.say('待同步 · 本地已保留', 'Pending sync · kept locally'),
          );
          setError(e.message);
          break;
        }
      }
    } finally {
      running.current = false;
      release();
    }
  }

  async function run(fn) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(e.message);
    } finally {
      if (mounted.current) setBusy(false);
    }
  }

  useEffect(() => {
    mounted.current = true;
    api('session')
      .then(async (result) => {
        if (!mounted.current) return;
        userRef.current = result.user;
        setUser(result.user);
        if (result.user) {
          setAutoSync(readAutoSyncPreference(localStorage, result.user.id));
          setStatus(latest.current.say('已登录', 'Signed in'));
          await refresh();
          await flush();
        }
      })
      .catch(() => setStatus(latest.current.say('云端暂不可用', 'Cloud unavailable')));

    const online = () => {
      if (userRef.current) {
        void refresh().catch(() => {});
        void flush();
      } else {
        api('session')
          .then(async (result) => {
            userRef.current = result.user;
            setUser(result.user);
            if (result.user) {
              setAutoSync(readAutoSyncPreference(localStorage, result.user.id));
              await refresh();
              await flush();
            }
          })
          .catch(() => {});
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        pendingQueueFlushRef.current?.();
      } else if (document.visibilityState === 'visible' && userRef.current) {
        void refresh().catch(() => {});
        void flush();
      }
    };
    const onPageHide = () => {
      pendingQueueFlushRef.current?.();
    };
    let bc = null;
    if (typeof BroadcastChannel === 'function') {
      try {
        bc = new BroadcastChannel('wendaflow-cloud-sync');
        broadcastRef.current = bc;
        bc.onmessage = (event) => {
          const msg = event?.data;
          if (msg?.type === 'cloud-saved' && msg.owner && msg.owner === userRef.current?.id) {
            if (msg.id && Number.isFinite(msg.revision)) {
              const known = revisions.current.get(msg.id) || 0;
              if (msg.revision > known) {
                void refresh().catch(() => {});
              }
            }
          }
        };
      } catch {}
    }
    const timer = setInterval(() => {
      if (userRef.current) {
        void refresh().catch(() => {});
        void flush();
      }
    }, 15000);
    window.addEventListener('online', online);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      mounted.current = false;
      clearInterval(timer);
      window.removeEventListener('online', online);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
      try {
        bc?.close();
      } catch {}
      broadcastRef.current = null;
    };
  }, []);

  // Flush any pending debounced edits cleanly when switching to a different canvas.
  useEffect(() => {
    const prev = pendingCanvasSwitchRef.current;
    if (prev && prev.canvasId !== current?.id) {
      pendingCanvasSwitchRef.current = null;
      prev.flushNow();
    }
  }, [current?.id]);

  // Incremental auto-sync for canvases already linked to Personal Cloud (true 1200ms debounce).
  useEffect(() => {
    if (!user || !current?.cloud || current.cloud.owner !== user.id) return undefined;
    const c = current;
    const owner = user.id;
    const docId = c.cloud.id;
    const key = `${owner}:${docId}`;
    if (conflictedKeysRef.current.has(key)) return undefined;
    const epoch = authEpoch.current;
    let flushed = false;
    const queue = async () => {
      if (flushed) return;
      flushed = true;
      try {
        if (epoch !== authEpoch.current || userRef.current?.id !== owner) return;
        if (conflictedKeysRef.current.has(key)) return;
        const liveCanvas = (latest.current.localCanvases || []).find((item) => item.id === c.id) || latest.current.current;
        if (liveCanvas?.id === c.id && liveCanvas?.cloud?.id !== docId) return;
        if (latest.current.current?.id === c.id) {
          await primeBaseline();
        }
        const state = await latest.current.getSnapshot(false, c.id);
        if (!state || !Array.isArray(state.nodes)) return;
        if (epoch !== authEpoch.current || userRef.current?.id !== owner) return;
        const activeName = liveCanvas?.id === c.id ? liveCanvas.name : c.name;
        const sig = sigOf(activeName, state);
        if (baselines.current.get(docId) === sig) return;
        const existing = (await queuedJobs()).find((j) => j.key === key);
        if (existing && sigOf(existing.name, existing.state) === sig) {
          void flush();
          return;
        }
        await putJob({
          key,
          owner,
          id: docId,
          localId: c.id,
          baseRevision: revisions.current.get(docId) ?? c.cloud.revision,
          name: activeName,
          state,
          stamp: crypto.randomUUID(),
        });
        setStatus(latest.current.say('待同步', 'Pending sync'));
        void flush();
      } catch (e) {
        setError(e.message);
        setStatus(latest.current.say('同步失败 · 请导出备份', 'Sync failed · export backup'));
      }
    };
    const flushNow = () => {
      clearTimeout(timer);
      if (pendingQueueFlushRef.current === flushNow) pendingQueueFlushRef.current = null;
      if (pendingCanvasSwitchRef.current?.flushNow === flushNow) pendingCanvasSwitchRef.current = null;
      void queue();
    };
    const timer = setTimeout(flushNow, 1200);
    pendingQueueFlushRef.current = flushNow;
    pendingCanvasSwitchRef.current = { canvasId: c.id, flushNow };
    return () => {
      clearTimeout(timer);
      if (pendingQueueFlushRef.current === flushNow) pendingQueueFlushRef.current = null;
    };
  }, [user?.id, current?.id, current?.cloud?.id, current?.name, changeToken]);

  // Opt-in automatic upload for new / edited local canvases when Auto-Sync is enabled.
  useEffect(() => {
    if (
      !shouldAutoSyncLocalCanvas({
        enabled: autoSync,
        userId: user?.id,
        canvas: current,
        nodeCount: activeNodeCount,
        trashed: activeTrashed,
      })
    ) {
      return undefined;
    }
    const localId = current.id;
    const owner = user.id;
    const inflightKey = `${owner}:${localId}`;
    if (autoUploadInFlight.current.has(inflightKey)) return undefined;
    const epoch = authEpoch.current;
    const timer = setTimeout(async () => {
      if (epoch !== authEpoch.current || userRef.current?.id !== owner) return;
      const live = latest.current.current;
      if (!live || live.id !== localId || live.cloud) return;
      if (autoUploadInFlight.current.has(inflightKey) || running.current) return;
      autoUploadInFlight.current.add(inflightKey);
      try {
        const state = await latest.current.getSnapshot(false);
        if (epoch !== authEpoch.current || userRef.current?.id !== owner) return;
        if (!Array.isArray(state?.nodes) || state.nodes.length === 0) return;
        const safeName = (live.name || latest.current.say('未命名画布', 'Untitled')).trim().slice(0, 160) || 'Untitled';
        setStatus(latest.current.say('自动同步中…', 'Auto-syncing…'));
        const docId = crypto.randomUUID();
        const saved = await api(`documents/${docId}`, {
          name: safeName,
          state,
          baseRevision: 0,
        });
        if (epoch !== authEpoch.current || userRef.current?.id !== owner) return;
        baselines.current.set(docId, sigOf(safeName, state));
        revisions.current.set(docId, saved.revision);
        latest.current.onAttach(localId, {
          owner,
          id: docId,
          revision: saved.revision,
          fingerprint: await fingerprint(safeName, state),
        });
        broadcastSync(owner, docId, saved.revision);
        setStatus(latest.current.say('已同步到云端', 'Synced to cloud'));
        setError('');
        await refresh();
      } catch (e) {
        if (mounted.current) {
          setError(e.message);
          setStatus(latest.current.say('待同步 · 本地已保留', 'Pending sync · kept locally'));
        }
      } finally {
        autoUploadInFlight.current.delete(inflightKey);
      }
    }, 1400);
    return () => clearTimeout(timer);
  }, [autoSync, user?.id, current?.id, current?.cloud?.id, activeNodeCount, activeTrashed, changeToken]);

  useEffect(() => {
    if (!open) return;
    const escape = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        if (!recovery) setOpen(false);
      }
    };
    window.addEventListener('keydown', escape, true);
    return () => window.removeEventListener('keydown', escape, true);
  }, [open, recovery]);

  async function auth(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    await run(async () => {
      const result = await api(mode, {
        username: form.get('username'),
        password: form.get('password'),
        recoveryKey: form.get('recoveryKey'),
      });
      authEpoch.current++;
      userRef.current = result.user;
      setUser(result.user);
      setAutoSync(readAutoSyncPreference(localStorage, result.user.id));
      setRecovery(result.recoveryKey || '');
      setStatus(latest.current.say('已登录', 'Signed in'));
      await refresh();
      await flush();
    });
  }

  async function upload(copy = false) {
    const c = latest.current.current;
    const owner = userRef.current?.id;
    if (!c) throw Error(latest.current.say('请先打开一张画布', 'Open a canvas first'));
    if (!owner) throw Error(latest.current.say('请先登录个人云端账号', 'Sign in first'));
    const oldCloudId = c.cloud?.owner === owner ? c.cloud.id : null;
    const state = await latest.current.getSnapshot(true, c.id);
    const id = crypto.randomUUID();
    const baseName = (c.name || latest.current.say('未命名画布', 'Untitled')).trim();
    const name = (copy ? `${baseName}${latest.current.say(' · 冲突副本', ' · Conflict copy')}` : baseName).slice(0, 160) || 'Untitled';
    const saved = await api(`documents/${id}`, { name, state, baseRevision: 0 });
    baselines.current.set(id, sigOf(name, state));
    revisions.current.set(id, saved.revision);
    latest.current.onAttach(c.id, {
      owner,
      id,
      revision: saved.revision,
      fingerprint: await fingerprint(name, state),
    });
    if (oldCloudId) {
      const oldKey = `${owner}:${oldCloudId}`;
      await removeJob(oldKey);
      conflictedKeysRef.current.delete(oldKey);
    }
    if (conflict && (copy || conflict.localId === c.id || conflict.id === oldCloudId)) {
      await removeJob(conflict.key);
      conflictedKeysRef.current.delete(conflict.key);
      setConflict(null);
    }
    broadcastSync(owner, id, saved.revision);
    setError('');
    setStatus(latest.current.say('已同步到云端', 'Synced to cloud'));
    await refresh();
  }

  async function resolveConflictOverwrite() {
    const item = latest.current.conflict;
    const owner = userRef.current?.id;
    if (!item || !owner) return;
    const useLive = latest.current.current?.id === item.localId;
    const rawName = useLive ? latest.current.current.name : item.name;
    const name = String(rawName || latest.current.say('未命名画布', 'Untitled')).trim().slice(0, 160) || 'Untitled';
    const state = useLive ? await latest.current.getSnapshot(true, item.localId) : item.state;
    const remote = await api(`documents/${item.id}`);
    const saved = await api(`documents/${item.id}`, {
      name,
      state,
      baseRevision: remote.revision,
      deleted: false,
    });
    revisions.current.set(item.id, saved.revision);
    baselines.current.set(item.id, sigOf(saved.name, state));
    await removeJob(item.key);
    conflictedKeysRef.current.delete(item.key);
    latest.current.onAttach(
      item.localId,
      {
        owner,
        id: item.id,
        revision: saved.revision,
        fingerprint: await fingerprint(saved.name, state),
      },
      item.id,
    );
    broadcastSync(owner, item.id, saved.revision);
    setConflict(null);
    setRemoteUpdate(false);
    setError('');
    setStatus(latest.current.say('已以本机覆盖云端', 'Cloud updated from this device'));
    await refresh();
  }

  async function resolveConflictUseRemote() {
    const item = latest.current.conflict;
    if (!item) return;
    await removeJob(item.key);
    conflictedKeysRef.current.delete(item.key);
    setConflict(null);
    setError('');
    await load({ id: item.id, name: item.name }, { force: true });
  }

  async function resolveConflictSaveCopy() {
    const item = latest.current.conflict;
    const owner = userRef.current?.id;
    if (!item || !owner) return;
    if (latest.current.current?.id === item.localId) {
      await upload(true);
      return;
    }
    const id = crypto.randomUUID();
    const baseName = String(item.name || latest.current.say('未命名画布', 'Untitled')).trim();
    const name = `${baseName}${latest.current.say(' · 冲突副本', ' · Conflict copy')}`.slice(0, 160) || 'Untitled';
    const saved = await api(`documents/${id}`, { name, state: item.state, baseRevision: 0 });
    baselines.current.set(id, sigOf(name, item.state));
    revisions.current.set(id, saved.revision);
    await removeJob(item.key);
    conflictedKeysRef.current.delete(item.key);
    broadcastSync(owner, id, saved.revision);
    setConflict(null);
    setError('');
    setStatus(latest.current.say('已另存云端副本', 'Saved as cloud copy'));
    await refresh();
  }

  async function resolveConflictDismiss() {
    const item = latest.current.conflict;
    if (!item) return;
    await removeJob(item.key);
    conflictedKeysRef.current.delete(item.key);
    setConflict(null);
    setError('');
    setStatus(latest.current.say('已忽略冲突 · 本地已保留', 'Conflict dismissed · kept locally'));
    await refresh();
  }

  async function uploadAllLocal() {
    const owner = userRef.current?.id;
    if (!owner) throw Error(latest.current.say('请先登录个人云端账号', 'Sign in first'));
    const targets = (await latest.current.collectBatchTargets?.()) || [];
    if (!targets.length) {
      setStatus(latest.current.say('本地画布已全部同步', 'All local canvases are synced'));
      return;
    }
    const epoch = authEpoch.current;
    let uploaded = 0;
    let skipped = 0;
    let failed = 0;
    let firstError = '';
    try {
      for (let i = 0; i < targets.length; i += 1) {
        if (epoch !== authEpoch.current || userRef.current?.id !== owner) break;
        const target = targets[i];
        setBatchProgress({ done: i, total: targets.length, name: target.name });
        try {
          const loaded = await target.readState();
          if (!loaded?.state || !Array.isArray(loaded.state.nodes) || loaded.state.nodes.length === 0) {
            skipped += 1;
            continue;
          }
          const safeName =
            (loaded.name || target.name || latest.current.say('未命名画布', 'Untitled')).trim().slice(0, 160) ||
            'Untitled';
          const docId = crypto.randomUUID();
          const saved = await api(`documents/${docId}`, {
            name: safeName,
            state: loaded.state,
            baseRevision: 0,
          });
          if (epoch !== authEpoch.current || userRef.current?.id !== owner) break;
          baselines.current.set(docId, sigOf(safeName, loaded.state));
          revisions.current.set(docId, saved.revision);
          const cloudMeta = {
            owner,
            id: docId,
            revision: saved.revision,
            fingerprint: await fingerprint(safeName, loaded.state),
          };
          await target.onLinked(cloudMeta);
          uploaded += 1;
        } catch (err) {
          failed += 1;
          if (!firstError) firstError = `${target.name}: ${err.message}`;
          if (err.status === 401 || (err.status === 413 && /100 MB|200/.test(err.message || ''))) {
            break;
          }
        }
      }
    } finally {
      if (mounted.current) setBatchProgress(null);
    }
    await latest.current.onAfterBatchUpload?.();
    await refresh();
    if (failed > 0) {
      setStatus(
        latest.current.say(
          `已上传 ${uploaded} 张，失败 ${failed} 张`,
          `Uploaded ${uploaded}, failed ${failed}`,
        ),
      );
      setError(firstError);
    } else if (uploaded > 0) {
      setStatus(
        skipped > 0
          ? latest.current.say(
              `已上传 ${uploaded} 张（跳过 ${skipped} 张空白画布）`,
              `Uploaded ${uploaded} (${skipped} empty skipped)`,
            )
          : latest.current.say(`已上传 ${uploaded} 张画布`, `Uploaded ${uploaded} canvases`),
      );
      setError('');
    } else {
      setStatus(latest.current.say('没有需要上传的非空画布', 'No non-empty canvases to upload'));
    }
  }

  async function load(document, { force = false } = {}) {
    const owner = userRef.current?.id;
    if (!owner) throw Error(latest.current.say('请先登录个人云端账号', 'Sign in first'));
    const epoch = authEpoch.current;
    setLoadingDocId(document.id);
    try {
      const data = await api(`documents/${document.id}`);
      const jobs = await queuedJobs();
      const pending = jobs.find((j) => j.owner === owner && j.id === data.id);
      const local = latest.current.current;
      if (
        !force &&
        (pending ||
          (local?.cloud?.id === data.id &&
            baselines.current.has(data.id) &&
            sigOf(local.name, await latest.current.getSnapshot(true, local.id)) !== baselines.current.get(data.id)))
      ) {
        throw Error(
          latest.current.say(
            '当前存在未同步修改。请先“另存云端副本”或导出当前 WDF，再载入云端版本。',
            'Unsynced local edits detected. Save a cloud copy or export WDF before loading the cloud version.',
          ),
        );
      }
      if (epoch !== authEpoch.current) return false;
      const opened = await latest.current.onOpen(data, owner);
      const loaded = opened?.state || opened || data.state;
      const localId = opened?.localId || `cloud-${owner}-${data.id}`;
      baselines.current.set(data.id, sigOf(data.name, loaded));
      revisions.current.set(data.id, data.revision);
      const key = `${owner}:${data.id}`;
      await removeJob(key);
      conflictedKeysRef.current.delete(key);
      if (latest.current.conflict?.key === key) setConflict(null);
      latest.current.onAttach(localId, {
        owner,
        id: data.id,
        revision: data.revision,
        fingerprint: await fingerprint(data.name, loaded),
      });
      setRemoteUpdate(false);
      setOpen(false);
      setError('');
      setStatus(latest.current.say('已同步到云端', 'Synced to cloud'));
      return true;
    } finally {
      if (mounted.current) setLoadingDocId(null);
    }
  }

  async function logout() {
    const owner = userRef.current?.id;
    const c = latest.current.current;
    if (documentsRef.current.length > 0) {
      await pruneStaleOutbox(documentsRef.current);
    }
    if (c?.cloud?.owner === owner && !conflictedKeysRef.current.has(`${owner}:${c.cloud.id}`)) {
      const state = await latest.current.getSnapshot(true, c.id);
      if (baselines.current.get(c.cloud.id) !== sigOf(c.name, state)) {
        await putJob({
          key: `${owner}:${c.cloud.id}`,
          owner,
          id: c.cloud.id,
          localId: c.id,
          baseRevision: revisions.current.get(c.cloud.id) ?? c.cloud.revision,
          name: c.name,
          state,
          stamp: crypto.randomUUID(),
        });
      }
    }
    await flush();
    if ((await queuedJobs()).some((j) => j.owner === owner)) {
      throw Error(
        latest.current.say(
          '仍有待同步修改，请同步或另存副本后再退出',
          'Unsynced changes remain. Sync or save a copy before signing out.',
        ),
      );
    }
    await api('logout', {});
    authEpoch.current++;
    await latest.current.onLogout(owner);
    userRef.current = null;
    setUser(null);
    setAutoSync(false);
    setDocuments([]);
    documentsRef.current = [];
    setHistory(null);
    setConflict(null);
    setStatus(latest.current.say('未登录', 'Not signed in'));
    setMode('login');
    baselines.current.clear();
    revisions.current.clear();
    autoUploadInFlight.current.clear();
    conflictedKeysRef.current.clear();
  }

  const toggleAutoSync = () => {
    const next = !autoSync;
    setAutoSync(next);
    if (userRef.current?.id) writeAutoSyncPreference(localStorage, userRef.current.id, next);
  };

  if (actionsRef) {
    actionsRef.current = {
      openDocument: async (doc) => {
        setError('');
        try {
          return await load(doc);
        } catch (err) {
          setError(err.message);
          throw err;
        }
      },
      openPanel: () => {
        setOpen(true);
        if (userRef.current) void refresh().catch((e) => setError(e.message));
      },
      refresh: () => (userRef.current ? refresh() : Promise.resolve([])),
      uploadAllLocal: () => run(uploadAllLocal),
      toggleAutoSync,
    };
  }

  const formatDocTime = (iso) => {
    if (!iso) return '';
    try {
      const date = new Date(iso);
      const diff = Date.now() - date.getTime();
      if (diff >= 0 && diff < 60_000) return say('刚刚', 'Just now');
      if (diff >= 0 && diff < 3_600_000) return say(`${Math.floor(diff / 60_000)} 分钟前`, `${Math.floor(diff / 60_000)}m ago`);
      return date.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    } catch {
      return '';
    }
  };

  const cloudCurrent = current?.cloud?.owner === user?.id && !!user;
  const activeDocs = documents.filter((d) => !d.deleted);
  const deletedDocs = documents.filter((d) => d.deleted);

  const openFromList = (d, isCurrent, hasNewer) => {
    if (d.deleted) return;
    if (isCurrent && !hasNewer) {
      setOpen(false);
      return;
    }
    void run(() => load(d));
  };

  const renderDocCard = (d) => {
    const isCurrent = current?.cloud?.owner === user?.id && current?.cloud?.id === d.id;
    const localLink = localLinkedDocs?.get?.(d.id);
    const localRev = isCurrent
      ? revisions.current.get(d.id) || current?.cloud?.revision || 0
      : localLink?.revision || 0;
    const hasNewer = !d.deleted && localRev > 0 && d.revision > localRev;
    const isLocalSynced = !d.deleted && (isCurrent || Boolean(localLink));
    const isLoading = loadingDocId === d.id;

    return (
      <div
        className={`cloud-doc-card ${isCurrent ? 'is-current' : ''} ${d.deleted ? 'is-deleted' : ''}`}
        key={d.id}
      >
        <button
          type="button"
          className="cloud-doc-main"
          disabled={busy || !!d.deleted}
          onClick={() => openFromList(d, isCurrent, hasNewer)}
        >
          <span className="cloud-doc-title-row">
            <strong className="cloud-doc-name">{d.name}</strong>
            {hasNewer ? (
              <span className="cloud-badge is-update">{say('有新版本', 'Update')}</span>
            ) : isCurrent ? (
              <span className="cloud-badge is-current">{say('当前已打开', 'Open')}</span>
            ) : isLocalSynced ? (
              <span className="cloud-badge is-synced">{say('已同步', 'Synced')}</span>
            ) : d.deleted ? (
              <span className="cloud-badge is-deleted">{say('回收站', 'Deleted')}</span>
            ) : null}
          </span>
          <small className="cloud-doc-meta">
            {d.deleted
              ? say('已移入云端回收站 · 可从历史恢复', 'In cloud trash · restore from history')
              : `${say(`第 ${d.revision} 版`, `Rev ${d.revision}`)} · ${formatDocTime(d.updated)}`}
          </small>
        </button>

        <div className="cloud-doc-actions">
          {!d.deleted && (
            <button
              type="button"
              className={`cloud-open-btn ${hasNewer ? 'cloud-primary' : isCurrent ? 'is-current' : 'is-open'}`}
              disabled={busy}
              onClick={() => openFromList(d, isCurrent, hasNewer)}
            >
              {isLoading
                ? say('载入中…', 'Opening…')
                : hasNewer
                  ? say('载入更新', 'Update')
                  : isCurrent
                    ? say('查看', 'View')
                    : say('打开', 'Open')}
            </button>
          )}
          <button
            type="button"
            className="cloud-sub-btn"
            disabled={busy}
            onClick={() =>
              run(async () => setHistory({ document: d, ...(await api(`documents/${d.id}/history`)) }))
            }
          >
            {say('历史', 'History')}
          </button>
          {!d.deleted && (
            <button
              type="button"
              className="cloud-sub-btn is-danger"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  const owner = userRef.current?.id;
                  const data = await api(`documents/${d.id}`);
                  await api(`documents/${d.id}`, { ...data, baseRevision: data.revision, deleted: true });
                  if (owner) {
                    const key = `${owner}:${d.id}`;
                    await removeJob(key);
                    conflictedKeysRef.current.delete(key);
                    revisions.current.delete(d.id);
                    baselines.current.delete(d.id);
                    if (latest.current.conflict?.key === key) {
                      setConflict(null);
                      setError('');
                    }
                    latest.current.onDetach?.(d.id, owner);
                  }
                  await refresh();
                })
              }
            >
              {say('删除', 'Delete')}
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      {showTrigger && (
        <button
          type="button"
          className="quiet-button cloud-account-button"
          onClick={() => {
            setOpen(!open);
            if (user) void refresh().catch((e) => setError(e.message));
          }}
          aria-label={say('个人云端', 'Personal Cloud')}
          title={user ? (cloudCurrent ? status : user.username) : say('登录云端', 'Sign in to Cloud')}
        >
          <span aria-hidden="true">☁</span>
          <span className="cloud-account-label">
            {user ? (cloudCurrent ? status : user.username) : say('登录云端', 'Cloud')}
          </span>
        </button>
      )}

      {open &&
        createPortal(
          <div
            className="personal-cloud-overlay"
            onPointerDown={(e) => {
              e.stopPropagation();
              if (e.target === e.currentTarget && !recovery) setOpen(false);
            }}
          >
            <section
              className="personal-cloud sx"
              role="dialog"
              aria-modal="true"
              aria-label={say('个人云端', 'Personal Cloud')}
              onKeyDown={(e) => {
                if (e.key === 'Tab') {
                  const items = [
                    ...e.currentTarget.querySelectorAll('button:not(:disabled),input,select,a[href]'),
                  ].filter((el) => el.offsetParent !== null);
                  const first = items[0];
                  const last = items.at(-1);
                  if (e.shiftKey && document.activeElement === first) {
                    e.preventDefault();
                    last?.focus();
                  } else if (!e.shiftKey && document.activeElement === last) {
                    e.preventDefault();
                    first?.focus();
                  }
                }
              }}
            >
              <header>
                <div>
                  <h2>{user ? say('个人云空间', 'Personal Cloud') : say('让思路，随你切换设备', 'Keep your thoughts in sync')}</h2>
                </div>
                <button
                  type="button"
                  className="cloud-close-btn"
                  aria-label={say('关闭云端面板', 'Close cloud panel')}
                  disabled={!!recovery}
                  onClick={() => setOpen(false)}
                >
                  ×
                </button>
              </header>

              {!user ? (
                <>
                  <div className="cloud-tabs">
                    {[
                      ['login', say('登录', 'Sign in')],
                      ['register', say('注册', 'Create account')],
                      ['recover', say('找回账号', 'Recover')],
                    ].map(([id, label]) => (
                      <button
                        type="button"
                        key={id}
                        className={mode === id ? 'active' : ''}
                        onClick={() => {
                          setMode(id);
                          setError('');
                        }}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <form onSubmit={auth}>
                    <label>
                      {say('用户名', 'Username')}
                      <input
                        autoFocus
                        name="username"
                        autoComplete="username"
                        pattern="[a-zA-Z0-9_\-]{3,32}"
                        required
                        minLength={3}
                        maxLength={32}
                      />
                    </label>
                    {mode === 'recover' && (
                      <label>
                        {say('恢复密钥', 'Recovery key')}
                        <input name="recoveryKey" autoComplete="off" required />
                      </label>
                    )}
                    <label>
                      {mode === 'recover' ? say('新密码', 'New password') : say('密码', 'Password')}
                      <input
                        name="password"
                        type="password"
                        autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                        minLength={12}
                        maxLength={256}
                        required
                      />
                    </label>
                    <button type="submit" className="cloud-primary" disabled={busy}>
                      {busy
                        ? say('请稍候…', 'Please wait…')
                        : mode === 'register'
                          ? say('创建个人账号', 'Create account')
                          : mode === 'recover'
                            ? say('重设密码并登录', 'Reset password & sign in')
                            : say('登录', 'Sign in')}
                    </button>
                  </form>
                  <p className="cloud-muted">
                    {say(
                      '登录后可在顶部画布列表直接打开云端画布，并可一键上传本地画布或开启自动同步。密码至少 12 位。',
                      'Once signed in, cloud canvases appear right inside your canvas switcher. Passwords require at least 12 characters.',
                    )}
                  </p>
                </>
              ) : (
                <>
                  <div className="cloud-identity">
                    <span className="cloud-user-pill">
                      <span className="cloud-user-dot" aria-hidden="true" />
                      <strong>{user.username}</strong>
                    </span>
                    <span className="cloud-status-text">{status === say('已登录', 'Signed in') ? '' : status}</span>
                    <button
                      type="button"
                      className="cloud-signout-btn"
                      disabled={busy || !!recovery}
                      onClick={() => run(logout)}
                    >
                      {say('退出登录', 'Sign out')}
                    </button>
                  </div>

                  {recovery ? (
                    <div className="cloud-recovery">
                      <h3>{say('请保存恢复密钥', 'Save your recovery key')}</h3>
                      <p>
                        {say(
                          '忘记密码时需要它。密钥只在这里显示一次，请保存到安全的位置。重新找回账号后旧密钥失效。',
                          'Keep this key safe. It is shown only once and is required to reset your password. Resetting your password rotates the key.',
                        )}
                      </p>
                      <code>{recovery}</code>
                      <button
                        type="button"
                        onClick={() =>
                          downloadJSON(
                            { username: user.username, recoveryKey: recovery },
                            'wendaflow-recovery-key.json',
                          )
                        }
                      >
                        {say('下载恢复密钥', 'Download recovery key')}
                      </button>
                      <button type="button" className="cloud-primary" onClick={() => setRecovery('')}>
                        {say('我已妥善保存', 'I have saved the key')}
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="cloud-toolbar">
                        <button
                          type="button"
                          className="cloud-primary"
                          disabled={busy || (!!current?.cloud && !cloudCurrent)}
                          onClick={() =>
                            run(async () => {
                              if (!current) {
                                await onNew();
                                setOpen(false);
                              } else {
                                await upload(false);
                              }
                            })
                          }
                        >
                          {!current
                            ? say('新建本地画布', 'New local canvas')
                            : cloudCurrent
                              ? say('另存云端副本', 'Save cloud copy')
                              : say('上传当前画布', 'Upload current canvas')}
                        </button>

                        {(localUploadCount > 0 || batchProgress) && (
                          <button
                            type="button"
                            className="cloud-batch-btn"
                            disabled={busy}
                            onClick={() => run(uploadAllLocal)}
                          >
                            {batchProgress
                              ? say(
                                  `正在上传 ${batchProgress.done + 1} / ${batchProgress.total}…`,
                                  `Uploading ${batchProgress.done + 1} / ${batchProgress.total}…`,
                                )
                              : say(
                                  `上传全部本地画布 (${localUploadCount})`,
                                  `Upload all local (${localUploadCount})`,
                                )}
                          </button>
                        )}

                        <button
                          type="button"
                          className="cloud-refresh-btn"
                          disabled={busy}
                          onClick={() => run(refresh)}
                        >
                          {say('刷新', 'Refresh')}
                        </button>
                      </div>

                      <div className="cloud-autosync-row">
                        <div className="cloud-autosync-copy">
                          <strong>{say('自动同步本地画布', 'Auto-sync local canvases')}</strong>
                          <small>
                            {say(
                              '开启后，新建或编辑本地画布会自动上传到云端',
                              'Automatically upload new or edited local canvases',
                            )}
                          </small>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={autoSync}
                          aria-label={say('自动同步本地画布', 'Auto-sync local canvases')}
                          className={`cloud-switch ${autoSync ? 'is-on' : ''}`}
                          onClick={toggleAutoSync}
                        >
                          <span className="cloud-switch-thumb" aria-hidden="true" />
                        </button>
                      </div>

                      {remoteUpdate && !conflict && (
                        <p className="cloud-warning">
                          {say(
                            '当前画布有云端更新，请点击下方「载入更新」。未同步的本地修改会被保护。',
                            'A newer cloud version is available. Tap Update below. Unsynced local edits are protected.',
                          )}
                        </p>
                      )}

                      {conflict && (
                        <div className="cloud-warning cloud-conflict-card" role="status">
                          <p className="cloud-conflict-title">
                            {say('另一台设备已更新「', 'Another device updated “')}
                            <strong>{conflict.name}</strong>
                            {say('」。本地修改已保留，请选择处理方式：', '”. Local edits are preserved. Choose how to resolve:')}
                          </p>
                          <p className="cloud-conflict-hint">
                            {say(
                              '覆盖云端不会丢失云端旧版，随时可在「历史」中找回。',
                              'Overwriting keeps the previous cloud revision in Version History.',
                            )}
                          </p>
                          <div className="cloud-conflict-actions">
                            <button
                              type="button"
                              className="cloud-primary"
                              disabled={busy}
                              onClick={() => run(resolveConflictOverwrite)}
                            >
                              {say('以本机覆盖云端', 'Use this device')}
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => run(resolveConflictUseRemote)}
                            >
                              {say('载入云端版本', 'Load cloud')}
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => run(resolveConflictSaveCopy)}
                            >
                              {say('另存副本', 'Save copy')}
                            </button>
                            <button
                              type="button"
                              className="cloud-sub-btn"
                              disabled={busy}
                              onClick={() => run(resolveConflictDismiss)}
                            >
                              {say('忽略', 'Dismiss')}
                            </button>
                          </div>
                        </div>
                      )}

                      {history ? (
                        <div className="cloud-history">
                          <button type="button" onClick={() => setHistory(null)}>
                            {say('← 返回画布列表', '← Back to canvases')}
                          </button>
                          <h3>
                            {history.document.name}
                            {say(' · 历史版本', ' · Version history')}
                          </h3>
                          <p className="cloud-muted">
                            {say(
                              '最多保留最近 30 版，每张画布历史总量最多 24 MB。恢复会创建新版本。',
                              'Up to 30 revisions and 24 MB of history per canvas. Restoring creates a new revision.',
                            )}
                          </p>
                          <div className="cloud-list">
                            {history.versions.map((v) => (
                              <div className="cloud-row" key={v.revision}>
                                <span>
                                  {say(`第 ${v.revision} 版`, `Revision ${v.revision}`)}
                                  <small>
                                    {new Date(v.updated).toLocaleString()}
                                    {v.deleted ? say(' · 已删除', ' · Deleted') : ''}
                                  </small>
                                </span>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    run(async () => {
                                      const d = await api(`documents/${history.document.id}`);
                                      await api(`documents/${d.id}/restore`, {
                                        revision: v.revision,
                                        baseRevision: d.revision,
                                      });
                                      setHistory(null);
                                      await refresh();
                                      setStatus(say('已恢复 · 点击打开载入', 'Restored · tap Open'));
                                    })
                                  }
                                >
                                  {say('恢复此版', 'Restore')}
                                </button>
                              </div>
                            ))}
                          </div>
                        </div>
                      ) : (
                        <div className="cloud-list-section">
                          <div className="cloud-list-header">
                            <span>{say('云端画布', 'Cloud canvases')}</span>
                            <small>{activeDocs.length}</small>
                          </div>
                          <div className="cloud-list">
                            {activeDocs.length ? (
                              activeDocs.map(renderDocCard)
                            ) : (
                              <p className="cloud-empty">
                                {say(
                                  '还没有云端画布。点击上方按钮上传当前或全部本地画布。',
                                  'No cloud canvases yet. Upload your current or all local canvases above.',
                                )}
                              </p>
                            )}
                            {deletedDocs.length > 0 && (
                              <details className="cloud-trash-section">
                                <summary>
                                  {say('云端回收站', 'Cloud trash')} · {deletedDocs.length}
                                </summary>
                                <div className="cloud-trash-list">{deletedDocs.map(renderDocCard)}</div>
                              </details>
                            )}
                          </div>
                        </div>
                      )}

                      <footer>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            run(async () =>
                              downloadJSON(await api('backup'), 'wendaflow-personal-backup.json'),
                            )
                          }
                        >
                          {say('下载完整备份', 'Download full backup')}
                        </button>
                        <label className="cloud-import">
                          {say('从备份恢复', 'Restore backup')}
                          <input
                            type="file"
                            accept="application/json,.json"
                            disabled={busy}
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              e.target.value = '';
                              if (file) {
                                void run(async () => {
                                  if (file.size > 110 * 1024 * 1024) {
                                    throw Error(say('备份文件过大', 'Backup file too large'));
                                  }
                                  const data = JSON.parse(await file.text());
                                  if (
                                    data.format !== 'wendaflow-personal-backup' ||
                                    data.version !== 1 ||
                                    !Array.isArray(data.documents)
                                  ) {
                                    throw Error(
                                      say('不是有效的个人云端备份', 'Not a valid personal cloud backup'),
                                    );
                                  }
                                  let count = 0;
                                  for (const doc of data.documents) {
                                    await api(`documents/${crypto.randomUUID()}`, {
                                      name: `${doc.name}${say(' · 恢复', ' · Restored')}`,
                                      state: doc.state,
                                      baseRevision: 0,
                                      deleted: !!doc.deleted,
                                    });
                                    count++;
                                  }
                                  await refresh();
                                  setStatus(say(`已恢复 ${count} 张画布`, `Restored ${count} canvases`));
                                });
                              }
                            }}
                          />
                        </label>
                      </footer>
                      <p className="cloud-muted cloud-footnote">
                        {say(
                          '每账号最多 200 张画布、100 MB；单张最大 12 MB。模型密钥仅保存在本机。',
                          'Up to 200 canvases and 100 MB per account (12 MB per canvas). Model API keys stay local.',
                        )}
                      </p>
                    </>
                  )}
                </>
              )}
              {error && (
                <p role="alert" className="cloud-error">
                  {error}
                </p>
              )}
            </section>
          </div>,
          document.body,
        )}
    </>
  );
}
