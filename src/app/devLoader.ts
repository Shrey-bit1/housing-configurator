import "./library";
import { showToast } from "../ui/toast";
import { type ProjectFile } from "../core/projectIO";
import { buildUnitExport } from "../core/unitExport";
import { canvas } from "./dom";
import { camera, controls, floors, renderer, scene } from "./scene";
import { renderSidebar } from "./sidebar";
import { enterPlanMode, exitPlanMode, planMode } from "./views";
import { syncNorthUI } from "./compass";
import { captureFlatPreview } from "./preview";
import { readAndImport } from "./results";

// ---- Dev-only `?project=` loader ------------------------------------------
// Opens the app with a project already loaded, so a fixture can be examined
// without a human operating the file picker. `import.meta.env.DEV` is replaced by
// the literal `false` in a production build, so this whole block is dropped by
// tree-shaking and never ships.
//
// It goes through `readAndImport`, the SAME function the Import button calls, so
// parsing, the confirm, error handling and history behave identically. Only where
// the File comes from differs. A bare name resolves against `testflats/`.
if (import.meta.env.DEV) {
  // Dev-only handle on the live state, so a check can MEASURE the scene rather
  // than read a screenshot. The `?project=` loader made fixtures scriptable and
  // this makes their result scriptable too: span widths, marker positions, view
  // toggles and mesh visibility are all questions a picture answers badly.
  // Same `import.meta.env.DEV` gate, so it is dropped from a production build.
  (window as unknown as { __app: unknown }).__app = {
    floors, camera, scene, controls, renderer,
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
      return buildUnitExport(floors, name, color);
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
      floors.loadProject(sourceProject as ProjectFile);
      renderSidebar();
      syncNorthUI();
      return captureFlatPreview();
    },
  };
  const wanted = new URLSearchParams(location.search).get("project");
  if (wanted) {
    const url = wanted.includes("/") ? wanted : `/testflats/${wanted}`;
    fetch(url)
      .then((r) => {
        if (!r.ok) throw new Error(`${r.status} ${r.statusText}`);
        return r.blob();
      })
      .then((blob) => readAndImport(new File([blob], url.split("/").pop() ?? "project.json")))
      .catch((err) => showToast("error", `?project= could not load ${url}: ${err.message}`));
  }
}
