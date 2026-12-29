import type { ReactNode } from "react";
import { FieldError } from "@/components/ui/field";
import { textLink } from "@/lib/styles";

/** A section of the account page, by its anchor. */
export type AccountAnchor = "passkeys" | "providers" | "delete-account";

/** What stopped a change: the API's code when it gave one, and the message to show. */
export interface Stopped {
  readonly message: string;
  readonly code?: string | undefined;
}

// Better Auth's own code, then the API's.
const oldSignIn = new Set(["SESSION_NOT_FRESH", "recent_sign_in_required"]);

/**
 * What to show of a refusal on the account page. A change that needs a recent sign-in asks for one
 * only now, with a link that comes back to the section `at`.
 */
export function refusalOf({ code, message }: Stopped, at: AccountAnchor): ReactNode {
  return code !== undefined && oldSignIn.has(code) ? (
    <span className="text-foreground">
      <a href={`/sign-in?next=${encodeURIComponent(`/account#${at}`)}`} className={textLink}>
        Sign in again
      </a>{" "}
      to do this.
    </span>
  ) : (
    message
  );
}

/** That refusal under the control it answers. */
export function AccountRefusal({
  stopped,
  at,
}: {
  stopped: Stopped | undefined;
  at: AccountAnchor;
}) {
  return stopped === undefined ? null : <FieldError>{refusalOf(stopped, at)}</FieldError>;
}
