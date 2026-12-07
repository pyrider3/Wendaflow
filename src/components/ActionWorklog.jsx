import React, { useEffect, useMemo, useState } from "react";
import "./action-worklog.css";

const NOISE_PATTERNS = [
  /已启动\s*$/,
  /已记录执行前的工作区状态/,
  /已为本次运行建立文件快照/,
  /此任务从零开始/,
  /Starting from scratch/i,
  /执行代理已就绪/,
  /Antigravity 已就绪/,
  /^(thread|turn|item)\s*[·.]\s*(started|completed)$/i,
  /执行代理状态已更新/,
];

function cleanLine(raw) {
  let text = String(raw || "").trim();
  if (!text) return "";
  // Unwrap raw JSON error objects like {"type":"error","message":"Reconnecting..."}
  if (text.startsWith("{") && text.endsWith("}")) {
    try {
      const parsed = JSON.parse(text);
      const msg = parsed?.message || parsed?.error?.message || parsed?.error || parsed?.text;
      if (typeof msg === "string" && msg.trim()) text = msg.trim();
    } catch {}
  }
  // Strip noisy Rust / ISO log prefixes like `2026-12-06T13:49:09.432225Z ERROR codex_api::...:`
  text = text.replace(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z\s+(?:ERROR|WARN|INFO|DEBUG)\s+[\w:]+:\s*/i, "");
  return text.trim();
}

function isNoise(event, text) {
  if (!text) return true;
  if (event.type === "config") return true;
  if (event.meta?.tool) return false;
  if (event.type === "status" || event.type === "message" || event.type === "terminal") {
    if (NOISE_PATTERNS.some((re) => re.test(text))) return true;
  }
  return false;
}

function formatDuration(startedAt, completedAt, nowMs) {
  if (!startedAt) return "";
  const start = Date.parse(startedAt);
  if (!Number.isFinite(start)) return "";
  const end = completedAt ? Date.parse(completedAt) : nowMs;
  const sec = Math.max(1, Math.round((end - start) / 1000));
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return s ? `${m}m ${s}s` : `${m}m`;
}

function StepGlyph({ kind }) {
  if (kind === "read" || kind === "ls") {
    return <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 2.5h6l3 3v8a1 1 0 0 1-1 1h-8a1 1 0 0 1-1-1v-10a1 1 0 0 1 1-1zM9.5 2.5v3h3" /></svg>;
  }
  if (kind === "grep" || kind === "find") {
    return <svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="4" /><path d="m10.2 10.2 3.3 3.3" /></svg>;
  }
  if (kind === "edit" || kind === "write" || kind === "file") {
    return <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M11.2 2.4 13.6 4.8 5.8 12.6 2.8 13.2l.6-3z" /></svg>;
  }
  if (kind === "bash" || kind === "command") {
    return <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3.5 5 3 3-3 3M8 11.5h4.5" /></svg>;
  }
  if (kind === "thinking") {
    return <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2.2 9.4 6l3.8 1.4-3.8 1.4L8 12.6 6.6 8.8 2.8 7.4 6.6 6z" /></svg>;
  }
  if (kind === "error") {
    return <svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="5.5" /><path d="M8 5.2v3.3M8 10.8h.01" /></svg>;
  }
  return <svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="2.2" /></svg>;
}

function buildSteps(events = [], answerText = "") {
  const answerTrim = String(answerText || "").trim();
  const steps = [];
  for (const event of events) {
    if (event.type === "config") continue;
    if (event.meta?.tool) {
      const { tool, target, state, result, diff } = event.meta;
      steps.push({
        id: event.id,
        kind: tool,
        isTool: true,
        target: String(target || event.text || ""),
        state: state || "done",
        result: result ? String(result) : "",
        diff,
        count: 1,
      });
      continue;
    }
    const text = cleanLine(event.text);
    if (isNoise(event, text)) continue;
    // Don't repeat the final answer (or its streamed text deltas) inside the worklog.
    if (event.type === "message" && answerTrim && (text === answerTrim || answerTrim.includes(text))) {
      continue;
    }
    const kind = event.type === "thinking"
      ? "thinking"
      : event.type === "stderr"
        ? "error"
        : event.type === "command"
          ? "bash"
          : event.type === "file"
            ? "edit"
            : event.type === "user"
              ? "user"
              : "note";
    const prev = steps[steps.length - 1];
    // Merge adjacent thinking fragments into a single clean thought block.
    if (kind === "thinking" && prev?.kind === "thinking") {
      prev.text = `${prev.text}\n${text}`;
      continue;
    }
    // Deduplicate identical consecutive lines (e.g. reconnect attempts or stderr+terminal echo).
    if (prev && prev.text === text && (prev.kind === kind || (kind === "note" && prev.kind === "error") || (kind === "error" && prev.kind === "note"))) {
      if (kind === "error") prev.kind = "error";
      prev.count += 1;
      continue;
    }
    // Skip a redundant terminal echo if the exact same error text already appeared right before.
    if (kind === "note" && steps.some((s) => s.kind === "error" && s.text === text)) continue;
    steps.push({ id: event.id, kind, isTool: false, text, state: kind === "error" ? "error" : "done", count: 1 });
  }
  return steps;
}

export function ActionWorklog({
  node,
  events = [],
  terminal = "",
  open,
  onToggle,
  answerText = "",
  variant = "chat",
  tr,
}) {
  const running = node.status === "running";
  const failed = node.status === "failed";
  const stopped = node.status === "stopped";
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!running) return undefined;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [running]);

  const steps = useMemo(() => buildSteps(events, answerText), [events, answerText]);
  const duration = formatDuration(node.execution?.startedAt, node.execution?.completedAt, nowMs);

  const verbs = {
    read: tr("读取", "Read"),
    grep: tr("搜索", "Search"),
    find: tr("查找", "Find"),
    ls: tr("列出", "List"),
    edit: tr("修改", "Edit"),
    write: tr("写入", "Write"),
    bash: tr("运行", "Run"),
  };

  // Compute Codex-style concise summary line.
  const summaryLabel = useMemo(() => {
    const fileOps = steps.filter((s) => ["read", "grep", "find", "ls"].includes(s.kind)).length;
    const editOps = steps.filter((s) => ["edit", "write"].includes(s.kind)).length;
    const cmdOps = steps.filter((s) => s.kind === "bash").length;
    const last = steps[steps.length - 1];

    if (running) {
      if (last?.isTool && last.state === "running") {
        const v = verbs[last.kind] || "";
        const target = last.target.length > 42 ? `${last.target.slice(0, 40)}…` : last.target;
        return last.kind === "bash" ? `${tr("正在运行", "Running")} ${target}` : `${v} ${target}`;
      }
      if (last?.kind === "thinking") return tr("正在思考…", "Thinking…");
      if (last?.kind === "error") return tr("正在重试连接…", "Retrying…");
      return tr("正在执行…", "Working…");
    }

    const parts = [];
    if (editOps) parts.push(tr("编辑 {0} 处", "edited {0}").replace("{0}", String(editOps)));
    if (cmdOps) parts.push(tr("运行 {0} 条命令", "ran {0} cmd").replace("{0}", String(cmdOps)));
    if (fileOps) parts.push(tr("查阅 {0} 项", "explored {0}").replace("{0}", String(fileOps)));

    if (failed) return duration ? tr("执行失败 · {0}", "Failed · {0}").replace("{0}", duration) : tr("执行失败", "Failed");
    if (stopped) return duration ? tr("已停止 · {0}", "Stopped · {0}").replace("{0}", duration) : tr("已停止", "Stopped");
    if (parts.length) {
      return duration ? `${parts.join(" · ")} · ${duration}` : parts.join(" · ");
    }
    if (steps.length) {
      return duration
        ? tr("已完成 {0} 步 · {1}", "Completed {0} steps · {1}").replace("{0}", String(steps.length)).replace("{1}", duration)
        : tr("已完成 {0} 步", "Completed {0} steps").replace("{0}", String(steps.length));
    }
    return duration ? tr("已完成 · {0}", "Worked for {0}").replace("{0}", duration) : tr("执行过程", "Execution log");
  }, [steps, running, failed, stopped, duration, tr]);

  const hasExpandableBody = steps.length > 0 || Boolean(terminal);
  if (!hasExpandableBody && !running) return null;

  const stop = (event) => event.stopPropagation();

  return (
    <section
      className={`aw-root aw-${variant} ${open ? "is-open" : ""} ${running ? "is-running" : ""} ${failed ? "is-failed" : ""}`}
      onPointerDown={variant === "card" ? stop : undefined}
    >
      <button
        type="button"
        className="aw-trigger"
        aria-expanded={open}
        onClick={(event) => {
          event.stopPropagation();
          onToggle?.();
        }}
      >
        <span className={`aw-dot ${running ? "pulse" : failed ? "err" : ""}`} aria-hidden="true" />
        <span className={`aw-summary ${running ? "shimmer" : ""}`}>{summaryLabel}</span>
        {running && duration && <span className="aw-timer">{duration}</span>}
        {hasExpandableBody && (
          <svg className="aw-chevron" viewBox="0 0 16 16" aria-hidden="true">
            <path d="m6 4 4 4-4 4" />
          </svg>
        )}
      </button>

      {hasExpandableBody && (
        <div className="aw-collapse" aria-hidden={!open}>
          <div className="aw-collapse-inner">
            <div className="aw-timeline">
              {steps.length === 0 && running && (
                <div className="aw-step aw-step-note">
                  <span className="aw-step-ico"><StepGlyph kind="note" /></span>
                  <span className="aw-step-body">{tr("正在连接执行器并准备上下文…", "Connecting to agent and preparing context…")}</span>
                </div>
              )}

              {steps.map((step) => {
                if (step.kind === "thinking") {
                  return (
                    <details key={step.id} className="aw-step aw-step-thinking" onPointerDown={stop}>
                      <summary className="aw-step-row">
                        <span className="aw-step-ico thinking"><StepGlyph kind="thinking" /></span>
                        <span className="aw-step-label">{tr("思考过程", "Thought process")}</span>
                        <span className="aw-step-preview">{step.text.slice(0, 72)}</span>
                      </summary>
                      <div className="aw-thought-text">{step.text}</div>
                    </details>
                  );
                }

                if (step.isTool) {
                  const lines = step.result ? step.result.split("\n").length : 0;
                  const targetDisplay = step.kind === "bash" ? `$ ${step.target}` : step.target;
                  return (
                    <div key={step.id} className={`aw-step aw-step-tool aw-state-${step.state}`}>
                      <div className="aw-step-row">
                        <span className={`aw-step-ico ${step.kind}`}><StepGlyph kind={step.kind} /></span>
                        {step.kind !== "bash" && <span className="aw-verb">{verbs[step.kind] || step.kind}</span>}
                        <code className="aw-target" title={step.target}>{targetDisplay}</code>
                        {step.state === "running" && <span className="aw-pill running">…</span>}
                        {step.state === "error" && <span className="aw-pill error">{tr("失败", "Failed")}</span>}
                        {step.diff && (step.diff.added || step.diff.removed) ? (
                          <span className="aw-diff">
                            {step.diff.added ? <ins>+{step.diff.added}</ins> : null}
                            {step.diff.removed ? <del>−{step.diff.removed}</del> : null}
                          </span>
                        ) : null}
                      </div>
                      {step.result && (
                        <details className="aw-output" onPointerDown={stop}>
                          <summary>{tr("输出", "Output")} · {tr("{0} 行", "{0} lines").replace("{0}", String(lines))}</summary>
                          <pre>{step.result}</pre>
                        </details>
                      )}
                    </div>
                  );
                }

                if (step.kind === "error") {
                  return (
                    <div key={step.id} className="aw-step aw-step-error">
                      <span className="aw-step-ico error"><StepGlyph kind="error" /></span>
                      <span className="aw-step-body">{step.text}</span>
                      {step.count > 1 && <span className="aw-count">×{step.count}</span>}
                    </div>
                  );
                }

                return (
                  <div key={step.id} className={`aw-step aw-step-${step.kind}`}>
                    <span className={`aw-step-ico ${step.kind}`}><StepGlyph kind={step.kind} /></span>
                    <span className="aw-step-body">
                      {step.kind === "bash" ? <code className="aw-target">$ {step.text}</code> : step.text}
                    </span>
                    {step.count > 1 && <span className="aw-count">×{step.count}</span>}
                  </div>
                );
              })}

              {terminal && (
                <details className="aw-raw-terminal" onPointerDown={stop}>
                  <summary>{tr("查看原始输出", "View raw output")}</summary>
                  <pre>{terminal}</pre>
                </details>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
