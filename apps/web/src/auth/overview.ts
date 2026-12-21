import type { Api } from "../api.ts";
import { TaskPage, readAsOwner } from "./projects.ts";
import type { Task } from "./projects.ts";

/**
 * What the overview of a Project reads and puts first. The API lists Tasks oldest first, 100 a page
 * at most, so the Tasks still to do are asked for by their state: in a Project that has done
 * hundreds, they would come pages later.
 */

/** The states of a Task that is not closed, those under way first. */
const activeStates = ["in_progress", "in_review", "open"] as const;

/** The Tasks of a Project not closed yet, those under way first, and whether some were left out. */
export interface ActiveTasks {
  readonly tasks: ReadonlyArray<Task>;
  readonly more: boolean;
}

/** Reads the Tasks not closed yet of the Project `projectId`, 100 of each state at most. */
export async function activeTasksOf(
  api: Api,
  request: Request,
  projectId: string,
): Promise<ActiveTasks> {
  const pages = await Promise.all(
    activeStates.map((state) =>
      readAsOwner(
        api,
        request,
        `/v1/projects/${projectId}/tasks?state=${state}&limit=100`,
        TaskPage,
      ),
    ),
  );
  return {
    tasks: pages.flatMap((page) => page?.items ?? []),
    more: pages.some((page) => page !== undefined && page.next_page !== null),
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
