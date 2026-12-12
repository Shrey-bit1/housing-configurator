import { showToast } from "../ui/toast";
import { canSend, NO_WAY_IN } from "../core/flatState";
import { resetToExtent } from "./views";
import { phase } from "./figures";
import { openSaveDialog } from "./session";

// ---- Two steps, one panel at a time (run 0027) ------------------------------
// `body[data-step]` is the whole switch; style.css shows and hides against it,
// and nothing moves in the DOM, so the scene is never rebuilt by a step change.
// Step 02 is locked while `canSend` says the flat has no way in, and pressing
// it anyway says why rather than doing nothing.

type Step = "draw" | "send";
let stepDrawBtn: HTMLButtonElement;
let stepSendBtn: HTMLButtonElement;
let forwardGoBtn: HTMLButtonElement;
let forwardWhyEl: HTMLElement;
let step: Step = "draw";

export function setStep(next: Step): void {
  if (next === "send" && !canSend(phase)) {
    showToast("warn", NO_WAY_IN);
    return;
  }
  step = next;
  document.body.dataset.step = next;
  syncStepTabs();
  if (next === "send") {
    // The flat is shown whole and centred on this screen, so the camera is
    // framed on arrival. `resetToExtent` is the same framing Frame does.
    resetToExtent();
    void openSaveDialog(); // the proposed number may be stale by now
  }
}

/** The tabs read the current step and the gate, and nothing else. Called on
 *  every mutating action through `refreshFlatFigures`, so an entrance placed
 *  in step 01 lights step 02 up at once. */
export function syncStepTabs(): void {
  const open = canSend(phase);
  // Run 0034: the bar's 02 and the viewport's forward button read this ONE
  // call, on the same line, so they cannot disagree about whether the flat
  // is ready. The sentence under the button is the same sentence the bar's
  // 02 carries as its title.
  forwardGoBtn.setAttribute("aria-disabled", String(!open));
  forwardWhyEl.textContent = open ? "" : NO_WAY_IN;
  stepDrawBtn.setAttribute("aria-selected", String(step === "draw"));
  stepSendBtn.setAttribute("aria-selected", String(step === "send"));
  stepDrawBtn.classList.toggle("done", step === "send");
  // `aria-disabled` rather than `disabled`: a disabled button fires no click
  // at all, so the one resident who most needs to hear why the step is shut
  // would press it and get silence (found live). It stays pressable and
  // answers; `setStep` is what actually refuses.
  stepSendBtn.setAttribute("aria-disabled", String(!open));
  stepSendBtn.title = open ? "" : NO_WAY_IN;
  // A flat that loses its way in while step 02 is up (an entrance deleted
  // through undo, say) drops back rather than stranding a resident on a
  // screen whose one button cannot work.
  if (step === "send" && !open) setStep("draw");
}

/** Look up the two step tabs and the forward button, and wire them. */
export function initSteps(): void {
  stepDrawBtn = document.getElementById("step-draw") as HTMLButtonElement;
  stepSendBtn = document.getElementById("step-send") as HTMLButtonElement;
  forwardGoBtn = document.getElementById("forward-go") as HTMLButtonElement;
  forwardWhyEl = document.getElementById("forward-why") as HTMLElement;
  stepDrawBtn.addEventListener("click", () => setStep("draw"));
  stepSendBtn.addEventListener("click", () => setStep("send"));
  // One way forward out of step 01 (run 0034). It goes through `setStep`, which
  // is the same refusal the bar's 02 gets, so an asleep press says why rather
  // than doing nothing.
  forwardGoBtn.addEventListener("click", () => setStep("send"));
}
