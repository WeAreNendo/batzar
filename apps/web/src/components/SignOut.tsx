import { useState } from "react";
import { signOut } from "../auth/client.ts";
import { BusyButton } from "@/components/batzar/busy-button";
import { FieldError } from "@/components/ui/field";

/** Signs the Owner out of this browser, from beside the title of their account. */
export function SignOut() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();

  async function leave(): Promise<void> {
    setBusy(true);
    setError(undefined);
    const failure = await signOut();
    if (failure !== undefined) {
      setError(failure);
      setBusy(false);
    }
  }

  return (
    <div data-island="sign-out" className="grid justify-items-end gap-2">
      <BusyButton variant="outline" busy={busy} onClick={() => void leave()}>
        Sign out
      </BusyButton>
      {error !== undefined && <FieldError>{error}</FieldError>}
    </div>
  );
}
