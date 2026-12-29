import { useState } from "react";
import { call } from "@/auth/client";
import { usePoll } from "@/hooks/use-poll";

/** Whether the page must stay as it is for now, whatever was done elsewhere. */
function held(): boolean {
  return (
    document.querySelector('[role="dialog"], [data-outcome], details[data-commands][open]') !==
      null || document.getSelection()?.isCollapsed === false
  );
}

/**
 * Keeps the first steps of Home true while the Owner acts elsewhere, such as in a terminal: asks which
 * are done (`/home/steps`) and reads the page again once that changes, unless the Owner has a panel
 * open, which says itself what it waits for, just answered an invitation, whose row says what comes
 * next, or has text selected or the commands unfolded, which they may be copying. It shows nothing
 * until the Owner is signed out.
 */
export function FirstStepsWatch({ done }: { readonly done: ReadonlyArray<boolean> }) {
  const [watching, setWatching] = useState(true);
  usePoll(watching, async () => {
    const answer = await call("/home/steps");
    if (!answer.ok) {
      // Signed out: the page would ask for ever.
      setWatching(answer.status !== 401);
      return;
    }
    if (JSON.stringify(answer.body) !== JSON.stringify({ done }) && !held()) {
      window.location.reload();
    }
  });
  return (
    <p role="status" className="text-sm text-muted-foreground not-empty:mt-3">
      {watching ? "" : "Reload the page to sign in again"}
    </p>
  );
}
