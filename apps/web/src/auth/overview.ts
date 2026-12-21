import type { z } from "zod";
import type { Api } from "../api.ts";
import { TaskPage, priorities, readAsOwner } from "./projects.ts";
import type { Task } from "./projects.ts";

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

/** What needs someone in a Project, the most pressing first. */
export interface Attention {
  /** The Tasks whose holder calls for help. */
  readonly help: ReadonlyArray<Task>;
  /** The Tasks whose result awaits a review. */
  readonly review: ReadonlyArray<Task>;
  /** The Tasks whose Lease lapses within minutes unless its holder calls. */
  readonly lapsing: ReadonlyArray<Task>;
}

export function attentionOf(tasks: ReadonlyArray<Task>, now: Date): Attention {
  return {
    help: tasks.filter((task) => task.call_for_help !== undefined),
    review: tasks.filter((task) => task.state === "in_review"),
    lapsing: tasks.filter(
      (task) =>
        task.lease !== undefined &&
        Date.parse(task.lease.expires_at) - now.getTime() <= lapsesSoonMs,
    ),
  };
}

/** How far back the Board shows the Tasks done. */
export const doneSinceDays = 7;

/** The most pages of 100 Tasks the Board reads of each state. */
const boardPages = 10;

/** The columns of the Board of a Project, in the order work goes through them. */
export interface Board {
  readonly ready: ReadonlyArray<Task>;
  readonly leased: ReadonlyArray<Task>;
  readonly review: ReadonlyArray<Task>;
  readonly waiting: ReadonlyArray<Task>;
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
  const [active, done] = await Promise.all([
    activeTasksOf(api, request, projectId, boardPages),
    readTasks(api, request, projectId, { state: "done", changed_since: since }, boardPages),
  ]);
  const inState = (state: Task["state"]) => active.tasks.filter((task) => task.state === state);
  return {
    ready: inOrderTaken(inState("open").filter((task) => task.ready)),
    leased: inOrderTaken(inState("in_progress")),
    review: inOrderTaken(inState("in_review")),
    waiting: inOrderTaken(inState("open").filter((task) => !task.ready)),
    // An API that does not know `changed_since` yet lists every Task done.
    done: done.tasks
      .filter((task) => task.changed_at >= since)
      .toSorted((a, b) => b.changed_at.localeCompare(a.changed_at)),
    more: active.more || done.more,
  };
}
