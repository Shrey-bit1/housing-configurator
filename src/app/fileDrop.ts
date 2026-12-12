import { viewport } from "./dom";
import { readAndImport } from "./results";

// Drag-and-drop a .json onto the viewport. A depth counter keeps the highlight
// stable as the pointer moves over child elements (each fires dragenter/leave).
let dropOverlay: HTMLElement;
let dragDepth = 0;

function showDrop(on: boolean): void {
  dropOverlay.classList.toggle("active", on);
}

/** Wire the viewport to take a dropped file. */
export function initFileDrop(): void {
  dropOverlay = document.getElementById("drop-overlay") as HTMLElement;
  viewport.addEventListener("dragenter", (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepth++;
    showDrop(true);
  });
  viewport.addEventListener("dragover", (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
  });
  viewport.addEventListener("dragleave", () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) showDrop(false);
  });
  viewport.addEventListener("drop", (e) => {
    e.preventDefault();
    dragDepth = 0;
    showDrop(false);
    const file = e.dataTransfer?.files?.[0];
    if (file) readAndImport(file);
  });
}

function hasFiles(e: DragEvent): boolean {
  return !!e.dataTransfer && Array.from(e.dataTransfer.types).includes("Files");
}
