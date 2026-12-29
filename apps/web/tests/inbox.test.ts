import { describe, expect, test } from "vite-plus/test";
import { askOf, glanceOf, rankItems, rowsOf, settlingOf, threadsOf } from "../src/auth/inbox.ts";
import type { InboxItem, ShownItem } from "../src/auth/inbox.ts";

// What Home and the Inbox say an item asks, and in which order: what the pages cannot show, since
// the stand-in for the API serves one Inbox.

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

describe("what an item of the Inbox asks, once its Message is read", () => {
  test.each([
    ["a call for help", item("addressed", { type: "blocker" }), "Unblock", "#write"],
    ["a Lease about to lapse", item("lease_expiring"), "Check the Lease", "#msg_"],
    ["a result to review", item("review_requested"), "Review the result", "#msg_"],
    ["a review blocked", item("review_unmet"), "Change the review policy", "/settings#review"],
    ["a question", item("addressed", { type: "question" }), "Answer the question", "#write"],
    [
      "a question to acknowledge, which a reply does",
      item("ack_required", { type: "question", ack: true }),
      "Answer the question",
      "#write",
    ],
    [
      "a note to acknowledge",
      item("ack_required", { type: "note", ack: true }),
      "Acknowledge",
      "#msg_",
    ],
    ["a note", item("addressed", { type: "note" }), "Read the Message", "#msg_"],
    [
      "a question meant for someone else, which no reply of the Owner answers",
      item("addressed", { type: "question", to: "agt_gone" }),
      "Read the Message",
      "#msg_",
    ],
    ["a kind it does not know", item("verdict_given"), "Open the Thread", "#msg_"],
  ])("%s", (_what, shown, action, end) => {
    const ask = askOf(shown, owner);
    expect(ask).toMatchObject({ action });
    expect(ask.href).toContain(end);
  });
});

/** The identifiers of `items`. */
function idsOf(items: ReadonlyArray<ShownItem>): Array<string> {
  return items.map((each) => each.item.id);
}

/** What settles the row that `shown` make, by the identifiers of their items. */
function settling(shown: Array<ShownItem>) {
  const [row] = rowsOf(shown);
  if (row === undefined) {
    throw new Error("No row.");
  }
  const { answer, toAcknowledge, toHandle } = settlingOf(row, owner);
  return {
    to: answer?.to.item.id,
    asked: answer?.asked,
    settles: idsOf(answer?.settles ?? []),
    toAcknowledge: idsOf(toAcknowledge),
    toHandle: idsOf(toHandle),
  };
}

describe("what settles a row (#416)", () => {
  test("answers the latest question, for the call for help too, and leaves the review", () => {
    const help = item("addressed", { type: "blocker", thread: "thr_s", at: "11:00" });
    const early = item("addressed", { type: "question", thread: "thr_s", at: "09:00" });
    const late = item("addressed", { type: "question", thread: "thr_s", at: "10:00" });
    const note = item("addressed", { type: "note", thread: "thr_s", at: "12:00" });
    const review = item("review_requested", { type: "result", thread: "thr_s", at: "08:00" });
    expect(settling([help, early, late, note, review])).toEqual({
      to: late.item.id,
      asked: true,
      settles: idsOf([help, early, late]),
      toAcknowledge: [],
      toHandle: idsOf([help, early, late, note, review]),
    });
    expect(settling([help, note]).to).toBe(help.item.id);
  });

  test("offers an answer with an acknowledgement, and none for a note or someone else's question", () => {
    const ack = item("ack_required", { type: "decision", ack: true, thread: "thr_s" });
    const note = item("addressed", { type: "note", thread: "thr_s" });
    expect(settling([ack, note])).toEqual({
      to: ack.item.id,
      asked: false,
      settles: [ack.item.id],
      toAcknowledge: [ack.item.id],
      toHandle: [note.item.id],
    });
    const theirs = item("addressed", { type: "question", to: "agt_gone", thread: "thr_s" });
    expect(settling([note, theirs])).toMatchObject({ to: undefined, settles: [] });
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

describe("how Home and the Inbox rank and word items before reading any Thread (#380, #412)", () => {
  test.each([
    ["a call for help", pointer("addressed", { type: "blocker" }), "Unblock", 0],
    [
      "a call for help meant for someone else",
      pointer("addressed", { type: "blocker", meantFor: "agt_gone" }),
      "Unblock",
      0,
    ],
    ["a Lease about to lapse", pointer("lease_expiring"), "Check Lease", 0],
    ["a result to review", pointer("review_requested", { type: "result" }), "Review", 1],
    ["a review blocked", pointer("review_unmet"), "Change policy", 1],
    ["a question", pointer("ack_required", { type: "question" }), "Answer", 1],
    [
      "a question meant for someone else",
      pointer("addressed", { type: "question", meantFor: "agt_gone" }),
      "Read",
      2,
    ],
    ["a note to acknowledge", pointer("ack_required", { type: "note" }), "Acknowledge", 2],
    [
      "a note someone else had to acknowledge",
      pointer("ack_required", { type: "note", meantFor: "agt_gone" }),
      "Read",
      2,
    ],
    ["a note", pointer("addressed", { type: "note" }), "Read", 2],
    ["an item from before the Inbox gave the type", pointer("addressed"), "Read", 2],
    ["a Task parked that is ready", pointer("task_ready"), "Task ready", 2],
    ["a Task that landed", pointer("task_landed"), "Landed", 2],
    ["a kind it does not know", pointer("verdict_given"), "Open", 2],
  ])("%s", (_what, item, word, urgency) => {
    expect(glanceOf(item, owner)).toEqual({ word, urgency });
  });

  test("makes one row of each Thread, at the rank of its most urgent item, then the oldest", () => {
    const threads = threadsOf(
      [
        pointer("addressed", { type: "note", thread: "thr_a", at: "08:00" }),
        pointer("addressed", { type: "question", thread: "thr_b", at: "10:00" }),
        pointer("review_requested", { thread: "thr_c", at: "09:00" }),
        pointer("task_landed", { thread: "thr_d", at: "07:00" }),
        pointer("addressed", { type: "blocker", thread: "thr_a", at: "11:00" }),
        pointer("lease_expiring", { thread: "thr_e", at: "10:30" }),
      ],
      owner,
    );
    expect(
      threads.map(({ first, items }) => [
        first.thread_id,
        glanceOf(first, owner).word,
        items.length,
      ]),
    ).toEqual([
      ["thr_e", "Check Lease", 1],
      // Its note is older, but its call for help is what it asks.
      ["thr_a", "Unblock", 2],
      ["thr_c", "Review", 1],
      ["thr_b", "Answer", 1],
      ["thr_d", "Landed", 1],
    ]);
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

    // The row of a write that was refused stays, however far it ranks.
    const kept = rankItems(items, owner, 3, "prj_1/thr_d");
    expect(kept.items.map((each) => each.thread_id)).toContain("thr_d");
    expect(kept.more).toBe(61);
  });
});
