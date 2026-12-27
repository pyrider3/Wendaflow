import { useEffect } from 'react';

// WebKitGTK (the Linux desktop app) keeps the picture it drew of the cards at normal size and stretches it when
// the canvas is zoomed in, so text looks blurry. Chrome and the Mac web view redraw it by themselves.
export const stretchesLayers = (agent) => /Linux/.test(agent) && /AppleWebKit/.test(agent) && !/Chrom|Android/.test(agent);
const SETTLE_MS = 140;

// Once zooming stops, the cards are laid out at the size they are shown at, and the wrapper scales them back
// so that every canvas coordinate stays the same. While the camera moves, only the usual transform changes.
export function crispStyle(zoom) {
  const size = Math.min(4, Math.max(1, Number(zoom) || 1));
  return size < 1.02 ? { zoom: '', transform: '' } : { zoom: String(size), transform: `scale(${1 / size})` };
}

export function useCrispWorld({ worldRef, crispRef, connectionsRef, viewportRef, isMoving }) {
  useEffect(() => {
    const world = worldRef.current, crisp = crispRef.current;
    if (!world || !crisp || !stretchesLayers(navigator.userAgent)) return undefined;
    let timer = 0, frame = 0;
    const settle = () => {
      if (isMoving()) { timer = setTimeout(settle, SETTLE_MS); return; }
      const { x, y, zoom } = viewportRef.current, style = crispStyle(zoom);
      // Without a 3D transform the lines are drawn straight onto the page, already at their final size.
      if (connectionsRef.current) connectionsRef.current.style.transform = `translate(${x}px, ${y}px) scale(${zoom})`;
      if (crisp.style.zoom === style.zoom) return;
      crisp.classList.add('settling');
      crisp.style.zoom = style.zoom; crisp.style.transform = style.transform;
      void crisp.offsetWidth;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => crisp.classList.remove('settling'));
    };
    const wait = () => { clearTimeout(timer); timer = setTimeout(settle, SETTLE_MS); };
    const observer = new MutationObserver(wait);
    observer.observe(world, { attributes: true, attributeFilter: ['style'] });
    document.documentElement.dataset.redraw = 'when-still';
    settle();
    return () => { observer.disconnect(); clearTimeout(timer); cancelAnimationFrame(frame); };
  }, []);
}
