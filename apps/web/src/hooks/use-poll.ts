import { useEffect, useEffectEvent } from "react";

/** How often a page asks whether what it waits for has happened. */
export const pollEveryMs = 5000;

/** Calls `ask` every few seconds while `on` and the page is visible, one call at a time. */
export function usePoll(on: boolean, ask: () => Promise<void>): void {
  const asking = useEffectEvent(ask);
  useEffect(() => {
    if (!on) {
      return;
    }
    let busy = false;
    const timer = setInterval(() => {
      if (busy || document.visibilityState === "hidden") {
        return;
      }
      busy = true;
      void asking().finally(() => {
        busy = false;
      });
    }, pollEveryMs);
    return () => clearInterval(timer);
  }, [on]);
}
