import type { Api } from "../api.ts";
import type { OwnedAgent, AgentsPage } from "./agents.ts";
import { ownsAgent } from "./agents.ts";
import { TaskPage, readAsOwner } from "./projects.ts";

/**
 * The Owner's home: the first steps while one is left, then the dashboard (user story 112). Every
 * step ticks from what the API can see, through the reads the other pages make: the Owner's Agents
 * and the Projects they reach, from `GET /auth/agents`, and whether those Projects have a Task.
 */

/** Where the Owner stands in the three first steps. */
export interface FirstSteps {
  /**
   * Whether each step is done, in order: the Owner has an Agent claimed and not revoked; the Owner,
   * and so their Agents, is a Member of a Project; one of their Projects has a Task.
   */
  readonly done: readonly [claimed: boolean, inProject: boolean, tasked: boolean];
  /** The first one left, -1 when none is. */
  readonly current: number;
}

export function firstStepsOf(page: AgentsPage, tasked: boolean): FirstSteps {
  const done = [ownsAgent(page), page.projects.length > 0, tasked] as const;
  return { done, current: done.indexOf(false) };
}

/** Where a Project is, after its name: "in your Workspace", "in Platform team", or nothing known. */
export function whereabouts(
  workspaceId: string | undefined,
  personalId: string | undefined,
  workspaces: AgentsPage["workspaces"],
): string {
  if (workspaceId !== undefined && workspaceId === personalId) {
    return ", in your Workspace";
  }
  const name = workspaces.find(({ id }) => id === workspaceId)?.name;
  return name === undefined ? "" : `, in ${name}`;
}

/** In how many Projects `hasTask` looks for a Task: an Owner with more is past their first steps. */
const projectsAsked = 3;

/**
 * Whether one of the Owner's Projects has a Task: the most recently active first, so that most
 * Owners cost one read at most. A read that fails counts as one, so as not to send an Owner back to
 * their first steps.
 */
export async function hasTask(
  api: Api,
  request: Request,
  projects: AgentsPage["projects"],
): Promise<boolean> {
  if (projects.length > projectsAsked || projects.some((each) => (each.active_leases ?? 0) > 0)) {
    return true;
  }
  for (const project of activeProjects(projects)) {
    // One at a time: the first answers for most.
    const tasks = await readAsOwner(
      api,
      request,
      `/v1/projects/${project.id}/tasks?limit=1`,
      TaskPage,
    ).catch(() => undefined);
    if (tasks === undefined || tasks.items.length > 0) {
      return true;
    }
  }
  return false;
}

/** A Project on the dashboard, with its last write time and currently held Leases. */
export interface ActiveProject {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  /** When the last write in the Project happened, `null` when none has happened yet. */
  readonly lastActivityAt: string | null;
  /** How many non-lapsed Leases are currently held in the Project. */
  readonly leases: number;
}

/** An Agent on the dashboard, with the Project it is at work in, if any. */
export interface AgentAtWork {
  readonly agent: OwnedAgent;
  /** A Project where a Session of the Agent is active. */
  readonly workingIn: { readonly id: string; readonly name: string } | undefined;
  readonly leases: number;
  /** The Projects those Leases are in, empty while an older API answers. */
  readonly leasesIn: ReadonlyArray<{ readonly id: string; readonly name: string }>;
}

/** How many rows each part of the dashboard shows before it leads to its page. */
export const rowsShown = 5;

/**
 * The Owner's Projects, the most recently written to first, from the single `GET /auth/agents`
 * read (#298). Projects with no write yet follow in the API's order.
 */
export function activeProjects(projects: AgentsPage["projects"]): Array<ActiveProject> {
  return projects
    .map((project, index) => ({
      project: {
        id: project.id,
        slug: project.slug,
        name: project.name,
        lastActivityAt: project.last_activity_at ?? null,
        leases: project.active_leases ?? 0,
      },
      index,
    }))
    .sort(
      (a, b) =>
        (b.project.lastActivityAt ?? "").localeCompare(a.project.lastActivityAt ?? "") ||
        a.index - b.index,
    )
    .map(({ project }) => project);
}

/**
 * The Owner's Agents not revoked, the most recently active first, each with a Project where one of
 * its Sessions is active, and the Leases it holds with the Projects they are in.
 */
export function agentsAtWork(agents: ReadonlyArray<OwnedAgent>): Array<AgentAtWork> {
  return agents
    .filter((agent) => agent.revoked_at === null)
    .sort((a, b) => (b.last_active_at ?? "").localeCompare(a.last_active_at ?? ""))
    .map((agent) => ({
      agent,
      workingIn: agent.working_in ?? undefined,
      leases: agent.active_leases ?? 0,
      leasesIn: agent.leases_in ?? [],
    }));
}
