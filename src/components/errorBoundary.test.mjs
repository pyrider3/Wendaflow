import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

test("ErrorBoundary defines root AppErrorBoundary and isolated SurfaceErrorBoundary with recovery actions", () => {
  const src = fs.readFileSync(new URL("./ErrorBoundary.jsx", import.meta.url), "utf8");
  assert.match(src, /export class AppErrorBoundary extends React\.Component/);
  assert.match(src, /export class SurfaceErrorBoundary extends React\.Component/);
  assert.match(src, /getDerivedStateFromError/);
  assert.match(src, /componentDidCatch/);
  assert.match(src, /prevProps\.resetKey !== this\.props\.resetKey/);
});

test("main.jsx wraps App root, CanvasCard, ThreadView, and Inspector in error boundaries", () => {
  const main = fs.readFileSync(new URL("../main.jsx", import.meta.url), "utf8");
  assert.match(main, /<AppErrorBoundary><App \/><\/AppErrorBoundary>/);
  assert.match(main, /<SurfaceErrorBoundary[\s\S]*?<CanvasCard/);
  assert.match(main, /<SurfaceErrorBoundary[\s\S]*?<ThreadView/);
  assert.match(main, /<SurfaceErrorBoundary[\s\S]*?<Inspector/);
});
