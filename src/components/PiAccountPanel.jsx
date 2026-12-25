import React, { useEffect, useState } from "react";
import { LOCAL_PROXY_URL } from "../localProxy.js";
import { createPortal } from "react-dom";
import { Button, Group, Row } from "./settings/ui.jsx";
import { PiLogin, piAuth } from "./PiLogin.jsx";

const money = (value) => `$${value >= 100 ? value.toFixed(0) : value >= 1 ? value.toFixed(2) : value.toFixed(value >= 0.01 ? 3 : 4)}`;
const count = (value) => value >= 1e6 ? `${(value / 1e6).toFixed(1)}M` : value >= 1e3 ? `${(value / 1e3).toFixed(1)}K` : String(value);

// Settings → Agents, for the built-in Pi: the accounts and keys it is signed in with, and what
// Pi has spent across all its sessions lately.
export function PiAccountPanel({ command, onReloadPi, tr }) {
  const [usage, setUsage] = useState(null);
  const [days, setDays] = useState(30);
  const [accounts, setAccounts] = useState(null);
  const [signingIn, setSigningIn] = useState(null);
  const [leaving, setLeaving] = useState("");
  const [ultra, setUltra] = useState("");
  useEffect(() => {
    let stale = false;
    setUsage(null);
    fetch(`${LOCAL_PROXY_URL}/agents/pi/usage`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ days }) })
      .then((response) => response.json()).then((result) => { if (!stale) setUsage(result.error ? { error: result.error } : result); })
      .catch((error) => { if (!stale) setUsage({ error: error.message }); });
    return () => { stale = true; };
  }, [days]);
  const loadAccounts = () => piAuth("providers").then((result) => setAccounts({ list: result.providers.filter((item) => item.connected) })).catch((error) => setAccounts({ list: [], error: error.message }));
  useEffect(() => { void loadAccounts(); }, []);
  const signOut = async (provider) => {
    setLeaving(provider.id);
    try { await piAuth("logout", { provider: provider.id }); onReloadPi?.(); } catch (error) { setAccounts((current) => ({ ...current, error: error.message })); setLeaving(""); return; }
    await loadAccounts(); setLeaving("");
  };
  const openTerminal = async () => {
    const response = await fetch(`${LOCAL_PROXY_URL}/agents/pi/login-terminal`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ command }) }).catch((error) => ({ ok: false, json: async () => ({ error: error.message }) }));
    setUltra(response.ok ? "" : (await response.json().catch(() => ({}))).error || "");
  };
  const peak = Math.max(...(usage?.days || []).map((day) => day.cost), 0);
  return (
    <>
      <Group title={tr("Pi 账号", "Pi accounts")} hint={tr("用 Claude、ChatGPT、GitHub Copilot 等订阅或 API 密钥登录。登录信息保存在这台电脑上，终端里的 Pi 也能用。", "Sign in with a subscription such as Claude, ChatGPT or GitHub Copilot, or with an API key. Saved on this computer and shared with Pi in the terminal.")}
        action={<Button kind="primary" onClick={() => setSigningIn({})}>{tr("添加账号", "Add account")}</Button>}>
        {accounts?.list.map((provider) => (
          <div className="sx-row" key={provider.id}>
            <div className="sx-row-text"><strong>{provider.name}</strong><span>{provider.connected === "oauth" ? tr("账号登录", "Account") : tr("API 密钥", "API key")}</span></div>
            <div className="sx-row-control">
              {(provider.connected === "oauth" ? provider.account : provider.apiKey) && <Button onClick={() => setSigningIn({ provider: provider.id, method: provider.connected })}>{provider.connected === "oauth" ? tr("重新登录", "Sign in again") : tr("更换密钥", "Replace key")}</Button>}
              <Button disabled={!!leaving} onClick={() => signOut(provider)}>{tr("退出登录", "Sign out")}</Button>
            </div>
          </div>
        ))}
        {!accounts?.list.length && <div className="sx-row"><div className="sx-row-text"><span>{!accounts ? tr("读取中…", "Loading…") : accounts.error || tr("还没有登录任何账号。", "No accounts yet.")}</span></div></div>}
        {accounts?.list.length > 0 && accounts.error && <div className="sx-row"><div className="sx-row-text"><span role="alert">{accounts.error}</span></div></div>}
        <Row title={tr("Google AI Ultra 套餐", "Google AI Ultra plan")} hint={ultra || tr("Google 只允许在 Pi 自己的终端窗口里登录。打开后输入 /login google-ai-ultra。", "Google allows this sign-in only in Pi's own terminal window. Type /login google-ai-ultra there.")}>
          <Button onClick={openTerminal}>{tr("打开终端登录", "Open terminal to sign in")}</Button>
        </Row>
      </Group>
      {signingIn && createPortal(<PiLogin target={signingIn.provider ? signingIn : null} tr={tr} onClose={() => setSigningIn(null)} onSignedIn={() => { void loadAccounts(); onReloadPi?.(); }} />, document.querySelector(".app-shell") || document.body)}
      <Group title={tr("Pi 用量", "Pi usage")} hint={tr("统计这台电脑上所有 Pi 会话（包括终端里用的），按 Pi 记录的价格计算。", "Covers every Pi session on this computer, terminal ones included, priced as Pi records them.")}
        action={<div className="pi-usage-range" role="group" aria-label={tr("时间范围", "Time range")}>{[7, 30, 90].map((value) => <button key={value} className={days === value ? "selected" : ""} onClick={() => setDays(value)}>{tr("{0} 天", "{0} days").replace("{0}", value)}</button>)}</div>}>
        {!usage && <div className="sx-row"><div className="sx-row-text"><span>{tr("正在统计…", "Adding it up…")}</span></div></div>}
        {usage?.error && <div className="sx-row"><div className="sx-row-text"><span>{usage.error}</span></div></div>}
        {usage && !usage.error && (
          <div className="pi-usage">
            <div className="pi-usage-totals">
              <div><small>{tr("花费", "Spent")}</small><strong>{money(usage.totals.cost)}</strong></div>
              <div><small>{tr("回答次数", "Replies")}</small><strong>{count(usage.totals.turns)}</strong></div>
              <div><small>{tr("输入 / 输出 token", "Tokens in / out")}</small><strong>{count(usage.totals.input + usage.totals.cacheRead)} / {count(usage.totals.output)}</strong></div>
              <div><small>{tr("会话", "Sessions")}</small><strong>{count(usage.totals.sessions)}</strong></div>
            </div>
            <div className="pi-usage-bars" role="img" aria-label={tr("每天的花费", "Spending per day")}>
              {usage.days.map((day) => <span key={day.date} title={`${day.date} · ${money(day.cost)} · ${count(day.tokens)} tokens`} style={{ "--h": peak ? `${Math.max(day.cost ? 4 : 0, (day.cost / peak) * 100)}%` : "0%" }} />)}
            </div>
            {usage.models.length > 0 && (
              <ul className="pi-usage-models">
                {usage.models.slice(0, 6).map((item) => <li key={item.model}><span>{item.model}</span><em>{count(item.tokens)} tokens</em><b>{money(item.cost)}</b></li>)}
              </ul>
            )}
          </div>
        )}
      </Group>
    </>
  );
}
