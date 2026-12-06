import React, { memo, useCallback, useEffect, useMemo, useState } from "react";
import ReactMarkdown, { defaultUrlTransform } from "react-markdown";
import remarkGfm from "remark-gfm";
import { normalizeMathDelimiters } from "./markdownMath.mjs";
import {
  CANVAS_LINK_SCHEME,
  parseCanvasLinkHref,
  transformWikiLinks,
} from "../canvas/canvasLinks.mjs";
import "./rich-markdown.css";

function safeUrlTransform(url) {
  if (typeof url === "string" && url.startsWith(CANVAS_LINK_SCHEME)) return url;
  return defaultUrlTransform(url);
}

const BASE_REMARK_PLUGINS = [remarkGfm];
const EMPTY_REHYPE_PLUGINS = [];

let cachedMath = null;
let inflightMath = null;
function loadMathPlugins() {
  if (cachedMath) return Promise.resolve(cachedMath);
  if (!inflightMath) {
    inflightMath = import("./mathPlugins.mjs")
      .then((mod) => {
        cachedMath = {
          remark: [remarkGfm, ...mod.mathRemarkPlugins],
          rehype: mod.mathRehypePlugins,
        };
        return cachedMath;
      })
      .catch(() => {
        inflightMath = null;
        return null;
      });
  }
  return inflightMath;
}

let cachedHighlighter = null;
let inflightHighlighter = null;
function loadHighlighter() {
  if (cachedHighlighter) return Promise.resolve(cachedHighlighter);
  if (!inflightHighlighter) {
    inflightHighlighter = import("./codeHighlighter.mjs")
      .then((mod) => {
        cachedHighlighter = mod.highlightCode;
        return cachedHighlighter;
      })
      .catch(() => {
        inflightHighlighter = null;
        return null;
      });
  }
  return inflightHighlighter;
}

function mightContainMath(text) {
  if (!text) return false;
  return text.includes("$") || text.includes("\\(") || text.includes("\\[");
}

function extractCodeText(children) {
  if (typeof children === "string") return children;
  if (Array.isArray(children)) return children.map(extractCodeText).join("");
  if (children && typeof children === "object" && children.props) {
    return extractCodeText(children.props.children);
  }
  return "";
}

function isExternalHref(href) {
  return typeof href === "string" && /^(https?:|mailto:)/i.test(href.trim());
}

function CodeBlock({ language, raw, tr }) {
  const [copied, setCopied] = useState(false);
  const [highlighter, setHighlighter] = useState(() => cachedHighlighter);

  useEffect(() => {
    if (highlighter) return undefined;
    let alive = true;
    void loadHighlighter().then((fn) => {
      if (alive && fn) setHighlighter(() => fn);
    });
    return () => { alive = false; };
  }, [highlighter]);

  const highlighted = useMemo(() => {
    const lang = (language || "").toLowerCase().trim();
    if (!highlighter) return { html: null, lang };
    return highlighter(raw, lang);
  }, [highlighter, language, raw]);

  const handleCopy = useCallback((event) => {
    event.preventDefault();
    event.stopPropagation();
    const text = raw.replace(/\n$/, "");
    const done = () => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    };
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(() => {});
    }
  }, [raw]);

  const copyLabel = tr ? tr("复制代码", "Copy code") : "Copy code";
  const copiedLabel = tr ? tr("已复制", "Copied") : "Copied";

  return (
    <div
      className="wf-code-block"
      onPointerDown={(event) => event.stopPropagation()}
    >
      <div className="wf-code-head">
        <span className="wf-code-lang">{highlighted.lang || "code"}</span>
        <button
          type="button"
          className={`wf-code-copy ${copied ? "copied" : ""}`}
          aria-label={copied ? copiedLabel : copyLabel}
          onClick={handleCopy}
        >
          {copied ? (
            <>
              <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3.5 8.5 3 3 6-6.5" /></svg>
              <span>{copiedLabel}</span>
            </>
          ) : (
            <>
              <svg viewBox="0 0 16 16" aria-hidden="true"><rect x="5.5" y="5.5" width="7" height="8" rx="1.4" /><path d="M3.5 10.5v-7a1 1 0 0 1 1-1h6" /></svg>
              <span>{tr ? tr("复制", "Copy") : "Copy"}</span>
            </>
          )}
        </button>
      </div>
      <pre className="wf-code-pre">
        {highlighted.html !== null ? (
          <code
            className={`hljs ${highlighted.lang ? `language-${highlighted.lang}` : ""}`}
            dangerouslySetInnerHTML={{ __html: highlighted.html }}
          />
        ) : (
          <code className="hljs">{raw.replace(/\n$/, "")}</code>
        )}
      </pre>
    </div>
  );
}

export const RichMarkdown = memo(function RichMarkdown({
  content,
  isAction = false,
  artifacts = [],
  openActionArtifact,
  onOpenCanvasLink,
  tr,
}) {
  const hasMath = mightContainMath(content);
  const [mathReady, setMathReady] = useState(() => cachedMath);

  useEffect(() => {
    if (!hasMath || mathReady) return undefined;
    let alive = true;
    void loadMathPlugins().then((loaded) => {
      if (alive && loaded) setMathReady(loaded);
    });
    return () => { alive = false; };
  }, [hasMath, mathReady]);

  const normalized = useMemo(() => {
    const base = hasMath ? normalizeMathDelimiters(content || "") : content || "";
    return transformWikiLinks(base);
  }, [content, hasMath]);

  const components = useMemo(
    () => ({
      a: ({ href, children, ...props }) => {
        const canvasLink = parseCanvasLinkHref(href);
        if (canvasLink) {
          return (
            <a
              {...props}
              href={href}
              className="wf-canvas-link"
              title={
                canvasLink.canvasName && canvasLink.cardQuery
                  ? `${canvasLink.canvasName} # ${canvasLink.cardQuery}`
                  : canvasLink.canvasName || canvasLink.cardQuery
              }
              onPointerDown={(event) => {
                if (event.button !== 2) event.stopPropagation();
              }}
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                onOpenCanvasLink?.(canvasLink);
              }}
            >
              <span className="wf-canvas-link-glyph" aria-hidden="true">↗</span>
              <span>{children}</span>
            </a>
          );
        }
        const external = isExternalHref(href);
        return (
          <a
            {...props}
            href={href}
            target={external ? "_blank" : props.target}
            rel={external ? "noopener noreferrer" : props.rel}
            onClick={(event) => {
              event.stopPropagation();
              if (!isAction || !openActionArtifact) return;
              const label = String(children || "");
              const artifact = artifacts.find(
                (item) => item.href === href || item.name === label,
              );
              if (!artifact) return;
              event.preventDefault();
              openActionArtifact(artifact);
            }}
          >
            {children}
          </a>
        );
      },
      pre: ({ children }) => {
        const child = React.Children.toArray(children)[0];
        if (child && typeof child === "object" && child.props) {
          const cls = String(child.props.className || "");
          const langMatch = cls.match(/language-([\w+#.-]+)/i);
          const raw = extractCodeText(child.props.children);
          return <CodeBlock language={langMatch ? langMatch[1] : ""} raw={raw} tr={tr} />;
        }
        return <pre>{children}</pre>;
      },
    }),
    [isAction, artifacts, openActionArtifact, onOpenCanvasLink, tr],
  );

  return (
    <ReactMarkdown
      urlTransform={safeUrlTransform}
      remarkPlugins={hasMath && mathReady ? mathReady.remark : BASE_REMARK_PLUGINS}
      rehypePlugins={hasMath && mathReady ? mathReady.rehype : EMPTY_REHYPE_PLUGINS}
      components={components}
    >
      {normalized}
    </ReactMarkdown>
  );
});
