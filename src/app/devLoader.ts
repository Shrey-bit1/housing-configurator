import { showToast } from "../ui/toast";
import { type ProjectFile } from "../core/projectIO";
import { buildUnitExport } from "../core/unitExport";
import { canvas } from "./dom";
import { camera, controls, ctx, flat, flatView, renderer, scene } from "./scene";
import { renderSidebar } from "./sidebar";
import { enterPlanMode, exitPlanMode, planMode } from "./views";
import { syncNorthUI } from "./compass";
import { captureFlatPreview } from "./preview";
import { readAndImport } from "./results";
import { computeDwellingGraph } from "../core/adjacencyGraph";
import { validate } from "../core/rules";
import { appState } from "./state";
import { phase } from "./figures";

/** Dev hook switch, read by the render loop (`src/app/render.ts`): when true
 *  every tween lands on the frame it starts. Only `__app.setAnimations`
 *  changes it, so it is always false outside a dev server. */
export let instantMotion = false;

// ---- Dev-only `?project=` loader ------------------------------------------
// Opens the app with a project already loaded, so a fixture can be examined
// without a human operating the file picker. `import.meta.env.DEV` is replaced by
// the literal `false` in a production build, so this whole block is dropped by
// tree-shaking and never ships.
//
// It goes through `readAndImport`, the SAME function the Import button calls, so
// parsing, the confirm, error handling and history behave identically. Only where
// the File comes from differs. A bare name resolves against `testflats/`.
/** Dev builds only: the `window.__app` hook, and the `?project=` load. */
export function initDevLoader(): void {
  if (import.meta.env.DEV) {
    // Dev-only handle on the live state, so a check can MEASURE the scene rather
    // than read a screenshot. The `?project=` loader made fixtures scriptable and
    // this makes their result scriptable too: span widths, marker positions, view
    // toggles and mesh visibility are all questions a picture answers badly.
    // Same `import.meta.env.DEV` gate, so it is dropped from a production build.
    // ---- Settling, for the ready flag ----
    // Work in flight: every `fetch` (the store, the library, `?project=`) and
    // every file import. `quietFrames` counts rendered frames since the last
    // input event or finished piece of work; ready needs two, so the frame that
    // shows the result has been drawn.
    let busy = 0;
    let quietFrames = 0;
    const touch = () => { quietFrames = 0; };
    const track = <T,>(p: Promise<T>): Promise<T> => {
      busy++;
      touch();
      return p.finally(() => { busy--; touch(); });
    };
    const realFetch = window.fetch.bind(window);
    window.fetch = (...args: Parameters<typeof fetch>) => track(realFetch(...args));
    for (const type of ["pointerdown", "pointerup", "keydown", "keyup", "click", "drop", "change", "wheel"])
      window.addEventListener(type, touch, true);
    const countFrame = () => { quietFrames++; requestAnimationFrame(countFrame); };
    requestAnimationFrame(countFrame);
    const isReady = () => busy === 0 && quietFrames >= 2;

    // Animations off: CSS animations and transitions, orbit damping, and the
    // scene tweens (`instantMotion`). The style tag is added and removed whole.
    const noMotionCss = document.createElement("style");
    noMotionCss.textContent =
      "*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}";

    (window as unknown as { __app: unknown }).__app = {
      flat, flatView, camera, scene, controls, renderer,
      /** True once nothing is in flight (no fetch, no import) and two frames
       *  have rendered since the last input or finished work. A test waits on
       *  it rather than a fixed time. */
      get ready(): boolean {
        return isReady();
      },
      /** A short summary of the flat and the app around it, for a test to
       *  compare against expected values. Rules are computed fresh through the
       *  same `validate` the check chip uses; the report panel is untouched. */
      summary() {
        const graph = computeDwellingGraph(flat.floors);
        const violations = validate(graph, flat.orientationPreference);
        const count = (sev: string) => violations.filter((v) => v.severity === sev).length;
        return {
          ready: isReady(),
          phase,
          send: appState.sendState,
          group: appState.session?.code || null,
          floors: flat.floors.map((f) => {
            const rooms: Record<string, number> = {};
            for (const inst of f.store.instances.values())
              rooms[inst.def.type] = (rooms[inst.def.type] ?? 0) + 1;
            return {
              rooms: Object.fromEntries(Object.entries(rooms).sort(([a], [b]) => a.localeCompare(b))),
              doors: f.doors.length,
              entrances: f.entrances.length,
            };
          }),
          rules: {
            hard: count("hard"),
            soft: count("soft"),
            note: count("note"),
            failed: [...new Set(violations.map((v) => v.ruleId))].sort(),
          },
        };
      },
      /** One fixed view for screenshots: the bubble diagram closed, the camera
       *  framed on the flat at the default axonometric angle (or straight down
       *  for "plan"), zoom 1. Through the app's own plan-mode switch, which
       *  closes the diagram and reframes both ways. The same flat in the same
       *  window gives the same view. */
      fixCamera(view: "axo" | "plan" = "axo") {
        enterPlanMode();
        if (view === "axo") exitPlanMode();
        else ctx.frameBox(flatView.contentBox(), "top");
        touch();
      },
      /** `setAnimations(false)` turns animation off until the page reloads or
       *  `setAnimations(true)`: CSS animations and transitions, orbit damping,
       *  and the scene tweens (they land on the frame they start). */
      setAnimations(on: boolean) {
        instantMotion = !on;
        controls.enableDamping = on;
        if (on) noMotionCss.remove();
        else document.head.appendChild(noMotionCss);
        touch();
      },
      enterPlanMode, exitPlanMode, isPlanMode: () => planMode,
      /** Render one frame and write the canvas to `captures/<name>` through the
       *  dev server's capture sink (vite.config.ts). The render has to happen in
       *  the same turn as the read, because the context is created without
       *  `preserveDrawingBuffer`, so anything read a frame later comes back
       *  cleared. */
      /** Build a `dwelling-unit` export from the CURRENT state, through the real
       *  exporter. Dev-only, beside `capture`, and for the same reason: it lets a
       *  check produce the actual artefact rather than describe it. Run 0021 used
       *  it to re-export every library unit so each carries `openCeilings`. */
      buildUnit(name: string, color: string) {
        return buildUnitExport(flat, name, color);
      },
      capture(name: string): Promise<unknown> {
        renderer.render(scene, camera);
        return fetch(`/__capture?name=${encodeURIComponent(name)}`, {
          method: "POST",
          body: canvas.toDataURL("image/png"),
        }).then((r) => r.json());
      },
      /** The one axonometric every flat gets (run 0024), through the exact
       *  function `saveLibraryEntry` and Publish call. Dev-only handle so a
       *  check can drive it directly and read the camera/controls before and
       *  after, to prove it leaves the live view untouched. */
      capturePreview(): { dataUrl: string; bytes: number } {
        return captureFlatPreview();
      },
      /** Load a project (a library entry's `sourceProject`, typically) and
       *  capture its preview in one call, for a batch re-render driven from
       *  outside the app. No confirm, no toast: this is a dev tool operating
       *  on state nobody is looking at, not a user-facing import. Run 0024
       *  used it once to put every committed library unit through the same
       *  function a session publish now uses. */
      loadAndCapturePreview(sourceProject: unknown): { dataUrl: string; bytes: number } {
        flat.loadProject(sourceProject as ProjectFile);
        renderSidebar();
        syncNorthUI();
        return captureFlatPreview();
      },
    };
    const wanted = new URLSearchParams(location.search).get("project");
    if (wanted) {
      const url = wanted.includes("/") ? wanted : `/testflats/${wanted}`;
      track(
        fetch(url)
          .then((r) => {
            if (!r.ok) throw new Error(`${r.status} ${r.statusText}`);
            return r.blob();
          })
          .then((blob) => readAndImport(new File([blob], url.split("/").pop() ?? "project.json")))
          .catch((err) => showToast("error", `?project= could not load ${url}: ${err.message}`)),
      );
    }
  }
}
