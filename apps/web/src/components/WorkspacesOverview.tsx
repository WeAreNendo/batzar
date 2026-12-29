import { useEffect, useState } from "react";
import type { OwnedAgent } from "../auth/agents.ts";
import { call } from "../auth/client.ts";
import { WorkspacesPage } from "../auth/workspaces.ts";
import type { ReceivedInvitation } from "../auth/workspaces.ts";
import { Invitations } from "./Invitations.tsx";
import { WorkspaceList } from "./Workspaces.tsx";

/**
 * The Owner's Workspaces under the invitations they received (issue #429): a Workspace they join
 * enters the table at once, as the API then lists it.
 */
export function WorkspacesOverview({
  page: initialPage,
  agents,
  invitations,
  now,
  invited,
}: {
  page: WorkspacesPage;
  agents?: ReadonlyArray<OwnedAgent> | undefined;
  /** The invitations pending, or nothing when the API could not say. */
  invitations: ReadonlyArray<ReceivedInvitation> | undefined;
  now: string;
  /** The address of an Owner who followed the link of an invitation. */
  invited?: string | undefined;
}) {
  const [page, setPage] = useState(initialPage);
  const invitationShown = invitations !== undefined && invitations.length > 0;

  // The link found its invitation: a reload, once it is answered, must not say that none is pending.
  useEffect(() => {
    if (invited !== undefined && invitationShown) {
      window.history.replaceState(null, "", "/workspaces");
    }
  }, [invited, invitationShown]);

  async function readAgain(): Promise<void> {
    const answer = await call("/auth/workspaces");
    const read = answer.ok ? WorkspacesPage.safeParse(answer.body) : undefined;
    // Not read: the row of the invitation still leads to the Workspace.
    if (read?.success === true) {
      setPage(read.data);
    }
  }

  return (
    <div className="grid gap-6">
      {invitations === undefined ? (
        <p className="text-sm text-muted-foreground">
          Your invitations could not be read just now. Reload this page in a moment.
        </p>
      ) : invitations.length > 0 ? (
        <Invitations invitations={invitations} now={now} onJoined={() => void readAgain()} />
      ) : (
        invited !== undefined && (
          <p className="text-sm wrap-anywhere text-muted-foreground">
            {`No invitation is pending for ${invited}. An invitation is for the address it was sent to.`}
          </p>
        )
      )}
      <WorkspaceList page={page} agents={agents} />
    </div>
  );
}
