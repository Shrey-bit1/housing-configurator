import { showToast } from "../ui/toast";
import { createUnitBrowser, type UnitBrowser } from "../library/unitBrowser";
import * as W from "../core/words";
import { storeAbsentText } from "../session/session";
import { viewport } from "./dom";
import { UNITS_MANIFEST_URL } from "./save";
import { importProjectText } from "./results";
import { appState } from "./state";

// ---- Unit library browser (docs/library-format.md) ----
// The browser is the self-contained src/library module: it takes the manifest
// URL and hands back the fetched dwelling-unit file. Extracting sourceProject
// and running it through the NORMAL import path (confirm included) happens
// here, where the app's import machinery lives — the module knows nothing
// about this app's formats.
export let unitBrowser: UnitBrowser;

/** Create the library panel and wire the Units button. */
export function initLibrary(): void {
  unitBrowser = createUnitBrowser({
    manifestUrl: UNITS_MANIFEST_URL,
    mount: viewport,
    // The neighbours' flats (run 0023): the store's poll and one-flat calls on
    // this origin, for whatever session code is set at refresh time.
    session: {
      stateUrl: () => (appState.session.code ? `/api/session/${encodeURIComponent(appState.session.code)}` : null),
      flatUrl: (id) => `/api/session/${encodeURIComponent(appState.session.code)}/flats/${encodeURIComponent(id)}`,
      previewUrl: (id) => `/api/session/${encodeURIComponent(appState.session.code)}/flats/${encodeURIComponent(id)}/preview`,
      residentName: () => appState.session.resident.trim(),
    },
    // Rename is DEV-ONLY for the same reason saving is: the manifest lives on
    // disk beside the units and only the dev server can write it. Omitting the
    // callback in a production build leaves the cards read-only, which is what
    // the module does without it.
    onRename: import.meta.env.DEV
      ? async (entry, newName) => {
          const res = await fetch("/__library/rename", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ id: entry.id, name: newName }),
          });
          const r = (await res.json()) as { ok: boolean; error?: string };
          if (!r.ok) throw new Error(r.error ?? "unknown error");
          showToast("info", W.renamed(entry.id, newName));
        }
      : undefined,
    // Delete is DEV-ONLY beside Rename and saving, and for the same reason: the
    // manifest and the two files live on disk and only the dev server can remove
    // them. Without the sink the control is simply absent rather than broken.
    onDelete: import.meta.env.DEV
      ? async (entry) => {
          const res = await fetch("/__library/delete", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ id: entry.id }),
          });
          const r = (await res.json()) as { ok: boolean; error?: string; removed?: string[] };
          if (!r.ok) throw new Error(r.error ?? "unknown error");
          showToast("info", W.deleted(entry.name, r.removed?.length ?? 0));
        }
      : undefined,
    storeAbsentText,
    openUnitId: () => appState.openLibraryUnitId,
    onOpen: (file, source) => {
      file
        .text()
        .then((text) => {
          let src: unknown;
          try {
            src = (JSON.parse(text) as { sourceProject?: unknown }).sourceProject;
          } catch {
            src = undefined;
          }
          if (!src || typeof src !== "object") {
            showToast("error", W.noSourceProject(file.name));
            return;
          }
          // A copy, not the library file: the import names nothing, so saving
          // the opened design later creates a NEW entry (ids suffix, never
          // overwrite). The panel closes only when something actually loaded —
          // declining the replace-confirm keeps it open.
          if (importProjectText(JSON.stringify(src))) {
            // AFTER the import, which clears this: a library card's open is the
            // one path that sets it, so the Delete control can refuse this flat.
            if ("areaM2" in source) appState.openLibraryUnitId = source.id;
            unitBrowser.close();
          }
        })
        .catch((err: Error) => showToast("error", W.couldNotReadNamed(file.name, err.message)));
    },
  });
  document.getElementById("units-btn")!.addEventListener("click", () => unitBrowser.toggle());
}
