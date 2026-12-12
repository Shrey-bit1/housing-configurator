import { saveOpenBtn, saveOpenMenu } from "./dom";
import { showLanding } from "./landing";
import { fileInput } from "./results";

// ---- Save / Open menu ----
// Export, Import and Export unit collapse into one menu in the top bar. The
// actions themselves are unchanged; only where they are reached from moved.
function setSaveOpenOpen(open: boolean): void {
  saveOpenMenu.classList.toggle("open", open);
  saveOpenBtn.setAttribute("aria-expanded", String(open));
}

/** Wire the Open menu and its two items. */
export function initSaveOpenMenu(): void {
  saveOpenBtn.addEventListener("click", (e) => {
    e.stopPropagation(); // the document handler below would close it again
    setSaveOpenOpen(!saveOpenMenu.classList.contains("open"));
  });
  document.addEventListener("click", () => setSaveOpenOpen(false));
  // The menu reads "Open" since run 0027 and holds no save path at all: step
  // 02's red button is the only thing that sends, and "More" beside it is the
  // only thing that writes files. What is left here are the two ways to bring
  // something IN, which is what the bar is for.
  document.getElementById("menu-import")!.addEventListener("click", () => {
    setSaveOpenOpen(false);
    fileInput.click();
  });
  // Start over goes back to the landing WITHOUT touching the flat. A menu item
  // that quietly destroyed an afternoon's work would be the worst thing in the
  // app; the landing's own primary door reads "Back to your flat" while there
  // is something to come back to, and "Open a file" from there still replaces
  // it through the usual import confirm.
  document.getElementById("menu-start-over")!.addEventListener("click", () => {
    setSaveOpenOpen(false);
    showLanding();
  });
}
