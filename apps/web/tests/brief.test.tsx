// @vitest-environment happy-dom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { proposalRows } from "../src/auth/brief.ts";
import type { BriefEntry, Proposal } from "../src/auth/projects.ts";
import { EntryMenu, ReplaceDialog } from "../src/components/batzar/brief-entry.tsx";

const author = {
  author_id: "own_ada",
  author_kind: "owner",
  author_standing: "same_owner",
} as const;

function proposal(id: string, body: string, type = "finding"): Proposal {
  return { id, thread_id: "thr_1", type, ...author, created_at: "2026-12-07T08:00:00.000Z", body };
}

function entry(id: string, body: string, more: Partial<BriefEntry> = {}): BriefEntry {
  return {
    id,
    message_id: `msg_${id}`,
    thread_id: "thr_1",
    type: "decision",
    ...author,
    body,
    pinned_by: "own_ada",
    pinned_at: "2026-12-07T08:00:00.000Z",
    ...more,
  };
}

describe("the proposals to decide on", () => {
  test("puts corrections first, as what they change without Markdown marks", () => {
    const pinned = entry("brf_1", "Cache it for **30 s**.", { superseded_by: "msg_b" });
    const rows = proposalRows(
      [pinned],
      [
        proposal("msg_a", "# Sizing\n\nIt *holds*."),
        proposal("msg_b", "Cache it for `60 s`.", "decision"),
        proposal("msg_c", "We ship.", "decision"),
      ],
    );
    expect(rows.map(({ kind, title }) => [kind, title])).toEqual([
      ["Correction", "Cache it for 60 s."],
      ["Finding", "Sizing"],
      ["Decision", "We ship."],
    ]);
    expect(rows[0]).toMatchObject({
      body: undefined,
      correction: {
        entry: pinned,
        before: "Cache it for 30 s.",
        after: "Cache it for 60 s.",
        cut: false,
      },
    });
    expect(rows[1]?.body?.trim()).toBe("It *holds*.");
  });

  test("compares a correction with an entry the Brief cuts up to the cut", () => {
    const [row] = proposalRows(
      [entry("brf_1", "a".repeat(1000), { superseded_by: "msg_a", truncated: true })],
      [proposal("msg_a", "a".repeat(1500))],
    );
    expect(row?.correction).toMatchObject({
      before: "a".repeat(1000),
      after: "a".repeat(1000),
      cut: true,
    });
  });

  test("shows a correction whole when its entry has no body left to compare", () => {
    const [row] = proposalRows(
      [entry("brf_1", "", { superseded_by: "msg_a", body: undefined })],
      [proposal("msg_a", "Still true.")],
    );
    expect(row).toMatchObject({ kind: "Correction", body: "Still true.", correction: undefined });
  });
});

function show(correctedBy?: string) {
  render(
    <>
      <EntryMenu
        entry={{ id: "brf_1", title: "Cache it", correctedBy }}
        thread="/projects/prj_1/threads/thr_1#msg_1"
        replaces
        unpins="unpin-brf_1"
      />
      <ReplaceDialog
        page="/projects/prj_1/brief"
        proposals={[
          { id: "msg_a", kind: "Finding", title: "Sizing" },
          { id: "msg_b", kind: "Correction", title: "Cache it less" },
        ]}
      />
    </>,
  );
}

describe("the menu of a pinned entry", () => {
  const assign = vi.fn<(address: string | URL) => void>();
  const reload = vi.fn<() => void>();
  const sent = vi.fn<(path: string, fields: Record<string, FormDataEntryValue>) => void>();
  let answer: Response;

  beforeEach(() => {
    vi.stubGlobal("fetch", (path: string, init: { body: FormData }) => {
      sent(path, Object.fromEntries(init.body.entries()));
      return Promise.resolve(answer.clone());
    });
    vi.spyOn(window.location, "assign").mockImplementation(assign);
    vi.spyOn(window.location, "reload").mockImplementation(reload);
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    for (const mock of [assign, reload, sent]) {
      mock.mockClear();
    }
  });

  test("replaces the entry with a proposal chosen by its title, its correction first", async () => {
    const user = userEvent.setup();
    show("msg_b");
    const more = screen.getByRole("button", { name: "More actions for “Cache it”" });
    more.focus();
    await user.keyboard("{Enter}");
    await user.click(await screen.findByRole("menuitem", { name: "Replace…" }));
    const dialog = await screen.findByRole("dialog", { name: "Replace the entry" });
    const choices = within(dialog).getAllByRole<HTMLInputElement>("radio");
    expect(choices.map(({ value, checked }) => [value, checked])).toEqual([
      ["msg_b", true],
      ["msg_a", false],
    ]);
    expect(within(dialog).getByRole("radio", { name: /Sizing/ })).toBe(choices[1]);

    answer = Response.json({ message: "The Brief is full.", hint: "Unpin one." }, { status: 409 });
    await user.click(within(dialog).getByRole("button", { name: "Replace" }));
    await within(dialog).findByText("The Brief is full. Unpin one.");
    expect(assign).not.toHaveBeenCalled();

    answer = Response.json({ address: "/projects/prj_1/brief#brf_2" }, { status: 201 });
    await user.click(within(dialog).getByRole("button", { name: "Replace" }));
    await vi.waitFor(() => expect(assign).toHaveBeenCalledOnce());
    expect(String(assign.mock.calls[0]?.[0])).toContain("/projects/prj_1/brief#brf_2");
    const [first, second] = sent.mock.calls;
    expect(first?.[0]).toBe("/projects/prj_1/brief");
    expect(first?.[1]).toMatchObject({
      intent: "replace",
      entry_id: "brf_1",
      message_id: "msg_b",
    });
    // Sent again, it carries the same key.
    expect(second?.[1]["idempotency_key"]).toBe(first?.[1]["idempotency_key"]);
  });

  test("offers a correction that the page does not list", async () => {
    const user = userEvent.setup();
    show("msg_z");
    await user.click(screen.getByRole("button", { name: /More actions/ }));
    await user.click(await screen.findByRole("menuitem", { name: "Replace…" }));
    const choices = await screen.findAllByRole<HTMLInputElement>("radio");
    expect(choices.map(({ value }) => value)).toEqual(["msg_z", "msg_a", "msg_b"]);
  });

  test("holds only the way to the Thread for a reader who does not maintain the Project", async () => {
    render(
      <EntryMenu
        entry={{ id: "brf_1", title: "Cache it" }}
        thread="/projects/prj_1/threads/thr_1#msg_1"
        replaces={false}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: /More actions/ }));
    const items = await screen.findAllByRole("menuitem");
    expect(items.map((item) => item.textContent)).toEqual(["Open the Thread"]);
    expect(items[0]?.getAttribute("href")).toBe("/projects/prj_1/threads/thr_1#msg_1");
  });
});
