import type { Pool } from "pg";
import type { RoleChange } from "../accounts/store.ts";
import { inTransaction } from "./sql.ts";

/**
 * Gives `memberId` the role `role` in the team Workspace `workspaceId`, on behalf of `actorId`, one
 * of its `owner`s, in one transaction (`WorkspaceStore.setRole`, issue #410). The Workspace's row is
 * locked first, for update, as a departure locks it: of two `owner`s who demote each other at once,
 * the second reads that they are no longer one. The actor, who never changes their own role, stays
 * an `owner`, so that the Workspace always keeps one.
 */
export async function setMemberRole(
  pool: Pool,
  workspaceId: string,
  actorId: string,
  memberId: string,
  role: string,
): Promise<RoleChange> {
  return inTransaction(pool, async (client) => {
    const { rows: workspaces } = await client.query<{ personal_owner_id: string | null }>(
      "SELECT personal_owner_id FROM workspaces WHERE id = $1 FOR UPDATE",
      [workspaceId],
    );
    const { rows: members } = await client.query<{ owner_id: string; role: string }>(
      "SELECT owner_id, role FROM workspace_members WHERE workspace_id = $1",
      [workspaceId],
    );
    const [workspace] = workspaces;
    const actor = members.find((member) => member.owner_id === actorId);
    if (workspace === undefined || actor === undefined) {
      return "workspace_not_found";
    }
    if (workspace.personal_owner_id !== null) {
      return "workspace_personal";
    }
    if (actor.role !== "owner") {
      return "role_required";
    }
    if (memberId === actorId) {
      return "own_role";
    }
    const { rowCount } = await client.query(
      "UPDATE workspace_members SET role = $3 WHERE workspace_id = $1 AND owner_id = $2",
      [workspaceId, memberId, role],
    );
    return rowCount === 0 ? "member_not_found" : "changed";
  });
}
