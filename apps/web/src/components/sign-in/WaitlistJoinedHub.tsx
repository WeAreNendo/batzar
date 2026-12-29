import type { FormEvent } from "react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { z } from "zod";
import { call } from "../../auth/client.ts";
import { checkRefusal, waitlistRefusal } from "../../auth/refusals.ts";
import { useTurnstile } from "../../hooks/use-turnstile.ts";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Action, Refusal, TurnstileLine } from "./parts.tsx";

/** Key in `sessionStorage` sharing Waitlist context with `/waitlist/joined`. */
export const waitlistContextKey = "batzar-waitlist-context";

const WaitlistContextSchema = z.object({
  // How this tab came to know the address: the person proved it, with a code or at a provider, or
  // only typed it in the form of `/waitlist/joined`, which proves nothing.
  source: z.enum(["form", "code", "provider"]),
  email: z.string().min(1),
  note: z.string().optional(),
});

export type WaitlistContext = z.infer<typeof WaitlistContextSchema>;

const noteLength = 1000;
/** The number of characters shows once fewer than this are left. */
const noteLengthNear = 100;
const count = new Intl.NumberFormat("en");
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
    return WaitlistContextSchema.safeParse(JSON.parse(raw)).data;
  } catch {
    return undefined;
  }
}

/** What the page knows: the `address` the API gave it, or what this tab kept. */
function contextOf(
  address: string | undefined,
  kept: WaitlistContext | undefined,
): WaitlistContext | undefined {
  if (address === undefined) {
    return kept;
  }
  // A note kept for another address is not this one's.
  const note = kept?.email.toLowerCase() === address.toLowerCase() ? kept.note : undefined;
  return { source: "provider", email: address, note };
}

/** The field a refusal of the page itself is about. */
type Missing = { field: "email" | "note"; why: string };

/**
 * The Waitlist's page (#433). Whoever has just proven an address, with a code or at a provider,
 * reads that it is on the Waitlist, and is asked one thing: what they would use Batzar for, the
 * note an Operator reads (#341). `address` is the one a provider proved. Anyone else may add a note
 * to an address they type, and never learns whether it is on the Waitlist. A saved note can be read
 * again and edited.
 */
export function WaitlistJoinedHub({ address }: { address?: string | undefined }) {
  const keptRaw = useSyncExternalStore(subscribeClient, readRawWaitlistContext, () => null);
  const [savedContext, setSavedContext] = useState<WaitlistContext>();
  const context = savedContext ?? contextOf(address, parseWaitlistContext(keptRaw));
  const known = context !== undefined && context.source !== "form";

  const [editing, setEditing] = useState(false);
  const [emailTyped, setEmailTyped] = useState<string>();
  const [noteTyped, setNoteTyped] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [missing, setMissing] = useState<Missing>();
  const [error, setError] = useState<string>();
  const turnstile = useTurnstile("waitlist");

  const email = emailTyped ?? context?.email ?? "";
  const note = noteTyped ?? context?.note ?? "";
  const saved = context?.note !== undefined && !editing;

  // The API gives the address once: this tab keeps it, for a reload.
  useEffect(() => {
    if (address !== undefined) {
      const kept = contextOf(address, parseWaitlistContext(readRawWaitlistContext()));
      if (kept !== undefined) {
        saveWaitlistContext(kept);
      }
    }
  }, [address]);

  // The page came without the address that this tab keeps, so its title spoke to anyone.
  useEffect(() => {
    if (known) {
      document.title = "You're on the Waitlist · Batzar";
    }
  }, [known]);

  // The form and the saved note replace one another: the keyboard follows.
  const noteField = useRef<HTMLTextAreaElement>(null);
  const emailField = useRef<HTMLInputElement>(null);
  const edit = useRef<HTMLButtonElement>(null);
  const moved = useRef(false);
  useEffect(() => {
    if (moved.current) {
      moved.current = false;
      (saved ? edit : noteField).current?.focus();
    }
  }, [saved]);

  function refuse(field: Missing["field"], why: string): void {
    setMissing({ field, why });
    (field === "email" ? emailField : noteField).current?.focus();
  }

  async function submitNote(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (busy) {
      return;
    }
    setMissing(undefined);
    setError(undefined);
    const to = (known ? context.email : email).trim();
    const written = note.trim();
    if (!known && (to === "" || emailField.current?.validity.valid === false)) {
      refuse("email", "Enter an email address, such as you@example.com.");
      return;
    }
    if (written === "") {
      refuse("note", "Say in a few words what you would use Batzar for.");
      return;
    }
    setBusy(true);
    const taken = await turnstile.take();
    if ("why" in taken) {
      setError(taken.why === "left" ? undefined : checkRefusal("waitlist", taken.why));
      setBusy(false);
      return;
    }
    const answered = await call("/auth/waitlist", {
      email: to,
      note: written,
      turnstile_token: taken.token,
    });
    setBusy(false);
    if (!answered.ok) {
      setError(waitlistRefusal(answered));
      return;
    }
    const updated: WaitlistContext = {
      source: known ? context.source : "form",
      email: to,
      note: written,
    };
    saveWaitlistContext(updated);
    moved.current = true;
    setSavedContext(updated);
    setEmailTyped(undefined);
    setNoteTyped(undefined);
    setEditing(false);
  }

  return (
    <div data-island="waitlist-joined-hub">
      <h1 className="text-2xl font-semibold tracking-tight">
        {known
          ? "You're on the Waitlist"
          : saved
            ? "Your note is saved"
            : "Add a note to your request"}
      </h1>
      <p className="mt-1.5 text-sm text-pretty text-muted-foreground">
        {known ? (
          <>
            You get one email, at{" "}
            <span className="wrap-anywhere text-foreground">{context.email}</span>, when you can
            create your account.
          </>
        ) : saved ? (
          "If this address is on the Waitlist, it gets one email when it can create its account."
        ) : (
          "It tells us what you would use Batzar for. A person reads every note."
        )}
      </p>
      <p role="status" className="sr-only">
        {saved && savedContext !== undefined && "Your note is saved."}
      </p>

      {saved ? (
        <section aria-labelledby="joined-saved" className="mt-6">
          <div className="flex items-center justify-between gap-2">
            <h2 id="joined-saved" className="text-sm font-medium">
              Your note
            </h2>
            <Button
              ref={edit}
              variant="ghost"
              className="-mr-2.5 text-muted-foreground"
              aria-label="Edit your note"
              onClick={() => {
                moved.current = true;
                setEditing(true);
              }}
            >
              Edit
            </Button>
          </div>
          <p className="mt-1 text-sm wrap-anywhere whitespace-pre-line text-muted-foreground">
            {context.note}
          </p>
        </section>
      ) : (
        // Its own words for what is missing, at the field, in place of the browser's.
        <form noValidate onSubmit={(event) => void submitNote(event)} className="mt-6">
          <FieldGroup>
            <Refusal>{error}</Refusal>
            {!known && (
              <Field>
                <FieldLabel htmlFor="joined-email">Email address on the Waitlist</FieldLabel>
                <Input
                  ref={emailField}
                  id="joined-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  maxLength={254}
                  value={email}
                  onChange={(event) => setEmailTyped(event.target.value)}
                  readOnly={busy}
                  aria-invalid={missing?.field === "email" || undefined}
                  aria-describedby={missing?.field === "email" ? "joined-email-why" : undefined}
                  className="h-11"
                />
                {missing?.field === "email" && (
                  <FieldError id="joined-email-why">{missing.why}</FieldError>
                )}
              </Field>
            )}
            <Field>
              <FieldLabel htmlFor="joined-note">What would you use Batzar for?</FieldLabel>
              <Textarea
                ref={noteField}
                id="joined-note"
                name="note"
                required
                maxLength={noteLength}
                value={note}
                onChange={(event) => setNoteTyped(event.target.value)}
                readOnly={busy}
                aria-invalid={missing?.field === "note" || undefined}
                aria-describedby={
                  missing?.field === "note"
                    ? "joined-note-why joined-note-help"
                    : "joined-note-help"
                }
                className="min-h-24"
              />
              {missing?.field === "note" && (
                <FieldError id="joined-note-why">{missing.why}</FieldError>
              )}
              <FieldDescription
                id="joined-note-help"
                className="flex flex-wrap justify-between gap-x-4"
              >
                {/* Without an address, the sentence under the title says who reads it. */}
                <span>
                  {known ? "In a few words. A person reads every note." : "In a few words."}
                </span>
                {note.length > noteLength - noteLengthNear && (
                  <span className="tabular-nums">
                    {count.format(note.length)} / {count.format(noteLength)}
                  </span>
                )}
              </FieldDescription>
            </Field>
            <Action type="submit" working={busy} disabled={busy}>
              {busy ? "Saving note…" : "Save note"}
            </Action>
          </FieldGroup>
        </form>
      )}
      {/* Stays in the page once a note is saved: the next one sent asks the same widget again. */}
      <TurnstileLine turnstile={turnstile} waitsFor="your note" waiting={busy} shown={!saved} />

      {known && (
        <p className="mt-6 border-t pt-4 text-xs text-pretty text-muted-foreground">
          Your address and your note are stored in the European Union. They are erased when you
          create your account, or 90 days after our email.
        </p>
      )}
    </div>
  );
}
