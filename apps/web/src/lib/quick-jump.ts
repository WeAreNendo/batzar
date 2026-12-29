import type { AgentsPage } from "../auth/agents.ts";
import type { Answer } from "../auth/client.ts";
import { SearchAnswer } from "./search.ts";
import { remaining } from "@/components/batzar/badges";
import { formatRelativeTime } from "@/lib/time";

/** What the quick jump lists, in groups, and how each row leads somewhere (issue #417). */

export type JumpKind = "project" | "agent" | "page" | "task" | "discussion" | "message";

export interface JumpRow {
  readonly key: string;
  readonly kind: JumpKind;
  readonly label: string;
  /** What a Message says, under the title of its Thread. */
  readonly said?: { readonly by: string; readonly excerpt: string } | undefined;
  /** What stands at the end of the row. */
  readonly detail?: string | undefined;
  /** The time left on a Task's Lease. */
  readonly lease?: string | undefined;
  /** Where the row leads; a row without it searches in the Project `searches`. */
  readonly href?: string | undefined;
  readonly searches?: string | undefined;
}

export interface JumpGroup {
  readonly title: string;
  readonly rows: ReadonlyArray<JumpRow>;
}

type Project = AgentsPage["projects"][number];

/** How many Projects and Agents the quick jump lists before anything is typed. */
const listedAtFirst = 6;

/** The Project that the page at `path` belongs to, if any. */
export function projectAt(path: string): string | undefined {
  return /^\/projects\/(prj_\w+)(?:\/|$)/.exec(path)?.[1];
}

/** The Projects, the most recently active first; those with no write yet keep their order. */
export function byActivity(projects: ReadonlyArray<Project>): Array<Project> {
  return projects.toSorted((a, b) =>
    (b.last_activity_at ?? "").localeCompare(a.last_activity_at ?? ""),
  );
}

function projectRow(project: Project): JumpRow {
  const leases = project.active_leases ?? 0;
  const said = [
    (project.last_activity_at ?? "") === ""
      ? "No activity yet"
      : formatRelativeTime(project.last_activity_at ?? "", { local: true }),
    ...(leases > 0 ? [`${leases} active ${leases === 1 ? "Lease" : "Leases"}`] : []),
  ];
  return {
    key: project.id,
    kind: "project",
    label: project.name,
    detail: said.join(" · "),
    href: `/projects/${project.id}`,
  };
}

function agentRow(agent: AgentsPage["agents"][number]): JumpRow {
  const held = agent.leases_in ?? [];
  return {
    key: agent.id,
    kind: "agent",
    label: agent.handle,
    detail: held.length === 0 ? undefined : `in ${held.map(({ name }) => name).join(", ")}`,
    href: `/agents#${agent.id}`,
  };
}

/** The pages that the sidebar does not list: it already leads to the others. */
const pages: ReadonlyArray<JumpRow> = [
  { key: "account", kind: "page", label: "Your account", href: "/account" },
];

/** Whether every word typed is in one of `texts`. */
function has(typed: string, ...texts: ReadonlyArray<string>): boolean {
  const within = texts.join(" ").toLowerCase();
  return typed
    .toLowerCase()
    .split(/\s+/)
    .every((word) => within.includes(word));
}

/** The Projects, Agents and pages that the words typed name, or the first ones before any. */
export function destinations(owned: AgentsPage | undefined, typed: string): Array<JumpGroup> {
  const projects = byActivity(owned?.projects ?? [])
    .filter((project) => has(typed, project.name, project.slug))
    .map(projectRow);
  const agents = (owned?.agents ?? [])
    .filter((agent) => agent.revoked_at === null && has(typed, agent.handle))
    .toSorted((a, b) => (b.last_active_at ?? "").localeCompare(a.last_active_at ?? ""))
    .map(agentRow);
  const most = typed === "" ? listedAtFirst : undefined;
  return [
    { title: "Projects", rows: projects.slice(0, most) },
    { title: "Agents", rows: agents.slice(0, most) },
    { title: "Pages", rows: pages.filter(({ label }) => has(typed, label)) },
  ].filter(({ rows }) => rows.length > 0);
}

/** The Projects to search in for the words typed, but for `searched`, the one searched already. */
export function otherProjects(
  owned: AgentsPage | undefined,
  searched: string | undefined,
): Array<JumpGroup> {
  const rows = byActivity(owned?.projects ?? [])
    .filter(({ id }) => id !== searched)
    .map(({ id, name }): JumpRow => ({
      key: `in-${id}`,
      kind: "project",
      label: name,
      searches: id,
    }));
  return rows.length === 0
    ? []
    : [
        {
          title: searched === undefined ? "Search in a Project" : "Search in another Project",
          rows,
        },
      ];
}

/** What a search of the Project `projectId` had found at `now`, in the groups of the quick jump. */
export function foundGroups(
  answer: SearchAnswer,
  projectId: string,
  projectName: string,
  now: Date,
): Array<JumpGroup> {
  const threads = `/projects/${projectId}/threads`;
  const tasks = answer.tasks.map(({ id, title, lease }): JumpRow => ({
    key: id,
    kind: "task",
    label: title,
    detail: lease?.holder,
    lease: lease === undefined ? undefined : remaining(new Date(lease.expires_at), now),
    href: `${threads}/${id}`,
  }));
  const discussions = answer.discussions.map(({ id, title }): JumpRow => ({
    key: id,
    kind: "discussion",
    label: title,
    href: `${threads}/${id}`,
  }));
  const messages = answer.messages.map(
    ({ id, thread_id, title, type, author, excerpt, paged }): JumpRow => ({
      key: id,
      kind: "message",
      label: title,
      said: { by: `${type.charAt(0).toUpperCase()}${type.slice(1)} from ${author}`, excerpt },
      // The page of a long Thread that holds the Message is looked for once it is chosen.
      href: `${threads}/${thread_id}${paged ? `?message=${id}` : ""}#${id}`,
    }),
  );
  return [
    { title: `Tasks in ${projectName}`, rows: tasks },
    { title: `Discussions in ${projectName}`, rows: discussions },
    { title: `Messages in ${projectName}`, rows: messages },
  ].filter(({ rows }) => rows.length > 0);
}

/** What came of a search: what was found, or the message to show instead. */
export type Searched = { readonly found: SearchAnswer } | { readonly failed: string };

/** Reads the website's answer to a search. A lost connection and a refusal say so differently. */
export function searchedOf(answer: Answer): Searched {
  if (!answer.ok) {
    return {
      failed:
        answer.status === 0 ? "The connection was lost. Check it, then try again." : answer.message,
    };
  }
  const parsed = SearchAnswer.safeParse(answer.body);
  return parsed.success
    ? { found: parsed.data }
    : { failed: "The search failed. Try again in a moment." };
}
