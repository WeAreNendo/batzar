import { FingerprintIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { passkeyOffered } from "../../auth/landing.ts";
import { addPasskeyHere } from "../../auth/passkeys.ts";
import { Callout } from "@/components/batzar/callout";
import { buttonVariants } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { Action, Refusal } from "./parts.tsx";

/**
 * Offers a passkey on this device after the first sign-in of this browser by a provider or a code
 * (ADR-0012), then leads to `next`. Offered once per browser: the account page adds one at any time.
 */
export function PasskeyOffer({ next }: { next: string }) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  useEffect(passkeyOffered, []);

  async function add(): Promise<void> {
    if (busy) {
      return;
    }
    setBusy(true);
    setError(undefined);
    const failure = await addPasskeyHere(name.trim());
    if (failure === undefined) {
      window.location.assign(next);
      return;
    }
    setError(failure.message);
    setBusy(false);
  }

  const alreadyExists = error === "This device already holds a passkey for this account.";

  return (
    <div data-island="passkey-offer" className="mt-7 grid gap-4">
      <Refusal>{error}</Refusal>
      {alreadyExists && (
        <Callout
          variant="info"
          title="Passkey already saved on this device"
          actions={
            <a href={next} className={cn(buttonVariants({ size: "sm" }))}>
              Continue to destination
            </a>
          }
        >
          You can sign in with that passkey directly next time.
        </Callout>
      )}
      <Field>
        <FieldLabel htmlFor="offer-passkey-name">Device label (optional)</FieldLabel>
        <Input
          id="offer-passkey-name"
          name="passkey_name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="Work laptop"
          maxLength={100}
          disabled={busy}
          className="h-11"
        />
        <FieldDescription>Helps you recognize this passkey later on Your account.</FieldDescription>
      </Field>
      <Action
        type="button"
        icon={<FingerprintIcon />}
        working={busy}
        disabled={busy}
        onClick={() => {
          void add();
        }}
      >
        {busy ? "Waiting for your device…" : "Create a passkey"}
      </Action>
      <a
        href={next}
        className={cn(buttonVariants({ variant: "ghost" }), "h-11 text-muted-foreground")}
      >
        Not now
      </a>
    </div>
  );
}
