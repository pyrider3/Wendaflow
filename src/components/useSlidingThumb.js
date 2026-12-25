import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

// Measures the currently active item inside a horizontal segmented control or tab bar
// and returns smooth compositor-friendly { x, width, ready, animate } geometry for a sliding pill thumb.
export function useSlidingThumb(activeKey, { selector = ".active, .selected, [aria-selected='true'], [aria-pressed='true'], [aria-current='page']" } = {}) {
  const containerRef = useRef(null);
  const readyRef = useRef(false);
  const [thumb, setThumb] = useState({ x: 0, y: 0, width: 0, height: 0, ready: false, animate: false });

  const measure = useCallback((allowAnimate) => {
    const host = containerRef.current;
    if (!host) return;
    const active = host.querySelector(selector);
    if (!active) {
      setThumb((cur) => (cur.ready ? { ...cur, width: 0, height: 0, ready: false } : cur));
      return;
    }
    const x = active.offsetLeft;
    const y = active.offsetTop;
    const width = active.offsetWidth;
    const height = active.offsetHeight;
    if (!width || !height) return;
    const wasReady = readyRef.current;
    readyRef.current = true;
    setThumb((cur) => {
      if (
        cur.ready &&
        Math.abs(cur.x - x) < 0.5 &&
        Math.abs(cur.y - y) < 0.5 &&
        Math.abs(cur.width - width) < 0.5 &&
        Math.abs(cur.height - height) < 0.5
      ) return cur;
      return { x, y, width, height, ready: true, animate: wasReady ? (cur.animate || allowAnimate) : false };
    });
  }, [selector]);

  useLayoutEffect(() => {
    measure(true);
  }, [activeKey, measure]);

  useEffect(() => {
    const host = containerRef.current;
    if (!host || typeof ResizeObserver === "undefined") return undefined;
    let first = true;
    const ro = new ResizeObserver(() => {
      if (first) { first = false; return; }
      measure(true);
    });
    ro.observe(host);
    for (const child of host.children) {
      if (child instanceof HTMLElement && !child.classList.contains("wf-slide-thumb")) {
        ro.observe(child);
      }
    }
    return () => ro.disconnect();
  }, [measure]);

  const style = thumb.ready
    ? {
        top: 0,
        bottom: "auto",
        width: `${thumb.width}px`,
        height: `${thumb.height}px`,
        transform: `translate3d(${thumb.x}px, ${thumb.y}px, 0)`,
        opacity: 1,
        transition: thumb.animate ? undefined : "none",
      }
    : { opacity: 0, transition: "none" };

  return { containerRef, thumbStyle: style, thumbReady: thumb.ready };
}
