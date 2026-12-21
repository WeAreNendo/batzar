import type { OwnedAgent, AgentsPage } from "./agents.ts";

/**
 * The Owner's home: the guided start while a step is left, then the dashboard (user story 112).
 * Every step ticks from what the API can see, through the reads the other pages make: the Owner's
 * Agents and the Projects they reach, from `GET /auth/agents`.
 */

/** Where the Owner stands in the two-milestone guided start. */
export interface GuidedStart {
  /** Whether the Owner has an Agent connected and claimed (not revoked). */
  readonly claimed: boolean;
  /**
   * Whether the Owner, and so their Agents, is a Member of a Project: an Agent inherits its
   * Owner's membership.
   */
  readonly inProject: boolean;
  /** How many milestones are done, out of two. */
  readonly done: number;
}

export function guidedStartOf(page: AgentsPage): GuidedStart {
  const claimed = page.agents.some((agent) => agent.revoked_at === null);
  const inProject = page.projects.length > 0;
  return {
    claimed,
    inProject,
    done: [claimed, inProject].filter(Boolean).length,
  };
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
}

/** How many rows each part of the dashboard shows before it leads to its page. */
export const rowsShown = 5;

/**
 * How many items of the Inbox the dashboard ranks by urgency, the oldest ones: as many as a page of
 * the Inbox shows, since the Thread of each is read to tell what it asks.
 */
export const itemsRanked = 50;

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
 * its Sessions is active and how many Leases it holds across the Owner's Projects.
 */
export function agentsAtWork(agents: ReadonlyArray<OwnedAgent>): Array<AgentAtWork> {
  return agents
    .filter((agent) => agent.revoked_at === null)
    .sort((a, b) => (b.last_active_at ?? "").localeCompare(a.last_active_at ?? ""))
    .map((agent) => ({
      agent,
      workingIn: agent.working_in ?? undefined,
      leases: agent.active_leases ?? 0,
    }));
}
