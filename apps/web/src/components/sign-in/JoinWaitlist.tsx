import type { FormEvent } from "react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { call } from "../../auth/client.ts";
import { checkRefusal, waitlistRefusal } from "../../auth/refusals.ts";
import { useTurnstile } from "../../hooks/use-turnstile.ts";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Action, Refusal, TurnstileLine } from "./parts.tsx";
import { saveWaitlistContext } from "./WaitlistJoinedHub.tsx";

/** The longest note the API takes. */
const noteLength = 1000;

const never = (): (() => void) => () => undefined;

/**
 * The form that joins the Waitlist (`14 B`, ADR-0033): an address and what the person would use
 * Batzar for. May be sent before Turnstile completes, with character counter and check cancellation.
 */
export function JoinWaitlist() {
  // The form is written on the server: sent before this island runs, it would put the address in
  // the page's own.
  const ready = useSyncExternalStore(
    never,
    () => true,
    () => false,
  );
  const [busy, setBusy] = useState(false);
  const [noteCount, setNoteCount] = useState(0);
  const [error, setError] = useState<string | undefined>();
  const turnstile = useTurnstile("waitlist");
  const requestId = useRef(0);

  useEffect(() => {
    const restored = (event: PageTransitionEvent): void => {
      if (event.persisted) {
        setBusy(false);
      }
    };
    window.addEventListener("pageshow", restored);
    return () => window.removeEventListener("pageshow", restored);
  }, []);

  async function ask(
    email: string,
    note: string,
    current: () => boolean,
  ): Promise<string | undefined> {
    if (note === "") {
      return "Say in a few words what you would use Batzar for.";
    }
    const taken = await turnstile.take();
    if (!current()) {
      return undefined;
    }
    if ("why" in taken) {
      return taken.why === "left" ? undefined : checkRefusal("waitlist", taken.why);
    }
    const joined = await call("/auth/waitlist", { email, note, turnstile_token: taken.token });
    if (!current()) {
      return undefined;
    }
    return joined.ok ? undefined : waitlistRefusal(joined);
  }

  async function join(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (busy) {
      return;
    }
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    const note = String(form.get("note") ?? "").trim();
    requestId.current += 1;
    const mine = requestId.current;
    const current = (): boolean => mine === requestId.current;
    setBusy(true);
    setError(undefined);
    const failure = await ask(email, note, current);
    if (!current()) {
      return;
    }
    if (failure === undefined) {
      saveWaitlistContext({ source: "form", email, note });
      window.location.assign("/waitlist/joined");
      return;
    }
    setError(failure);
    setBusy(false);
  }

  function cancel(): void {
    requestId.current += 1;
    turnstile.leave();
    setBusy(false);
  }

  return (
    <div data-island="join-waitlist" className="mt-7">
      <form
        onSubmit={(event) => {
          void join(event);
        }}
      >
        <FieldGroup>
          <Refusal>{error}</Refusal>
          <Field>
            <FieldLabel htmlFor="email">Email address</FieldLabel>
            <Input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              required
              maxLength={254}
              readOnly={busy}
              className="h-11"
            />
          </Field>
          <Field>
            <div className="flex items-baseline justify-between gap-2">
              <FieldLabel htmlFor="note">What would you use Batzar for?</FieldLabel>
              <span className="text-xs text-muted-foreground tabular-nums">
                {noteCount} / {noteLength}
              </span>
            </div>
            <Textarea
              id="note"
              name="note"
              required
              maxLength={noteLength}
              readOnly={busy}
              onChange={(event) => setNoteCount(event.target.value.length)}
              className="min-h-24"
              aria-describedby="note-help"
            />
            <FieldDescription id="note-help">
              A few words: your agents, your project, your Workspace. It helps us choose whom to let
              in next.
            </FieldDescription>
          </Field>
          <div className="flex flex-wrap items-center gap-2">
            <Action
              type="submit"
              working={busy}
              disabled={busy || !ready}
              // Before the island runs, the browser itself must refuse to send the form, which only the
              // `disabled` attribute does. No dimming for that moment: the button would blink.
              focusableWhenDisabled={ready}
              className={ready ? "flex-1" : "flex-1 disabled:opacity-100 data-disabled:opacity-100"}
            >
              {busy
                ? turnstile.check === "passed"
                  ? "Joining…"
                  : "Joining once the check passes…"
                : "Join the Waitlist"}
            </Action>
            {busy && (
              <Button type="button" variant="outline" className="h-11" onClick={cancel}>
                Cancel
              </Button>
            )}
          </div>
        </FieldGroup>
      </form>
      <TurnstileLine turnstile={turnstile} waitsFor="this form" />
    </div>
  );
}
