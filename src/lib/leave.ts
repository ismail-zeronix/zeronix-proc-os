/**
 * The one question before leaving a document that is being typed. The editor registers it while it is needed; anything
 * that navigates by code (the header search, a Back button) goes through `leaveVia`. Links are caught by the editor itself.
 */
type Ask = (go: () => void, href?: string) => void;

let ask: Ask | null = null;
let held = 0;

/** `entries`: how many extra history entries the editor added in front of the page (see useLeaveGuard). */
export function holdPage(fn: Ask | null, entries = 0) {
  ask = fn;
  held = entries;
}
export const heldEntries = () => held;

export function leaveVia(go: () => void, href?: string) {
  if (ask) ask(go, href);
  else go();
}
