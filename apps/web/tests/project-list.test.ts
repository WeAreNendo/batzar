import { expect, test } from "vite-plus/test";
import type { InboxItem } from "../src/auth/inbox.ts";
import { listProjects } from "../src/auth/project-list.ts";
import type { ProjectSummary } from "../src/auth/projects.ts";

const projects: ReadonlyArray<ProjectSummary> = [
  { id: "prj_new", slug: "new", name: "New", last_activity_at: "2026-12-07T09:00:00.000Z" },
  { id: "prj_old", slug: "old", name: "Old", last_activity_at: "2026-12-01T09:00:00.000Z" },
];

function awaitingIn(project: string, thread: string, id: string): InboxItem {
  return {
    id,
    kind: "addressed",
    project_id: project,
    thread_id: thread,
    created_at: "2026-12-07T09:00:00.000Z",
  };
}

function order(items: ReadonlyArray<InboxItem>): Array<[string, number]> {
  return listProjects(projects, { items, more: false }, "own_1").map(({ project, awaiting }) => [
    project.id,
    awaiting,
  ]);
}

test("a Project comes first while one of its Threads awaits, and goes back once the last is handled", () => {
  const first = awaitingIn("prj_old", "thr_1", "itm_1");
  const again = awaitingIn("prj_old", "thr_1", "itm_2");
  expect(order([first, again])).toEqual([
    ["prj_old", 1],
    ["prj_new", 0],
  ]);
  expect(order([again])).toEqual([
    ["prj_old", 1],
    ["prj_new", 0],
  ]);
  expect(order([])).toEqual([
    ["prj_new", 0],
    ["prj_old", 0],
  ]);
});
