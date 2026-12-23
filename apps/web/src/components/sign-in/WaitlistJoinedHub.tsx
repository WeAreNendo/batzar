import type { FormEvent } from "react";
import { useState, useSyncExternalStore } from "react";
import { z } from "zod";
import { call } from "../../auth/client.ts";
import { checkRefusal, waitlistRefusal } from "../../auth/refusals.ts";
import { useTurnstile } from "../../hooks/use-turnstile.ts";
import { Callout } from "@/components/batzar/callout";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Action, Refusal, TurnstileLine } from "./parts.tsx";

/** Key in `sessionStorage` sharing Waitlist context with `/waitlist/joined`. */
export const waitlistContextKey = "batzar-waitlist-context";

const WaitlistContextSchema = z.object({
  source: z.enum(["form", "code"]),
  email: z.string().optional(),
  note: z.string().optional(),
});

export type WaitlistContext = z.infer<typeof WaitlistContextSchema>;

const noteLength = 1000;
const subscribeClient = (): (() => void) => () => undefined;

/** Persists Waitlist submission context for the current browser tab. */
export function saveWaitlistContext(context: WaitlistContext): void {
  try {
    sessionStorage.setItem(waitlistContextKey, JSON.stringify(context));
  } catch {
    // Storage refused: `/waitlist/joined` degrades to its context-free state.
  }
}

function readRawWaitlistContext(): string | null {
  try {
    return sessionStorage.getItem(waitlistContextKey);
  } catch {
    return null;
  }
}

function parseWaitlistContext(raw: string | null): WaitlistContext | undefined {
  if (raw === null) {
    return undefined;
  }
  try {
    const parsed = WaitlistContextSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) {
      return undefined;
    }
    return {
      source: parsed.data.source,
      email: parsed.data.email === "" ? undefined : parsed.data.email,
      note: parsed.data.note,
    };
  } catch {
    return undefined;
  }
}

/**
 * Context-aware Waitlist follow-up (`14 B`): shows the submitted address when known in this tab,
 * and asks a newcomer who signed in with an address that has no account, by a code or a provider,
 * what they would use Batzar for, the note the Operator reads (#341). The form is open until a
 * note is saved, then may be edited.
 */
export function WaitlistJoinedHub() {
  const initialRaw = useSyncExternalStore(subscribeClient, readRawWaitlistContext, () => null);
  const [savedContext, setSavedContext] = useState<WaitlistContext>();
  const context = savedContext ?? parseWaitlistContext(initialRaw);

  const [expandedOverride, setExpandedOverride] = useState<boolean>();
  const [noteOverride, setNoteOverride] = useState<string>();
  const [emailOverride, setEmailOverride] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const turnstile = useTurnstile("waitlist");

  const email = emailOverride ?? context?.email ?? "";
  const note = noteOverride ?? context?.note ?? "";
  // Open until a note is saved: whoever arrives here, by a code or a provider, is asked first.
  const expanded = expandedOverride ?? (context?.note === undefined && !saved);

  async function submitNote(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (busy) {
      return;
    }
    const trimmedEmail = (context?.email ?? email).trim();
    const trimmedNote = note.trim();
    if (trimmedEmail === "") {
      setError("Enter the email address on the Waitlist.");
      return;
    }
    if (trimmedNote === "") {
      setError("Say in a few words what you would use Batzar for.");
      return;
    }
    setBusy(true);
    setError(undefined);
    const taken = await turnstile.take();
    if ("why" in taken) {
      if (taken.why !== "left") {
        setError(checkRefusal("waitlist", taken.why));
      }
      setBusy(false);
      return;
    }
    const answered = await call("/auth/waitlist", {
      email: trimmedEmail,
      note: trimmedNote,
      turnstile_token: taken.token,
    });
    if (!answered.ok) {
      setError(waitlistRefusal(answered));
      setBusy(false);
      return;
    }
    const updated: WaitlistContext = {
      source: context?.source ?? "form",
      email: trimmedEmail,
      note: trimmedNote,
    };
    saveWaitlistContext(updated);
    setSavedContext(updated);
    setSaved(true);
    setExpandedOverride(false);
    setBusy(false);
  }

  function cancelWait(): void {
    turnstile.leave();
    setBusy(false);
  }

  return (
    <div data-island="waitlist-joined-hub" className="mt-5 grid gap-4">
      {context?.email !== undefined && (
        <Callout variant="success" title={`Saved for ${context.email}`}>
          {saved
            ? "Your note has been updated for our alpha review."
            : context.source === "code"
              ? "Your first sign-in added this address to the Waitlist."
              : "Your request and note are queued for review."}
        </Callout>
      )}

      {!expanded ? (
        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setSaved(false);
              setError(undefined);
              setExpandedOverride(true);
            }}
          >
            {context?.note !== undefined || saved
              ? "Edit your Waitlist note"
              : "Add a note about your use case"}
          </Button>
        </div>
      ) : (
        <form
          onSubmit={(event) => void submitNote(event)}
          className="rounded-xl border bg-muted/25 p-4"
        >
          <FieldGroup>
            <Refusal>{error}</Refusal>
            {context?.email === undefined && (
              <Field>
                <FieldLabel htmlFor="joined-email">Email address</FieldLabel>
                <Input
                  id="joined-email"
                  name="email"
                  type="email"
                  required
                  maxLength={254}
                  value={email}
                  onChange={(event) => setEmailOverride(event.target.value)}
                  readOnly={busy}
                  className="h-10"
                />
              </Field>
            )}
            <Field>
              <div className="flex items-baseline justify-between gap-2">
                <FieldLabel htmlFor="joined-note">What would you use Batzar for?</FieldLabel>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {note.length} / {noteLength}
                </span>
              </div>
              <Textarea
                id="joined-note"
                name="note"
                required
                maxLength={noteLength}
                value={note}
                onChange={(event) => setNoteOverride(event.target.value)}
                readOnly={busy}
                className="min-h-20"
              />
              <FieldDescription>
                Helps us prioritize accounts for your agents, repositories, or Workspace.
              </FieldDescription>
            </Field>
            <div className="flex flex-wrap items-center gap-2">
              <Action type="submit" working={busy} disabled={busy} className="sm:w-auto sm:flex-1">
                {busy
                  ? turnstile.check === "passed"
                    ? "Saving note…"
                    : "Saving once the check passes…"
                  : "Save note"}
              </Action>
              {busy ? (
                <Button type="button" variant="outline" onClick={cancelWait}>
                  Cancel check
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setError(undefined);
                    setExpandedOverride(false);
                  }}
                >
                  Cancel
                </Button>
              )}
            </div>
          </FieldGroup>
          <TurnstileLine turnstile={turnstile} waitsFor="saving your note" />
        </form>
      )}
    </div>
  );
}
