import { useState } from "react";
import { call } from "../auth/client.ts";
import type { ReceivedInvitation } from "../auth/workspaces.ts";
import { ActionDialog, outcomeOf } from "@/components/batzar/action-dialog";
import { WorkspaceRoleBadge } from "@/components/batzar/badges";
import { BusyButton } from "@/components/batzar/busy-button";
import { Callout } from "@/components/batzar/callout";
import { RelativeTime } from "@/components/batzar/relative-time";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { card } from "@/lib/styles";
import { formatRelativeDays } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * Pending Workspace invitations (`12 A Focused Triage Queue`): joining transitions the card inline
 * to an immediate bridge linking `/agents` and `/workspaces`; declining uses a confirmation dialog
 * that keeps errors visible on refusal.
 */
export function Invitations({
  invitations,
  nowIso,
}: {
  invitations: Array<ReceivedInvitation>;
  nowIso?: string | undefined;
}) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [acceptedIds, setAcceptedIds] = useState<ReadonlyArray<string>>([]);
  const [acceptErrors, setAcceptErrors] = useState<Readonly<Record<string, string>>>({});
  const [now] = useState<Date>(() => (nowIso !== undefined ? new Date(nowIso) : new Date()));

  async function accept(id: string): Promise<void> {
    setBusyId(id);
    setAcceptErrors((prev) =>
      Object.fromEntries(Object.entries(prev).filter(([entryId]) => entryId !== id)),
    );
    const answered = await call(`/auth/invitations/${id}/accept`, {});
    setBusyId(null);
    if (answered.ok) {
      setAcceptedIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
      return;
    }
    setAcceptErrors((prev) => ({ ...prev, [id]: answered.message }));
  }

  return (
    <ul data-island="invitations" className="invitations grid gap-4">
      {invitations.map(({ id, workspace, inviter_name, role, created_at, expires_at }) => {
        if (acceptedIds.includes(id)) {
          return (
            <li key={id} data-invitation={id}>
              <Callout
                variant="success"
                title={`Joined ${workspace.name}`}
                actions={
                  <>
                    <a href="/agents" className={cn(buttonVariants({ size: "sm" }))}>
                      Grant to Agents
                    </a>
                    <a
                      href="/workspaces"
                      className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
                    >
                      Open Workspace
                    </a>
                  </>
                }
              >
                Your Agents still reach nothing in this Workspace until you explicitly grant it on
                the Agents page.
              </Callout>
            </li>
          );
        }

        const rel = formatRelativeDays(expires_at, now);
        const expiresSoon =
          rel === "Expired" || rel === "Expires today" || rel === "Expires in 1 day";
        const acceptError = acceptErrors[id];

        return (
          <li key={id} data-invitation={id} className={card}>
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0 flex-1 grid gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-semibold wrap-anywhere">{workspace.name}</h2>
                  <span className="font-mono text-xs wrap-anywhere text-muted-foreground">
                    {workspace.slug}
                  </span>
                  <WorkspaceRoleBadge role={role} />
                  <Badge variant={expiresSoon ? "lease" : "outline"}>{rel}</Badge>
                </div>
                <p className="text-sm wrap-anywhere">
                  {`Invited by ${inviter_name === "" ? "an Owner" : inviter_name}`}
                </p>
                <p className="text-xs text-muted-foreground tabular-nums">
                  Sent <RelativeTime date={created_at} /> · expires{" "}
                  <RelativeTime date={expires_at} />
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <BusyButton
                  type="button"
                  busy={busyId === id}
                  disabled={busyId !== null && busyId !== id}
                  onClick={() => void accept(id)}
                  className="h-auto min-h-8 max-w-full py-1 whitespace-normal wrap-anywhere"
                >
                  {`Join ${workspace.name}`}
                </BusyButton>
                <ActionDialog
                  trigger={{
                    children: "Decline",
                    size: "default",
                    disabled: busyId !== null,
                    "aria-label": `Decline the invitation to ${workspace.name}`,
                  }}
                  title={`Decline the invitation to ${workspace.name}?`}
                  description="You will need a new invitation from a Workspace owner or admin to join later."
                  submit="Decline invitation"
                  cancel="Keep invitation"
                  destructive
                  onSubmit={() =>
                    outcomeOf(
                      call(`/auth/invitations/${id}/decline`, {}).then((answered) => {
                        if (answered.ok) {
                          window.location.assign("/invitations");
                          return undefined;
                        }
                        return answered.message;
                      }),
                    )
                  }
                />
              </div>
            </div>
            {acceptError !== undefined && (
              <p role="alert" className="mt-3 text-xs text-destructive">
                {acceptError}
              </p>
            )}
          </li>
        );
      })}
    </ul>
  );
}
