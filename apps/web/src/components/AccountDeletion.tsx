import type { FormEvent } from "react";
import { useState } from "react";
import { call } from "../auth/client.ts";
import { BusyButton } from "@/components/batzar/busy-button";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

/**
 * Inline confirmation of an account's deletion (`16` inline card on `/account`, #109): the
 * Owner types the address they sign in with, then the API deletes the account and expires the
 * session, leaving for the home page.
 */
export function AccountDeletion({ email, allowed }: { email: string; allowed: boolean }) {
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();

  const matches = typed.trim() === email;

  function confirm(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (!allowed || busy) {
      return;
    }
    const submitted = String(new FormData(event.currentTarget).get("email") ?? "").trim();
    setBusy(true);
    setError(undefined);
    void call("/auth/account/delete", { email: submitted }).then((answer) => {
      if (answer.ok) {
        window.location.assign("/");
        return;
      }
      setError(answer.message);
      setBusy(false);
    });
  }

  return (
    <div data-island="account-deletion">
      <form onSubmit={confirm} className="grid gap-4">
        <Field data-disabled={!allowed}>
          <FieldLabel htmlFor="confirm-email">
            <span className="wrap-anywhere">Type your address, {email}, to confirm</span>
          </FieldLabel>
          <Input
            id="confirm-email"
            name="email"
            type="email"
            autoComplete="off"
            value={typed}
            onChange={(event) => {
              setTyped(event.target.value);
              setError(undefined);
            }}
            required
            disabled={!allowed || busy}
          />
          {typed.length > 0 && (
            <FieldDescription className={matches ? "text-success" : undefined}>
              {matches ? "Matches your account email." : `Type ${email} exactly to confirm.`}
            </FieldDescription>
          )}
        </Field>
        {error === undefined ? null : <FieldError>{error}</FieldError>}
        <div className="flex flex-wrap items-center gap-2">
          <BusyButton type="submit" variant="destructive" busy={busy} disabled={!allowed}>
            Delete my account for good
          </BusyButton>
          {typed.length > 0 && !busy && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setTyped("");
                setError(undefined);
              }}
            >
              Cancel
            </Button>
          )}
        </div>
      </form>
    </div>
  );
}
