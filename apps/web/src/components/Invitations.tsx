import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { call } from "../auth/client.ts";
import type { Refused } from "../auth/client.ts";
import type { ReceivedInvitation } from "../auth/workspaces.ts";
import { addressOf, roleInWords, roleLabel } from "./Workspaces.tsx";
import { ActionDialog } from "@/components/batzar/action-dialog";
import { BusyButton } from "@/components/batzar/busy-button";
import { buttonVariants } from "@/components/ui/button";
import { invitationAnswered } from "@/lib/answered-invitations";
import { formatExpiry } from "@/lib/format";
import { rows } from "@/lib/styles";
import { cn } from "@/lib/utils";

/** Why an answer did not go through, in the words of the row. */
function reasonOf(refused: Refused): string {
  return refused.code === "invitation_not_found"
    ? "This invitation is no longer pending: it was withdrawn or answered, or it expired."
    : refused.message;
}

/** One invitation: who invites, where, with which role and until when, then what became of it. */
function InvitationRow({
  invitation,
  now,
  onJoined,
}: {
  invitation: ReceivedInvitation;
  now: Date;
  onJoined: (() => void) | undefined;
}) {
  const { id, workspace, role, inviter_name, expires_at } = invitation;
  const [outcome, setOutcome] = useState<"joined" | "declined">();
  const [joining, setJoining] = useState(false);
  const [refusal, setRefusal] = useState<string>();
  const row = useRef<HTMLLIElement>(null);

  // The button that had the focus is gone: the row keeps it.
  useEffect(() => {
    if (outcome !== undefined) {
      row.current?.focus();
    }
  }, [outcome]);

  async function send(verb: "accept" | "decline"): Promise<void> {
    setRefusal(undefined);
    const answered = await call(`/auth/invitations/${id}/${verb}`, {});
    if (!answered.ok) {
      setRefusal(reasonOf(answered));
      return;
    }
    setOutcome(verb === "accept" ? "joined" : "declined");
    invitationAnswered();
    if (verb === "accept") {
      onJoined?.();
    }
  }

  async function join(): Promise<void> {
    setJoining(true);
    await send("accept");
    setJoining(false);
  }

  const name = <strong className="font-semibold">{workspace.name}</strong>;
  return (
    <li
      ref={row}
      tabIndex={-1}
      data-invitation={id}
      data-outcome={outcome}
      className="flex flex-col gap-3.5 p-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset sm:flex-row sm:items-center sm:gap-5 sm:px-5"
    >
      <div className="min-w-0 flex-1 text-sm/relaxed wrap-anywhere">
        {outcome === undefined && (
          <Lines
            detail={`You would be ${roleInWords(roleLabel(role))}. It ${formatExpiry(expires_at, now)}.`}
          >
            {inviter_name === "" ? "An Owner" : inviter_name} invites you to join {name}.
          </Lines>
        )}
        <div role="status">
          {outcome === "joined" && (
            <Lines detail="Your Agents reach nothing there yet.">
              You are now {roleInWords(roleLabel(role))} of {name}.
            </Lines>
          )}
          {outcome === "declined" && (
            <p className="text-muted-foreground">
              You declined the invitation to {workspace.name}.
            </p>
          )}
        </div>
        {refusal !== undefined && (
          <p role="alert" className="mt-1.5 text-destructive">
            {refusal}
          </p>
        )}
      </div>
      {outcome === undefined && (
        <div className="flex flex-wrap gap-2">
          <BusyButton
            type="button"
            busy={joining}
            aria-label={`Join ${workspace.name}`}
            onClick={() => void join()}
          >
            Join
          </BusyButton>
          <ActionDialog
            trigger={{
              children: "Decline",
              size: "default",
              disabled: joining,
              "aria-label": `Decline the invitation to ${workspace.name}`,
            }}
            title="Decline this invitation?"
            description={`To join ${workspace.name} later, you will need a new one.`}
            submit="Decline"
            cancel="Keep it"
            // A refusal closes the dialog too: the row says why.
            onSubmit={async () => {
              await send("decline");
              return undefined;
            }}
            onDone={() => undefined}
          />
        </div>
      )}
      {outcome === "joined" && (
        <div className="flex flex-wrap gap-2">
          <a href="/agents" className={cn(buttonVariants())}>
            Give an Agent access
          </a>
          <a
            href={addressOf({ workspaceId: workspace.id, tab: "overview" }, [workspace])}
            className={cn(buttonVariants({ variant: "outline" }))}
          >
            Open it
          </a>
        </div>
      )}
    </li>
  );
}

/** What a row says, and the muted line under it. */
function Lines({ children, detail }: { children: ReactNode; detail: string }) {
  return (
    <>
      <p>{children}</p>
      <p className="text-muted-foreground">{detail}</p>
    </>
  );
}

/**
 * The Workspace invitations that await the Owner (issue #429), a row for each, the same above their
 * Workspaces and on Home: answered in place, one after the other.
 */
export function Invitations({
  invitations,
  now,
  onJoined,
}: {
  invitations: ReadonlyArray<ReceivedInvitation>;
  /** When the page was read, so that the server and the browser say the same. */
  now: string;
  /** Called once the Owner is a Member of another Workspace. */
  onJoined?: () => void;
}) {
  return (
    <ul aria-label="Workspace invitations" className={rows}>
      {invitations.map((invitation) => (
        <InvitationRow
          key={invitation.id}
          invitation={invitation}
          now={new Date(now)}
          onJoined={onJoined}
        />
      ))}
    </ul>
  );
}
