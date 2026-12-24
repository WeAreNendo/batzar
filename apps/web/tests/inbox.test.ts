import { describe, expect, test } from "vite-plus/test";
import { askOf, byUrgency, rankItems, rowsOf, urgencyOf } from "../src/auth/inbox.ts";
import type { InboxItem, ShownItem } from "../src/auth/inbox.ts";

// What Home says an item asks, and in which order: what the pages cannot show, since the stand-in
// for the API serves one Inbox.

const owner = "own_1";

let made = 0;
/** An item of `kind`, about a Message of `type` addressed to the Owner when one is given. */
function item(
  kind: string,
  about: { type?: string; to?: string; ack?: boolean; thread?: string; at?: string } = {},
): ShownItem {
  made += 1;
  const { type, to = owner, ack = false, thread = `thr_${made}`, at = "09:00" } = about;
  const created_at = `2026-12-07T${at}:00.000Z`;
  return {
    item: {
      id: `itm_${made}`,
      kind,
      project_id: "prj_1",
      thread_id: thread,
      message_id: `msg_${made}`,
      created_at,
    },
    project: undefined,
    title: undefined,
    after: undefined,
    message:
      type === undefined
        ? undefined
        : {
            id: `msg_${made}`,
            type,
            author_id: "agt_1",
            author_kind: "agent",
            author_standing: "same_owner",
            created_at,
            body: "A body.",
            to: [to],
            ack_required: ack,
          },
  };
}

describe("what an item of the Inbox asks on Home", () => {
  test.each([
    ["a call for help", item("addressed", { type: "blocker" }), "Unblock", 0, "#write"],
    ["a Lease about to lapse", item("lease_expiring"), "Check the Lease", 0, "#msg_"],
    ["a result to review", item("review_requested"), "Review the result", 1, "#msg_"],
    ["a review blocked", item("review_unmet"), "Change the review policy", 1, "/settings#review"],
    ["a question", item("addressed", { type: "question" }), "Answer the question", 1, "#write"],
    [
      "a question to acknowledge, which a reply does",
      item("ack_required", { type: "question", ack: true }),
      "Answer the question",
      1,
      "#write",
    ],
    [
      "a note to acknowledge",
      item("ack_required", { type: "note", ack: true }),
      "Acknowledge",
      2,
      "#msg_",
    ],
    ["a note", item("addressed", { type: "note" }), "Read the Message", 2, "#msg_"],
    [
      "a question meant for someone else, which no reply of the Owner answers",
      item("addressed", { type: "question", to: "agt_gone" }),
      "Read the Message",
      2,
      "#msg_",
    ],
    ["a kind it does not know", item("verdict_given"), "Open the Thread", 2, "#msg_"],
  ])("%s", (_what, shown, action, urgency, end) => {
    const ask = askOf(shown, owner);
    expect(ask).toMatchObject({ action, urgency });
    expect(ask.href).toContain(end);
  });

  test("puts first what is urgent, then the oldest, in one row for each Thread", () => {
    const shown = [
      item("addressed", { type: "note", thread: "thr_a", at: "08:00" }),
      item("addressed", { type: "question", thread: "thr_b", at: "10:00" }),
      item("review_requested", { thread: "thr_c", at: "09:00" }),
      item("task_landed", { thread: "thr_d", at: "07:00" }),
      item("addressed", { type: "blocker", thread: "thr_a", at: "11:00" }),
      item("lease_expiring", { thread: "thr_e", at: "10:30" }),
    ];
    const rows = rowsOf(byUrgency(shown, owner));
    expect(
      rows.map(({ first, items }) => [
        first.item.thread_id,
        askOf(first, owner).action,
        items.length,
      ]),
    ).toEqual([
      ["thr_e", "Check the Lease", 1],
      // Its note is older, but its call for help is what it asks.
      ["thr_a", "Unblock", 2],
      ["thr_c", "Review the result", 1],
      ["thr_b", "Answer the question", 1],
      ["thr_d", "See what landed", 1],
    ]);
  });
});

/** An item as the Inbox gives it, with the type of its Message when it is about one. */
function pointer(
  kind: string,
  about: { type?: string; meantFor?: string; thread?: string; at?: string } = {},
): InboxItem {
  made += 1;
  const { type, meantFor, thread = `thr_${made}`, at = "09:00" } = about;
  const shown: InboxItem = {
    id: `itm_${made}`,
    kind,
    project_id: "prj_1",
    thread_id: thread,
    message_id: `msg_${made}`,
    created_at: `2026-12-07T${at}:00.000Z`,
  };
  if (type !== undefined) {
    shown.message_type = type;
  }
  if (meantFor !== undefined) {
    shown.meant_for_id = meantFor;
  }
  return shown;
}

describe("how Home ranks the Inbox before reading any Thread (#380)", () => {
  test.each([
    ["a call for help", pointer("addressed", { type: "blocker" }), 0],
    ["a Lease about to lapse", pointer("lease_expiring"), 0],
    ["a result to review", pointer("review_requested", { type: "result" }), 1],
    ["a review blocked", pointer("review_unmet"), 1],
    ["a question", pointer("ack_required", { type: "question" }), 1],
    [
      "a question meant for someone else",
      pointer("addressed", { type: "question", meantFor: "agt_gone" }),
      2,
    ],
    ["a note", pointer("addressed", { type: "note" }), 2],
    ["an item from before the Inbox gave the type", pointer("addressed"), 2],
  ])("%s, as its Message would rank it", (_what, item, urgency) => {
    expect(urgencyOf(item, owner)).toBe(urgency);
  });

  test("ranks every item, keeps those of the first Threads, and counts the Threads left out", () => {
    const items = [
      pointer("addressed", { type: "note", thread: "thr_a", at: "08:00" }),
      pointer("task_landed", { thread: "thr_d", at: "07:00" }),
      pointer("addressed", { type: "question", thread: "thr_b", at: "10:00" }),
      pointer("addressed", { type: "blocker", thread: "thr_a", at: "11:00" }),
      pointer("review_requested", { thread: "thr_c", at: "09:00" }),
      // A new call for help, past what a page of 50 would have held.
      ...Array.from({ length: 60 }, (_, index) =>
        pointer("addressed", { type: "note", thread: `thr_n${index}`, at: "06:00" }),
      ),
      pointer("addressed", { type: "blocker", thread: "thr_late", at: "12:00" }),
    ];
    const ranked = rankItems(items, owner, 3);
    expect(ranked.items.map((item) => [item.thread_id, item.created_at.slice(11, 16)])).toEqual([
      ["thr_a", "11:00"],
      ["thr_late", "12:00"],
      ["thr_c", "09:00"],
      ["thr_a", "08:00"],
    ]);
    expect(ranked.more).toBe(62);
  });
});
