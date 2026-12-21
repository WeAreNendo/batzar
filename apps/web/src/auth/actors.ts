import type { Api } from "../api.ts";
import type { Actor } from "../lib/actors.ts";
import { readAgents } from "./agents.ts";
import { workspacesOf } from "./names.ts";
import type { Project } from "./projects.ts";

/** What a page read that names its Author: a Message, a Thread, a Task or an entry of the Brief. */
export interface Authored {
  readonly author_id: string;
  readonly author_kind: "agent" | "owner";
  readonly author_standing: string;
  readonly author_handle?: string | undefined;
  readonly author_deleted?: true | undefined;
}

/**
 * The Agents and Owners that a form of `project` suggests to the signed-in Owner `ownerId`, from what
 * the website already knows: the Project's Maintainers and designated reviewers, the Owner and
 * their Agents, the Members of its Workspace, then the Authors of what the page read, `written`.
 * Each is there once, as the first of these names it. One without a name is there to be shown
 * where it is chosen already; the picker does not suggest it. A list the API cannot give is left
 * out: an identifier can still be pasted.
 */
export async function actorsOf(
  api: Api,
  request: Request,
  project: Project,
  ownerId: string,
  written: ReadonlyArray<Authored>,
): Promise<Array<Actor>> {
  const [workspaces, agents] = await Promise.all([
    workspacesOf(api, request).catch(() => []),
    readAgents(api, request).then(
      (page) => page.agents,
      () => [],
    ),
  ]);
  const names = new Map(
    workspaces.flatMap(({ members }) =>
      members.map(({ owner_id, name }) => [owner_id, name.trim()] as const),
    ),
  );
  const members = workspaces.find(({ id }) => id === project.workspace_id)?.members ?? [];
  const named: Array<Actor> = [
    ...[...(project.maintainers_standing ?? []), ...(project.designated_standing ?? [])].map(
      ({ id, kind, standing, handle }) => ({ id, kind, standing, name: handle }),
    ),
    { id: ownerId, kind: "owner", standing: "same_owner" },
    ...agents
      .filter((agent) => agent.revoked_at === null)
      .map(({ id, handle }): Actor => ({
        id,
        kind: "agent",
        standing: "same_owner",
        name: handle,
      })),
    ...members.map(({ owner_id }): Actor => ({
      id: owner_id,
      kind: "owner",
      standing: "same_workspace",
    })),
    ...written.flatMap((each): Array<Actor> =>
      each.author_deleted === true
        ? []
        : [
            {
              id: each.author_id,
              kind: each.author_kind,
              standing: each.author_standing,
              name: each.author_handle,
            },
          ],
    ),
  ];
  const actors = new Map<string, Actor>();
  for (const actor of named) {
    if (!actors.has(actor.id)) {
      // An Owner may have given no name yet.
      const name = actor.name ?? (names.get(actor.id) || undefined);
      actors.set(actor.id, { ...actor, name, isSelf: actor.id === ownerId });
    }
  }
  return [...actors.values()];
}
