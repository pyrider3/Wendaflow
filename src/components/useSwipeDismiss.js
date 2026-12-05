import { useCallback, useEffect, useRef } from "react";

// Pure swipe decision logic so unit tests can verify thresholds & flick velocity.
export function shouldSwipeDismiss(dy, velocityPxPerMs, threshold = 72) {
  return dy >= threshold || (dy >= 28 && velocityPxPerMs >= 0.55);
}

// Smooth iOS-style vertical swipe-to-dismiss for mobile bottom sheets and drawers.
// Updates transform directly on the DOM node at 60/120fps without React re-renders,
// using a non-passive native touchmove listener so preventDefault never warns.
export function useSwipeDismiss({ enabled = true, onDismiss, sheetRef, scrollSelector, handleSelector, threshold = 72 }) {
  const dragRef = useRef(null);
  const dismissRef = useRef(onDismiss);
  dismissRef.current = onDismiss;

  const onTouchStart = useCallback((event) => {
    if (!enabled || !sheetRef?.current || event.touches.length !== 1) return;
    const touch = event.touches[0];
    const target = event.target;
    const onHandle = handleSelector ? Boolean(target?.closest?.(handleSelector)) : false;
    const scroller = scrollSelector ? sheetRef.current.querySelector(scrollSelector) : null;
    const atTop = !scroller || scroller.scrollTop <= 1;
    if (!onHandle && !atTop) return;
    dragRef.current = {
      startX: touch.clientX,
      startY: touch.clientY,
      lastY: touch.clientY,
      lastT: performance.now(),
      vy: 0,
      locked: false,
      aborted: false,
    };
  }, [enabled, sheetRef, scrollSelector, handleSelector]);

  useEffect(() => {
    const el = sheetRef?.current;
    if (!enabled || !el) return undefined;

    const handleMove = (event) => {
      const state = dragRef.current;
      if (!state || state.aborted || event.touches.length !== 1) return;
      const touch = event.touches[0];
      const dx = touch.clientX - state.startX;
      const dy = touch.clientY - state.startY;

      if (!state.locked) {
        if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) {
          state.aborted = true;
          return;
        }
        if (dy < -6) {
          state.aborted = true;
          return;
        }
        if (dy > 8) {
          state.locked = true;
          el.style.transition = "none";
        } else {
          return;
        }
      }

      const now = performance.now();
      const dt = Math.max(1, now - state.lastT);
      const instantVy = (touch.clientY - state.lastY) / dt;
      state.vy = state.vy * 0.6 + instantVy * 0.4;
      state.lastY = touch.clientY;
      state.lastT = now;

      const clamped = Math.max(0, dy);
      el.style.transform = `translate3d(0, ${clamped}px, 0)`;
      if (event.cancelable) event.preventDefault();
    };

    el.addEventListener("touchmove", handleMove, { passive: false });
    return () => el.removeEventListener("touchmove", handleMove);
  }, [enabled, sheetRef]);

  const finish = useCallback((cancelled = false) => {
    const state = dragRef.current;
    const el = sheetRef?.current;
    dragRef.current = null;
    if (!state || !state.locked || !el) return;

    const dy = Math.max(0, state.lastY - state.startY);
    if (!cancelled && shouldSwipeDismiss(dy, state.vy, threshold)) {
      el.style.transition = "transform 0.18s cubic-bezier(0.32, 0.72, 0, 1)";
      el.style.transform = `translate3d(0, ${Math.max(el.offsetHeight || 420, 320)}px, 0)`;
      window.setTimeout(() => {
        if (sheetRef.current) {
          sheetRef.current.style.transition = "";
          sheetRef.current.style.transform = "";
        }
        dismissRef.current?.();
      }, 170);
      return;
    }

    el.style.transition = "transform 0.28s cubic-bezier(0.22, 1, 0.36, 1)";
    el.style.transform = "translate3d(0, 0, 0)";
    window.setTimeout(() => {
      if (sheetRef.current) {
        sheetRef.current.style.transition = "";
        sheetRef.current.style.transform = "";
      }
    }, 280);
  }, [sheetRef, threshold]);

  const onTouchEnd = useCallback(() => finish(false), [finish]);
  const onTouchCancel = useCallback(() => finish(true), [finish]);

  return { onTouchStart, onTouchEnd, onTouchCancel };
}
