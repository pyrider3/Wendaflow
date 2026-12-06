import React from "react";

// Actions under ComfyUI image cards. Rendered only while the ComfyUI plugin is on;
// with it off the cards still show their prompt text and generated images cleanly.
export function ComfyCardBar({ node, actions, tr, stopPointer }) {
  const info = node.comfy || {};
  const running = info.status === "running";
  return (
    <div
      className="comfy-bar"
      onPointerDown={stopPointer}
      onDoubleClick={(event) => event.stopPropagation()}
    >
      {running ? (
        <>
          <div className="generation-progress streaming" role="status" aria-live="polite">
            <i />
            {info.phase || tr("ComfyUI 正在出图…", "ComfyUI is generating…")}
          </div>
          <button
            type="button"
            className="comfy-stop"
            onClick={(event) => {
              event.stopPropagation();
              actions.stopComfyCard?.(node);
            }}
          >
            {tr("停止", "Stop")}
          </button>
        </>
      ) : (
        <>
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              actions.regenerateComfyCard?.(node);
            }}
          >
            {tr("重新生成", "Regenerate")}
          </button>
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              actions.branchComfyVariation?.(node);
            }}
          >
            {tr("变体分支", "New variation")}
          </button>
          {Boolean(info.seed) && (
            <span className="comfy-meta" title={`Seed ${info.seed}`}>
              {info.width && info.height ? `${info.width}×${info.height} · ` : ""}
              #{info.seed}
            </span>
          )}
        </>
      )}
      {info.status === "error" && info.error && (
        <small className="comfy-error" role="alert">
          {info.error}
        </small>
      )}
    </div>
  );
}
