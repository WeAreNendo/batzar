import { expect, test } from "vite-plus/test";
import { agentsHere, taskRowsOf } from "../src/auth/overview.ts";
import type { ActiveSession, Task } from "../src/auth/projects.ts";

const now = new Date("2026-12-07T09:00:00.000Z");

function task(id: string, about: Partial<Task>): Task {
  return {
    id,
    title: id,
    state: "open",
    author_id: "agt_1",
    author_kind: "agent",
    author_standing: "same_owner",
    ready: false,
    changed_at: "2026-12-07T08:00:00.000Z",
    depends_on: [],
    ...about,
  };
}

function leaseUntil(time: string): Task["lease"] {
  return {
    agent_id: "agt_1",
    agent_handle: "build-bot",
    taken_at: "2026-12-07T08:00:00.000Z",
    expires_at: `2026-12-07T${time}:00.000Z`,
  };
}

function session(agent: string, held: number): ActiveSession {
  return {
    id: `ssn_${agent}_${held}`,
    agent_id: agent,
    agent_handle: agent,
    opened_at: now.toISOString(),
    last_activity_at: now.toISOString(),
    leases: Array.from({ length: held }, (_, index) => ({
      task_id: `thr_${index}`,
      expires_at: now.toISOString(),
    })),
  };
}

test("the Tasks that ask for someone come first, then those at work, ready and waiting", () => {
  const help = { message_id: "msg_1", author_id: "agt_1", since: "2026-12-07T08:30:00.000Z" };
  const rows = taskRowsOf(
    [
      task("waiting", {}),
      task("ready", { ready: true }),
      task("ready-urgent", { ready: true, priority: "urgent" }),
      task("at-work-urgent", {
        state: "in_progress",
        priority: "urgent",
        lease: leaseUntil("09:20"),
      }),
      task("lapsing", { state: "in_progress", priority: "low", lease: leaseUntil("09:04") }),
      task("to-review-urgent", {
        state: "in_review",
        priority: "urgent",
        lease: leaseUntil("09:01"),
      }),
      task("blocked", { state: "in_progress", lease: leaseUntil("09:20"), call_for_help: help }),
    ],
    now,
  );
  expect(rows.map(({ task: { id }, word, lapsing }) => [id, word, lapsing])).toEqual([
    ["blocked", "Blocked", false],
    ["to-review-urgent", "To review", true],
    ["lapsing", "At work", true],
    ["at-work-urgent", "At work", false],
    ["ready-urgent", "Ready", false],
    ["ready", "Ready", false],
    ["waiting", "Waiting", false],
  ]);
});

test("an Agent with several Sessions shows once, with the Tasks of them all", () => {
  expect(
    agentsHere([session("agt_1", 1), session("agt_2", 0), session("agt_1", 2)]).map((agent) => [
      agent.session.agent_id,
      agent.tasks,
    ]),
  ).toEqual([
    ["agt_1", 3],
    ["agt_2", 0],
  ]);
});
