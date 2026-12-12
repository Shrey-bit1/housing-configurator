import { tickGhostAnimations } from "../scene/ghostPreview";
import { updateCutaway } from "../scene/cutaway";
import { canvas } from "./dom";
import { camera, controls, ctx, flat, flatView, renderer, scene } from "./scene";
import { ghost } from "./interaction";
import { graphView } from "./views";
import { updateNorthBadge } from "./compass";
import { syncDropHint } from "./figures";
import { instantMotion } from "./devLoader";

// ---- Resize handling ----
/** Keep the renderer sized to the canvas. */
export function initRender(): void {
  const resizeObserver = new ResizeObserver(() => ctx.handleResize());
  resizeObserver.observe(canvas);
  window.addEventListener("resize", () => ctx.handleResize());
}

// ---- Render loop ----
/** Timestamp of the previous frame, for a real delta rather than an assumed
 *  60 fps. The gesture tweens are time-based, so a slow frame must not make the
 *  ghost lag behind the pointer. */
let lastFrameMs = performance.now();

export function animate(): void {
  requestAnimationFrame(animate);
  const now = performance.now();
  // Clamp the delta: a backgrounded tab resumes with a delta of seconds, and an
  // unclamped one would teleport every tween to its destination in one frame.
  const dt = instantMotion ? 1e6 : Math.min(0.1, (now - lastFrameMs) / 1000);
  lastFrameMs = now;
  if (graphView.visible) {
    // In diagram mode: skip the 3D render, drive the bubble diagram instead.
    graphView.frame();
    return;
  }
  // Gesture motion first, so a tween and the frame that shows it agree.
  ghost.tick(dt);
  tickGhostAnimations(dt);
  for (const f of flat.floors) flatView.viewOf(f).gridView.tick(dt);
  controls.update();
  updateCutaway(scene, camera.position, controls.target);
  updateNorthBadge();
  renderer.render(scene, camera);
  // AFTER the render, not before. `Vector3.project` reads
  // `camera.matrixWorldInverse`, which the renderer refreshes as part of
  // rendering, so projecting first uses the PREVIOUS frame's matrix and the
  // outline lags a frame behind the plate under it, which reads as a drift
  // during an orbit. No-op unless the flat is empty and the hint is up.
  syncDropHint();
}
