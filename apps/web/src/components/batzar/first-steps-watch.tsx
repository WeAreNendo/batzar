import { useState } from "react";
import { call } from "@/auth/client";
import { usePoll } from "@/hooks/use-poll";

/**
 * Keeps the first steps of Home true while the Owner acts elsewhere, such as in a terminal: asks which
 * are done (`/home/steps`) and reads the page again once that changes, unless the Owner has a panel
 * open, which says itself what it waits for, or just answered an invitation, whose row says what
 * comes next.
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
    if (
      JSON.stringify(answer.body) !== JSON.stringify({ done }) &&
      document.querySelector('[role="dialog"], [data-outcome]') === null
    ) {
      window.location.reload();
    }
  });
  return (
    <p className="text-xs text-muted-foreground">
      {watching ? "Updates by itself" : "Reload the page to sign in again"}
    </p>
  );
}
