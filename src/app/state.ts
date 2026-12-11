import type { History } from "../core/history";
import type { SendState } from "../core/flatState";
import type { SessionSettings } from "../session/session";

/**
 * The app's variables that more than one file assigns. An ES module cannot
 * assign a variable it imports, so these live on one object instead. Each is
 * still given its first value where main.ts used to declare it (the line
 * `appState.x = ...` in the file that owned it), so start-up order is unchanged;
 * only `history` starts here, because it was declared without a value.
 * Every other app variable stays a plain `let` in the file that assigns it.
 */
export const appState = {
  history: undefined as History | undefined,
  designNumber: 0,
  sendState: "never" as SendState,
  complaints: [] as string[],
  saveColorTouched: false,
  session: undefined as unknown as SessionSettings,
  openLibraryUnitId: null as string | null,
};
