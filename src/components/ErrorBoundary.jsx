import React from "react";
import "./error-boundary.css";

function fallbackText(zh, en, translateFn) {
  if (typeof translateFn === "function") {
    try { return translateFn(zh, en); } catch {}
  }
  try {
    const lang = typeof localStorage !== "undefined" ? localStorage.getItem("wendaflow-ui-language") : "";
    if (!lang || lang === "zh-CN") return zh;
  } catch {}
  return en;
}

export class AppErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null, copied: false };
  }

  static getDerivedStateFromError(error) {
    return { error: error instanceof Error ? error : new Error(String(error || "Unknown error")) };
  }

  componentDidCatch(error, info) {
    try {
      console.error("[Wendaflow] Uncaught UI error:", error, info?.componentStack || "");
    } catch {}
  }

  handleRetry = () => {
    this.setState({ error: null, copied: false });
  };

  handleReload = () => {
    if (typeof window !== "undefined") window.location.reload();
  };

  handleCopy = () => {
    const err = this.state.error;
    const text = [err?.message, err?.stack].filter(Boolean).join("\n\n");
    if (navigator?.clipboard?.writeText) {
      navigator.clipboard.writeText(text).then(() => {
        this.setState({ copied: true });
        window.setTimeout(() => this.setState({ copied: false }), 1600);
      }).catch(() => {});
    }
  };

  render() {
    if (!this.state.error) return this.props.children;
    const { tr } = this.props;
    return (
      <div className="wf-app-crash" role="alert">
        <div className="wf-app-crash-card">
          <div className="wf-app-crash-badge" aria-hidden="true">!</div>
          <h1>{fallbackText("界面出现了意外错误", "Something went wrong", tr)}</h1>
          <p>{fallbackText("你已保存的画布安全地保留在浏览器中，可以重新加载或尝试直接恢复。", "Your saved canvases are safe in this browser. Reload or try recovering below.", tr)}</p>
          <pre className="wf-app-crash-msg">{this.state.error.message || String(this.state.error)}</pre>
          <div className="wf-app-crash-actions">
            <button type="button" className="primary" onClick={this.handleReload}>
              {fallbackText("重新加载", "Reload", tr)}
            </button>
            <button type="button" onClick={this.handleRetry}>
              {fallbackText("尝试恢复", "Try again", tr)}
            </button>
            <button type="button" onClick={this.handleCopy}>
              {this.state.copied
                ? fallbackText("已复制", "Copied", tr)
                : fallbackText("复制错误", "Copy error", tr)}
            </button>
          </div>
        </div>
      </div>
    );
  }
}

export class SurfaceErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error: error instanceof Error ? error : new Error(String(error || "Render error")) };
  }

  componentDidUpdate(prevProps) {
    if (this.state.error && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ error: null });
    }
  }

  componentDidCatch(error, info) {
    try {
      console.error(`[Wendaflow] Isolated ${this.props.variant || "surface"} error:`, error, info?.componentStack || "");
    } catch {}
  }

  handleRetry = (event) => {
    event.stopPropagation();
    this.setState({ error: null });
  };

  render() {
    if (!this.state.error) return this.props.children;
    const { variant = "panel", title, style, tr, onClose } = this.props;
    const heading = variant === "card"
      ? fallbackText("此卡片渲染失败", "This card failed to render", tr)
      : fallbackText("此面板发生错误", "This panel encountered an error", tr);
    return (
      <div
        className={`wf-surface-fallback wf-surface-fallback-${variant}`}
        style={style}
        role="alert"
        onPointerDown={(event) => event.stopPropagation()}
      >
        <div className="wf-surface-fallback-head">
          <strong>{title || heading}</strong>
          {title && <span>{heading}</span>}
        </div>
        <p className="wf-surface-fallback-msg">{this.state.error.message || String(this.state.error)}</p>
        <div className="wf-surface-fallback-actions">
          <button type="button" onClick={this.handleRetry}>
            {fallbackText("重试", "Retry", tr)}
          </button>
          {onClose && (
            <button type="button" onClick={(event) => { event.stopPropagation(); onClose(); }}>
              {fallbackText("关闭", "Close", tr)}
            </button>
          )}
        </div>
      </div>
    );
  }
}
