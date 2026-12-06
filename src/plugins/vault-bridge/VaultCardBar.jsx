import React from "react";

// Sync bar under cards linked to an Obsidian / Markdown vault note.
// Rendered only while the Vault Bridge plugin is enabled; uses left padding so
// the card's bottom-left relation handle never overlaps the buttons.
export function VaultCardBar({ node, actions, tr, stopPointer }) {
  const vault = node.vault || {};
  const busy = Boolean(vault.syncing);
  return (
    <div
      className="vault-card-bar"
      onPointerDown={stopPointer}
      onDoubleClick={(event) => event.stopPropagation()}
    >
      <span className="vault-card-path" title={vault.relativePath || ""}>
        <svg className="vault-bar-svg" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M4 2.5h5.5L13 6v7.5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-10a1 1 0 0 1 1-1ZM9.5 2.5V6H13" />
        </svg>
        <span>{vault.relativePath || tr("知识库笔记", "Vault note")}</span>
      </span>
      <div className="vault-card-actions">
        <button
          type="button"
          disabled={busy}
          title={tr("从知识库重新读取最新内容", "Reload latest content from vault")}
          onClick={(event) => {
            event.stopPropagation();
            actions.refreshVaultCard?.(node);
          }}
        >
          <svg className={`vault-bar-svg ${busy ? "spinning" : ""}`} viewBox="0 0 16 16" aria-hidden="true">
            <path d="M13 8a5 5 0 1 1-1.5-3.5L13 6M13 2.8V6H9.8" />
          </svg>
          <span>{tr("刷新", "Refresh")}</span>
        </button>
        <button
          type="button"
          className="primary"
          disabled={busy}
          title={tr("将卡片当前正文写回知识库文件", "Write card content back to the vault file")}
          onClick={(event) => {
            event.stopPropagation();
            actions.pushVaultCard?.(node);
          }}
        >
          <svg className="vault-bar-svg" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M8 10.5v-7M5 6.5 8 3.5l3 3M3 12.5h10" />
          </svg>
          <span>{tr("写回知识库", "Write back")}</span>
        </button>
      </div>
    </div>
  );
}
