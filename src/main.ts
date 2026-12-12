// Start-up, in one place. Files in src/app/ only define things when they load;
// everything they do at start-up is in an init function, called here in order.
// The order is the one the app has always started in: each step may read what
// the steps before it created (the elements, the scene, the floors, ...).
import { showToast } from "./ui/toast";
import { showsLanding } from "./core/flatState";
import { readDraft, forgetThisBrowser, asksToForget, withoutFresh, DRAFT_RESTORED } from "./core/draft";
import { readSession } from "./session/session";
import { initDom } from "./app/dom";
import { initScene } from "./app/scene";
import { initInteraction } from "./app/interaction";
import { renderSidebar } from "./app/sidebar";
import { initSelectionReadout } from "./app/selectionReadout";
import { initViews, resetToExtent } from "./app/views";
import { initSaveOpenMenu } from "./app/saveOpenMenu";
import { initCompass } from "./app/compass";
import { initValidation } from "./app/validation";
import { initSave } from "./app/save";
import { initFigures, refreshFlatFigures } from "./app/figures";
import { initSteps, setStep } from "./app/steps";
import { initLanding, showLanding } from "./app/landing";
import { draftStore, initSession, openSaveDialog, sessionStorageArea } from "./app/session";
import { initResults } from "./app/results";
import { initLibrary } from "./app/library";
import { initDevLoader } from "./app/devLoader";
import { initFileDrop } from "./app/fileDrop";
import { initUndo, restoreState } from "./app/undo";
import { animate, initRender } from "./app/render";
import { appState } from "./app/state";

initDom(); // the landing fragment, then every element lookup
initScene(); // three.js scene, the flat and its view
initInteraction(); // ghost, picker, pointer controllers; floor 0 bound to them
renderSidebar(); // palette and floor tabs
initSelectionReadout(); // the double-height tool
initViews(); // shortcuts, Frame, view buttons, bubble diagram, Display card
initSaveOpenMenu();
initCompass(); // north dial; Cutaway/Seeds/Structure/Interface toggles
// Initial view: frame whatever's on the (likely empty) starting floor instead
// of a hardcoded camera position, so this stays correct however the default
// grid size changes.
resetToExtent();
initValidation(); // a layout change drops the report
initSave(); // first send state; the save column's folds
initFigures(); // the check chips
initSteps(); // the two step tabs
initLanding(); // the landing's doors and forms; the More buttons
initSession(); // who you are, which group
initResults(); // send and More buttons; the hidden file picker
initLibrary(); // the unit library panel
initDevLoader(); // dev only: window.__app, ?project=
initFileDrop(); // dropping a .json onto the viewport
initUndo(); // the History; undo/redo buttons and keys
initRender(); // resize handling

// The send panel's own state needs one startup read rather than waiting for
// a first "open", and the figures, the drop hint and the step gate all come
// from the same first pass.
// `?fresh` forgets this browser before anything is read, with no question
// asked (run 0040). It is for the operator, who restarts often and should not
// have to answer a dialog every time. The address is cleaned afterwards, so a
// reload does not forget again, and `replaceState` rather than a navigation so
// nothing reloads here either. It clears exactly what the written line clears,
// because it calls the same one function.
if (asksToForget(location.search)) {
  forgetThisBrowser(draftStore);
  appState.session = readSession(sessionStorageArea, "");
  // `window.history`, because `appState.history` is the undo stack.
  window.history.replaceState(null, "", withoutFresh(location.href));
}

// The flat is kept as you draw (run 0036), so a refresh, a closed tab or a
// crash no longer costs an afternoon. `readDraft` is the one rule that says
// whether to bring it back: a URL naming a project wins over it, and a draft
// with no rooms in it is not worth announcing. The restore goes through
// `restoreState`, which is the same rebuild an import and an undo use.
const draft = readDraft(draftStore, location.search);
if (draft !== null) {
  restoreState(draft);
  showToast("info", DRAFT_RESTORED);
}

void openSaveDialog();
refreshFlatFigures();
setStep("draw");
// The landing decides itself, from the URL alone (src/core/flatState.ts). A
// link that already names a project or a group belongs to someone coming
// back, and opens straight into the editor.
if (showsLanding(location.search)) showLanding();

animate();
