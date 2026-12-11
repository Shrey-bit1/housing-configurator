// Start-up only. The app itself lives in src/app/, one file per section of what
// used to be this file. Each of those files imports the one before it first
// (`import "./dom"` in scene.ts, and so on), and this file imports the last one,
// so their top-level code runs in the same order it ran in when it was one file.
import "./app/render";
import { showToast } from "./ui/toast";
import { showsLanding } from "./core/flatState";
import { readDraft, forgetThisBrowser, asksToForget, withoutFresh, DRAFT_RESTORED } from "./core/draft";
import { readSession } from "./session/session";
import { refreshFlatFigures } from "./app/figures";
import { setStep } from "./app/steps";
import { showLanding } from "./app/landing";
import { draftStore, openSaveDialog, sessionStorageArea } from "./app/session";
import { restoreState } from "./app/undo";
import { animate } from "./app/render";
import { appState } from "./app/state";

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
