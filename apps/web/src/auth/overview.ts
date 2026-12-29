import type { z } from "zod";
import type { Api } from "../api.ts";
import { priorities } from "../lib/priorities.ts";
import { TaskPage, readAsOwner } from "./projects.ts";
import type { ActiveSession, Task } from "./projects.ts";

/**
 * What the overview of a Project reads and puts first. The API lists Tasks oldest first, 100 a page
 * at most, so the Tasks still to do are asked for by their state: in a Project that has done
 * hundreds, they would come pages later.
 */

/** The states of a Task that is not closed, those under way first. */
const activeStates = ["in_progress", "in_review", "open"] as const;

/** Tasks of a Project, and whether some were left out. */
export interface TasksRead {
  readonly tasks: ReadonlyArray<Task>;
  readonly more: boolean;
}

/** Reads up to `pages` pages of 100 Tasks of the Project `projectId` that `filter` keeps. */
async function readTasks(
  api: Api,
  request: Request,
  projectId: string,
  filter: Record<string, string>,
  pages: number,
): Promise<TasksRead> {
  const tasks: Array<Task> = [];
  let next: string | null = null;
  for (let read = 0; read < pages; read += 1) {
    const query: URLSearchParams = new URLSearchParams({ ...filter, limit: "100" });
    if (next !== null) {
      query.set("page_token", next);
    }
    // Each page follows from the one before.
    const page: z.infer<typeof TaskPage> | undefined = await readAsOwner(
      api,
      request,
      `/v1/projects/${projectId}/tasks?${query}`,
      TaskPage,
    );
    tasks.push(...(page?.items ?? []));
    next = page?.next_page ?? null;
    if (next === null) {
      break;
    }
  }
  return { tasks, more: next !== null };
}

/**
 * Reads the Tasks not closed yet of the Project `projectId`, those under way first: 100 of each state
 * at most, or more with `pages`.
 */
export async function activeTasksOf(
  api: Api,
  request: Request,
  projectId: string,
  pages = 1,
): Promise<TasksRead> {
  const read = await Promise.all(
    activeStates.map((state) => readTasks(api, request, projectId, { state }, pages)),
  );
  return {
    tasks: read.flatMap(({ tasks }) => tasks),
    more: read.some(({ more }) => more),
  };
}

/** How long before it lapses the API warns the holder of a Lease (`leaseWarning`). */
const lapsesSoonMs = 5 * 60 * 1000;

/** Where a Task not closed stands, in the words of a Project's overview (issue #419). */
export type TaskWord = "Blocked" | "To review" | "At work" | "Ready" | "Waiting";

/** A row of the Tasks of an overview. */
export interface TaskRow {
  readonly task: Task;
  readonly word: TaskWord;
  /** Whether its Lease lapses within minutes unless its holder calls. */
  readonly lapsing: boolean;
}

function wordOf(task: Task): TaskWord {
  if (task.call_for_help !== undefined) {
    return "Blocked";
  }
  if (task.state === "in_review") {
    return "To review";
  }
  if (task.state === "in_progress") {
    return "At work";
  }
  return task.ready ? "Ready" : "Waiting";
}

/** Groups of rows, the first ones first: a Lease about to lapse comes before the others at work. */
const wordRanks: Record<TaskWord, number> = {
  Blocked: 0,
  "To review": 1,
  "At work": 3,
  Ready: 4,
  Waiting: 5,
};

/**
 * The Tasks of an overview, what asks for someone first: Blocked, To review, a Lease about to lapse,
 * then At work, Ready and Waiting. Each group is in the order its Tasks are taken.
 */
export function taskRowsOf(tasks: ReadonlyArray<Task>, now: Date): Array<TaskRow> {
  const rank = ({ word, lapsing }: TaskRow) =>
    word === "At work" && lapsing ? 2 : wordRanks[word];
  return inOrderTaken(tasks)
    .map((task) => ({
      task,
      word: wordOf(task),
      lapsing:
        task.lease !== undefined &&
        Date.parse(task.lease.expires_at) - now.getTime() <= lapsesSoonMs,
    }))
    .toSorted((a, b) => rank(a) - rank(b));
}

/** An Agent at work in a Project, with how many Tasks it holds over all its Sessions there. */
export interface AgentHere {
  readonly session: ActiveSession;
  readonly tasks: number;
}

/** Each Agent with an active Session once, in the order of `sessions`. */
export function agentsHere(sessions: ReadonlyArray<ActiveSession>): Array<AgentHere> {
  return [...Map.groupBy(sessions, ({ agent_id }) => agent_id).values()].flatMap((own) => {
    const [session] = own;
    return session === undefined
      ? []
      : [{ session, tasks: own.reduce((held, { leases }) => held + leases.length, 0) }];
  });
}

/** How far back the Board shows the Tasks done. */
export const doneSinceDays = 7;

/** The most pages of 100 Tasks the overview and the Board read of each state. */
export const boardPages = 10;

/** The columns of the Board of a Project (#420). */
export interface Board {
  /** The ready Tasks, in the order Agents take them. */
  readonly next: ReadonlyArray<Task>;
  /** The open Tasks that cannot be taken yet. */
  readonly waiting: ReadonlyArray<TaskRow>;
  /** The Tasks under a Lease or in review, what asks for someone first. */
  readonly atWork: ReadonlyArray<TaskRow>;
  readonly done: ReadonlyArray<Task>;
  /** Whether a Project has more Tasks than the Board reads. */
  readonly more: boolean;
}

/** How urgent a Task is, 0 for the most urgent. */
function rankOf(task: Task): number {
  return priorities.indexOf(task.priority ?? "normal");
}

/** The order Tasks are taken in: by priority, then the oldest first, as the API lists them. */
function inOrderTaken(tasks: ReadonlyArray<Task>): Array<Task> {
  return tasks.toSorted((a, b) => rankOf(a) - rankOf(b));
}

/** The Tasks not closed yet of the Project `projectId`, and those done in the last days, by column. */
export async function boardOf(
  api: Api,
  request: Request,
  projectId: string,
  now: Date,
): Promise<Board> {
  const since = new Date(now.getTime() - doneSinceDays * 24 * 60 * 60 * 1000).toISOString();
  const [ready, active, done] = await Promise.all([
    // Asked for apart: the API lists them in the order they are taken, however many are open.
    readTasks(api, request, projectId, { ready: "true" }, boardPages),
    activeTasksOf(api, request, projectId, boardPages),
    readTasks(api, request, projectId, { state: "done", changed_since: since }, boardPages),
  ]);
  const next = new Set(ready.tasks.map(({ id }) => id));
  const rows = taskRowsOf(
    active.tasks.filter(({ id }) => !next.has(id)),
    now,
  );
  return {
    next: inOrderTaken(ready.tasks),
    waiting: rows.filter(({ word }) => word === "Waiting"),
    atWork: rows.filter(({ word }) => word !== "Waiting" && word !== "Ready"),
    // An API that does not know `changed_since` yet lists every Task done.
    done: done.tasks
      .filter((task) => task.changed_at >= since)
      .toSorted((a, b) => b.changed_at.localeCompare(a.changed_at)),
    more: ready.more || active.more || done.more,
  };
}
