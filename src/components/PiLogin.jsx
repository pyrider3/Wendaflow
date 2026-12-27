import React, { useEffect, useMemo, useRef, useState } from "react";
import { LOCAL_PROXY_URL } from "../localProxy.js";
import { ProviderMark, RunnerMark } from "./ModelMenu.jsx";
import { useExitAnimation } from "./useExitAnimation.js";
import { Button, Input } from "./settings/ui.jsx";
import "./pi-login.css";

export const piAuth = async (action, body = {}, signal) => {
  const response = await fetch(`${LOCAL_PROXY_URL}/agents/pi/auth/${action}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || String(response.status));
  return result;
};

// Subscriptions people most likely already pay for come first.
const ORDER = ["openai-codex", "anthropic", "github-copilot", "kimi-coding", "xai", "openai", "meta", "openrouter", "radius"];
// Pi's browser page has to come back to this computer, so it only opens by itself when the page runs here.
const onThisComputer = () => ["localhost", "127.0.0.1", "[::1]", "tauri.localhost", "wendaflow.localhost"].includes(window.location.hostname);

function accountTitle(provider) {
  return { "openai-codex": "ChatGPT · Codex", openai: "ChatGPT · OpenAI", anthropic: "Claude Pro / Max", "github-copilot": "GitHub Copilot", "kimi-coding": "Kimi Code", xai: "SuperGrok / X Premium", meta: "Meta Muse" }[provider.id] || provider.name;
}

function methodLabel(option, tr) {
  if (/device code/i.test(option.label)) return [tr("用设备码登录", "Use a device code"), tr("在手机或另一台电脑上输入一串代码", "Enter a short code on your phone or another computer")];
  if (/copy code/i.test(option.label)) return [tr("复制授权码登录", "Copy and paste a code"), tr("浏览器不在这台电脑上时使用", "For when the browser is on another computer")];
  if (/browser/i.test(option.label)) return [tr("用浏览器登录", "Sign in with your browser"), tr("推荐，登录后自动回到这里", "Recommended; it comes back here by itself")];
  return [option.label, option.description];
}

// Providers without a mark of their own get their first letter.
const MARKED = /claude|anthropic|google|deepseek|qwen|\bmeta\b|mistral|kimi|moonshot|grok|xai|minimax|openai|openrouter/i;
const Mark = ({ item }) => MARKED.test(`${item.name} ${item.id}`) ? <ProviderMark provider={item.id} label={item.name} /> : <span className="mm-mark pl-letter" aria-hidden="true">{item.name[0]}</span>;

function Picker({ providers, onPick, tr }) {
  const [query, setQuery] = useState("");
  const accounts = useMemo(() => providers.filter((item) => item.account).sort((a, b) => (ORDER.indexOf(a.id) + 1 || 99) - (ORDER.indexOf(b.id) + 1 || 99)), [providers]);
  const text = query.trim().toLowerCase();
  const keys = providers.filter((item) => item.apiKey && (!text || `${item.name} ${item.id}`.toLowerCase().includes(text)));
  const badge = (item, method) => item.connected === method && <em className="pl-on">{tr("已登录", "Signed in")}</em>;
  return (
    <div className="pl-body">
      <h4>{tr("用已有的订阅登录", "Use a subscription you already have")}</h4>
      <div className="pl-cards">
        {accounts.map((item) => (
          <button key={item.id} type="button" className="pl-card" onClick={() => onPick(item, "oauth")}>
            <Mark item={item} />
            <span><strong>{accountTitle(item)}</strong>{accountTitle(item) !== item.name && <small>{item.name}</small>}</span>
            {badge(item, "oauth")}
          </button>
        ))}
      </div>
      <div className="pl-keys-head">
        <h4>{tr("用 API 密钥", "Use an API key")}</h4>
        <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={tr("搜索服务商…", "Search providers…")} aria-label={tr("搜索服务商…", "Search providers…")} spellCheck={false} />
      </div>
      <div className="pl-keys">
        {keys.map((item) => (
          <button key={item.id} type="button" onClick={() => onPick(item, "api_key")}>
            <Mark item={item} /><span>{item.name}</span>{badge(item, "api_key")}
          </button>
        ))}
        {!keys.length && <p className="pl-note">{tr("没有找到这个服务商。", "No provider found.")}</p>}
      </div>
    </div>
  );
}

function Prompt({ prompt, method, busy, onAnswer, tr }) {
  const [value, setValue] = useState("");
  if (prompt.type === "select") {
    return (
      <div className="pl-choices">
        {method === "api_key" && <p>{prompt.message}</p>}
        {prompt.options.map((option) => {
          const [title, hint] = methodLabel(option, tr);
          return <button key={option.id} type="button" disabled={busy} onClick={() => onAnswer(option.id)}><strong>{title}</strong>{hint && <small>{hint}</small>}</button>;
        })}
      </div>
    );
  }
  const manual = prompt.type === "manual_code", secret = prompt.type === "secret";
  const github = /github enterprise/i.test(prompt.message);
  const field = (
    <form className="pl-form" onSubmit={(event) => { event.preventDefault(); if (!busy && (value.trim() || !(manual || secret))) onAnswer(value); }}>
      <label>
        <span>{github ? tr("GitHub 企业版域名（普通 GitHub 账号留空）", "GitHub Enterprise domain (leave blank for github.com)") : manual ? tr("把授权码，或浏览器地址栏里的完整地址粘贴到这里", "Paste the code, or the full address from the browser's address bar") : secret ? tr("粘贴密钥，只保存在这台电脑上", "Paste the key; it is saved on this computer only") : prompt.message}</span>
        <Input autoFocus={!manual} type={secret ? "password" : "text"} value={value} onChange={(event) => setValue(event.target.value)} placeholder={manual ? "" : prompt.placeholder} autoComplete="off" spellCheck={false} />
      </label>
      <Button kind="primary" type="submit" disabled={busy || ((manual || secret) && !value.trim())}>{tr("继续", "Continue")}</Button>
    </form>
  );
  // The browser normally finishes the sign-in alone, so pasting stays out of the way.
  return manual ? <details className="pl-manual"><summary>{tr("浏览器登录后没有自动完成？", "Signed in, but nothing happened here?")}</summary>{field}</details> : field;
}

function Flow({ flow, busy, onAnswer, tr }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => { try { await navigator.clipboard.writeText(flow.device.code); setCopied(true); } catch {} };
  const waiting = flow.status === "running" && (flow.url || flow.device);
  return (
    <div className="pl-flow">
      {flow.device && (
        <div className="pl-device">
          <p>{tr("在打开的网页里输入这个代码", "Enter this code on the page that opens")}</p>
          <button type="button" className="pl-code" onClick={copy} title={tr("复制", "Copy")}>{flow.device.code}</button>
          <a className="sx-btn primary" href={flow.device.url} target="_blank" rel="noreferrer" onClick={copy}>{copied ? tr("已复制，打开登录页", "Copied — open sign-in page") : tr("复制代码并打开登录页", "Copy code and open sign-in page")}</a>
        </div>
      )}
      {flow.url && (
        <div className="pl-device">
          <p>{onThisComputer() ? tr("登录页已在浏览器中打开，完成后会自动回到这里。", "The sign-in page is open in your browser. This window continues by itself when you finish.") : tr("打开登录页，完成后把最终地址粘贴回来。", "Open the sign-in page, then paste the final address back here.")}</p>
          <a className="sx-btn" href={flow.url} target="_blank" rel="noreferrer">{onThisComputer() ? tr("没有弹出？再打开一次", "Didn't open? Open it again") : tr("打开登录页", "Open sign-in page")}</a>
        </div>
      )}
      {flow.notes.map((note, index) => <p className="pl-note" key={index}>{note.message} {note.links.map((link) => <a key={link.url} href={link.url} target="_blank" rel="noreferrer">{link.label}</a>)}</p>)}
      {flow.prompt && <Prompt key={flow.prompt.id} prompt={flow.prompt} method={flow.method} busy={busy} onAnswer={onAnswer} tr={tr} />}
      {(waiting || !flow.prompt) && <p className="pl-wait" role="status"><i aria-hidden="true" />{flow.status === "finishing" ? tr("登录成功，正在读取可用模型…", "Signed in. Loading your models…") : waiting ? tr("等待你完成登录…", "Waiting for you to sign in…") : tr("正在连接…", "Connecting…")}</p>}
    </div>
  );
}

// Everything `/login` does in a terminal, as a window. `target` ({ provider, method }) skips the provider list.
export function PiLogin({ target, onClose, onSignedIn, tr }) {
  const panel = useRef(null);
  useExitAnimation(panel);
  const [providers, setProviders] = useState(null);
  const [flow, setFlow] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const picked = useRef(null), flowId = useRef(""), closed = useRef(false), signedIn = useRef(onSignedIn);
  signedIn.current = onSignedIn;

  const stop = () => { if (flowId.current) void piAuth("cancel", { id: flowId.current }).catch(() => {}); flowId.current = ""; };
  const pick = async (provider, method) => {
    stop(); picked.current = { provider, method }; setError(""); setBusy(false);
    setFlow({ name: provider.name, provider: provider.id, method, status: "running", notes: [] });
    try {
      const started = await piAuth("start", { provider: provider.id, method, open: onThisComputer() });
      if (closed.current || picked.current?.provider !== provider) { void piAuth("cancel", { id: started.id }).catch(() => {}); return; }
      flowId.current = started.id; setFlow(started);
    } catch (failure) { setFlow((current) => ({ ...current, status: "error", error: failure.message })); }
  };
  const back = () => { stop(); picked.current = null; setFlow(null); setError(""); };

  useEffect(() => {
    closed.current = false;
    piAuth("providers").then((result) => {
      if (closed.current) return;
      setProviders(result.providers);
      const wanted = target && result.providers.find((item) => item.id === target.provider);
      if (wanted) void pick(wanted, target.method);
    }).catch((failure) => setError(failure.message));
    return () => { closed.current = true; stop(); };
  }, []);

  useEffect(() => {
    if (!flow?.id) return undefined;
    const abort = new AbortController();
    let version = flow.version;
    (async () => {
      let misses = 0;
      while (!abort.signal.aborted) {
        try {
          const next = await piAuth("state", { id: flow.id, version }, abort.signal);
          if (abort.signal.aborted) return;
          misses = 0; version = next.version; setFlow(next);
          if (!["running", "finishing"].includes(next.status)) {
            flowId.current = "";
            if (next.status === "done") signedIn.current?.();
            return;
          }
        } catch (failure) {
          if (abort.signal.aborted) return;
          misses += 1;
          if (misses > 3) { flowId.current = ""; setFlow((current) => ({ ...current, status: "error", error: failure.message })); return; }
          await new Promise((resolve) => setTimeout(resolve, 800));
        }
      }
    })();
    return () => abort.abort();
  }, [flow?.id]);

  useEffect(() => {
    const key = (event) => { if (event.key === "Escape") { event.stopPropagation(); onClose(); } };
    document.addEventListener("keydown", key, true);
    return () => document.removeEventListener("keydown", key, true);
  }, [onClose]);

  const answer = async (value) => {
    setBusy(true); setError("");
    try { await piAuth("answer", { id: flow.id, promptId: flow.prompt.id, value }); } catch (failure) { setError(failure.message); }
    setBusy(false);
  };
  const failed = flow && ["error", "cancelled"].includes(flow.status);

  return (
    <div ref={panel} className="compare-backdrop pl-backdrop" role="dialog" aria-modal="true" aria-label={tr("登录 Pi", "Sign in to Pi")} onPointerDown={(event) => { if (event.target === event.currentTarget && !flow) onClose(); }}>
      <div className="compare-sheet pl-sheet">
        <header>
          {flow && flow.status !== "done" ? <button type="button" className="pl-back" aria-label={tr("返回", "Back")} onClick={back}>‹</button> : <RunnerMark id="pi" size="md" />}
          <strong>{flow ? (flow.method === "oauth" ? accountTitle({ id: flow.provider, name: flow.name }) : flow.name) : tr("登录 Pi", "Sign in to Pi")}</strong>
          <button type="button" className="compare-close" aria-label={tr("关闭", "Close")} onClick={onClose}>×</button>
        </header>
        {error && <p className="pl-error" role="alert">{error}</p>}
        {!flow && !providers && !error && <p className="pl-wait"><i aria-hidden="true" />{tr("读取中…", "Loading…")}</p>}
        {!flow && providers && <Picker providers={providers} onPick={pick} tr={tr} />}
        {flow && !failed && flow.status !== "done" && <Flow flow={flow} busy={busy} onAnswer={answer} tr={tr} />}
        {failed && (
          <div className="pl-result bad">
            <b aria-hidden="true">!</b><strong>{tr("没有登录成功", "Sign-in didn't finish")}</strong>
            {flow.error && <p>{flow.error}</p>}
            <div><Button onClick={back}>{tr("换一个", "Choose another")}</Button><Button kind="primary" onClick={() => pick(picked.current.provider, picked.current.method)}>{tr("重试", "Retry")}</Button></div>
          </div>
        )}
        {flow?.status === "done" && (
          <div className="pl-result">
            <b aria-hidden="true">✓</b><strong>{flow.method === "api_key" ? tr("密钥已保存", "Key saved") : tr("登录成功", "Signed in")}</strong>
            <p>{flow.models ? tr("现在可以使用 {0} 个模型。", "{0} models are ready to use.").replace("{0}", flow.models) : tr("模型列表稍后会自动更新。", "The model list will update shortly.")}</p>
            <div><Button onClick={() => { back(); piAuth("providers").then((result) => setProviders(result.providers)).catch(() => {}); }}>{tr("再登录一个", "Add another")}</Button><Button kind="primary" autoFocus onClick={onClose}>{tr("开始使用", "Start using Pi")}</Button></div>
          </div>
        )}
      </div>
    </div>
  );
}
