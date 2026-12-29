import { useSyncExternalStore } from "react";

/**
 * How many Workspace invitations the Owner answered since the page was read. The page and the menu
 * are islands of their own, which the server gave the same count: each takes these from it.
 */
let answered = 0;
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Says that the Owner joined a Workspace, or declined its invitation. */
export function invitationAnswered(): void {
  answered += 1;
  for (const listener of listeners) {
    listener();
  }
}

/** How many of the `pending` invitations that the server counted still await the Owner. */
export function useStillPending(pending: number): number {
  const since = useSyncExternalStore(
    subscribe,
    () => answered,
    () => 0,
  );
  return Math.max(0, pending - since);
}
