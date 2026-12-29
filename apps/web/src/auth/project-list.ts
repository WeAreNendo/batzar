import type { Api } from "../api.ts";
import { threadsOf } from "./inbox.ts";
import type { InboxRead } from "./inbox.ts";
import { ProjectPage, readAsOwner } from "./projects.ts";
import type { ProjectSummary } from "./projects.ts";

/** How many Projects a page of `/projects` shows. */
export const projectsShown = 50;

/**
 * Every Project of the signed-in Owner's Workspaces, in the API's order, or `undefined` when they
 * cannot be read. All of them, 100 a request, since the API lists the oldest first: one that awaits
 * the Owner could be on any of its pages.
 */
export async function readProjects(
  api: Api,
  request: Request,
): Promise<Array<ProjectSummary> | undefined> {
  const projects: Array<ProjectSummary> = [];
  let token: string | null = null;
  do {
    const query = new URLSearchParams({ limit: "100" });
    if (token !== null) {
      query.set("page_token", token);
    }
    const page = await readAsOwner(api, request, `/v1/projects?${query}`, ProjectPage);
    if (page === undefined) {
      return undefined;
    }
    projects.push(...page.items);
    token = page.next_page;
  } while (token !== null);
  return projects;
}

/** A Project of the list, with how many of its Threads await the Owner. */
export interface ListedProject {
  readonly project: ProjectSummary;
  readonly awaiting: number;
}

/**
 * The Projects that await the Owner `ownerId`, then the others, the most recently active first in
 * both. A Thread counts once however many of its items await, as on Home and in the Inbox.
 */
export function listProjects(
  projects: ReadonlyArray<ProjectSummary>,
  inbox: InboxRead | undefined,
  ownerId: string,
): Array<ListedProject> {
  const threads = Map.groupBy(
    threadsOf(inbox?.items ?? [], ownerId),
    ({ first }) => first.project_id,
  );
  return projects
    .map((project) => ({ project, awaiting: threads.get(project.id)?.length ?? 0 }))
    .toSorted(
      (a, b) =>
        Number(b.awaiting > 0) - Number(a.awaiting > 0) ||
        (b.project.last_activity_at ?? "").localeCompare(a.project.last_activity_at ?? ""),
    );
}
