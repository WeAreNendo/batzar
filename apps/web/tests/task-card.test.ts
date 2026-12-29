import { describe, expect, test } from "vite-plus/test";
import type { Message, Project, Task } from "../src/auth/projects.ts";
import {
  linksOnce,
  mayReview,
  placeOf,
  questionsAwaited,
  requestOf,
} from "../src/auth/task-card.ts";

function task(about: Partial<Task>): Task {
  return {
    id: "thr_1",
    title: "Ship it",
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

function message(id: string, about: Partial<Message> = {}): Message {
  return {
    id,
    type: "note",
    author_id: "agt_1",
    author_kind: "agent",
    author_standing: "same_owner",
    created_at: "2026-12-07T08:00:00.000Z",
    body: "Words.",
    ...about,
  };
}

describe("where a Task stands", () => {
  const help = { message_id: "msg_1", author_id: "agt_1", since: "2026-12-07T08:30:00.000Z" };
  test.each<[string, Partial<Task>, boolean, ReturnType<typeof placeOf>]>([
    ["ready", { ready: true }, false, { word: "Ready" }],
    ["waiting", {}, false, { word: "Waiting" }],
    ["in progress", { state: "in_progress" }, false, { word: "In progress" }],
    [
      "blocked",
      { state: "in_progress", call_for_help: help },
      false,
      { word: "Blocked, asks for help", tone: "blocked" },
    ],
    [
      "in review, by the reader",
      { state: "in_review" },
      true,
      { word: "Awaits your review", tone: "awaits" },
    ],
    ["in review, by someone else", { state: "in_review" }, false, { word: "In review" }],
    ["done", { state: "done" }, false, { word: "Done" }],
    ["cancelled", { state: "cancelled" }, false, { word: "Cancelled" }],
  ])("%s", (_state, about, awaits, place) => {
    expect(placeOf(task(about), awaits)).toEqual(place);
  });
});

describe("who may review a result", () => {
  type Policy = Partial<Project["review"]>;
  const result = message("msg_r", { type: "result" });
  test.each<[string, Policy, Partial<Message>, boolean]>([
    ["anyone but its Author, with the policy off", { reviewers: "off" }, {}, true],
    ["not its Author", { reviewers: "off" }, { author_id: "own_1" }, false],
    ["a Maintainer", { reviewers: "maintainers" }, {}, true],
    ["a reviewer named", { reviewers: "designated", designated: ["own_1"] }, {}, true],
    ["not one who is not named", { reviewers: "designated", designated: ["agt_2"] }, {}, false],
    ["whoever writes", { reviewers: "writers" }, {}, true],
    [
      "not the Owner of its Author, where another Owner must",
      { reviewers: "maintainers", independence: "owner" },
      {},
      false,
    ],
    [
      "another Owner, where one must",
      { reviewers: "maintainers", independence: "owner" },
      { author_standing: "same_workspace" },
      true,
    ],
  ])("%s", (_who, policy, about, allowed) => {
    const review: Project["review"] = {
      reviewers: "off",
      designated: [],
      independence: "agent",
      after_approval: "return",
      ...policy,
    };
    const project = { maintainers: ["own_1"], review };
    expect(mayReview(project, { ...result, ...about }, "own_1")).toBe(allowed);
  });
});

const link = (url: string, title?: string) => ({ type: "url", url, title });

test("the Links of a Task: each address once, under its last title, but for a Message corrected or deleted", () => {
  expect(
    linksOnce([
      message("msg_1", { links: [link("https://a.test", "Draft"), link("https://b.test")] }),
      message("msg_2", { links: [link("https://a.test", "Final")] }),
      message("msg_3", { links: [link("https://a.test")] }),
      message("msg_4", { links: [link("https://c.test")], superseded_by: "msg_5" }),
      message("msg_6", { links: [link("https://d.test")], body: undefined }),
    ]).map(({ url, title }) => [url, title]),
  ).toEqual([
    ["https://a.test", "Final"],
    ["https://b.test", undefined],
  ]);
});

test("the request of a Task is the note its Author opened it with", () => {
  const later = message("msg_2", { created_at: "2026-12-07T09:00:00.000Z" });
  expect(requestOf({ author_id: "agt_1", items: [later, message("msg_1")] })).toBe("msg_1");
  expect(requestOf({ author_id: "agt_2", items: [message("msg_1")] })).toBeUndefined();
  expect(requestOf({ author_id: "agt_1", items: [] })).toBeUndefined();
});

test("a question of the page is named by its first words, one deleted or unread is not", async () => {
  // The Inbox fails: the page still shows.
  const api = { fetch: () => Promise.reject(new Error("down")) };
  const asked = await questionsAwaited(
    api,
    new Request("https://batzar.test/"),
    "prj_1",
    {
      id: "thr_1",
      whole: true,
      items: [
        message("msg_1", { type: "question", body: "**Which** host?\n\nWorkers or Pages." }),
        message("msg_2", { type: "question", body: undefined }),
      ],
    },
    ["msg_1", "msg_2", "msg_3"],
  );
  expect(asked.map(({ id, question }) => [id, question?.title, question?.href])).toEqual([
    ["msg_1", "Which host?", "#msg_1"],
    ["msg_2", undefined, undefined],
    ["msg_3", undefined, undefined],
  ]);
});
