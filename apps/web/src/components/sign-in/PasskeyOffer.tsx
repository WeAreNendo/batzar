import { FingerprintIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { passkeyNameOf } from "../../auth/device-name.ts";
import { passkeyOffered } from "../../auth/landing.ts";
import { addPasskeyHere, passkeyAlreadyHere } from "../../auth/passkeys.ts";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Action, Refusal } from "./parts.tsx";

type Step = { name: "offer" } | { name: "created"; passkey: string } | { name: "already-here" };

/**
 * Offers a passkey on this device after the first sign-in of this browser by a provider or a code
 * (ADR-0012), in one click: Batzar names it after the device (#434). Then leads to `next`. Offered
 * once per browser: the account page adds one at any time, and renames it.
 */
export function PasskeyOffer({ next }: { next: string }) {
  const [step, setStep] = useState<Step>({ name: "offer" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  useEffect(passkeyOffered, []);

  // A new step is read from its title.
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (step.name !== "offer") {
      title.current?.focus();
    }
  }, [step.name]);

  async function add(): Promise<void> {
    if (busy) {
      return;
    }
    setBusy(true);
    setError(undefined);
    const passkey = passkeyNameOf(window.navigator);
    const failure = await addPasskeyHere(passkey);
    setBusy(false);
    if (failure === undefined) {
      setStep({ name: "created", passkey });
    } else if (failure.code === passkeyAlreadyHere) {
      setStep({ name: "already-here" });
    } else {
      setError(failure.message);
    }
  }

  return (
    <div data-island="passkey-offer">
      <h1
        ref={title}
        tabIndex={-1}
        className="text-2xl font-semibold tracking-tight text-balance outline-none"
      >
        {step.name === "offer"
          ? "Sign in with one touch next time?"
          : step.name === "created"
            ? "Your passkey is ready"
            : "This device already has a passkey"}
      </h1>
      <p className="mt-1.5 text-sm text-pretty text-muted-foreground">
        {step.name === "offer" ? (
          "A passkey on this device signs you in with your fingerprint, your face or its PIN."
        ) : step.name === "created" ? (
          <>
            It is named <span className="text-foreground">{step.passkey}</span> in your account.
          </>
        ) : (
          "Next time, choose “Use a passkey” to sign in with it."
        )}
      </p>
      <div className="mt-6 grid gap-2">
        {step.name === "offer" ? (
          <>
            {error !== undefined && (
              <div className="mb-2">
                <Refusal>{error}</Refusal>
              </div>
            )}
            <Action
              icon={<FingerprintIcon />}
              working={busy}
              disabled={busy}
              onClick={() => void add()}
            >
              {busy ? "Waiting for your device…" : "Create a passkey"}
            </Action>
            <a
              href={next}
              className={cn(buttonVariants({ variant: "ghost" }), "h-11 text-muted-foreground")}
            >
              Not now
            </a>
          </>
        ) : (
          <a href={next} className={cn(buttonVariants(), "h-11")}>
            Continue
          </a>
        )}
      </div>
    </div>
  );
}
