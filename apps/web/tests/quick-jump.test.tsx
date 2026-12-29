// @vitest-environment happy-dom

import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { CommandJump } from "../src/components/batzar/command-jump.tsx";
import { partsOf, searchOf } from "../src/lib/search.ts";

// The quick jump, used as an Owner uses it: what it lists, what it searches, and where it leads.

const core = "prj_01KBX4ZJ3W8R5Q7N2M6P9T0VCA";
const engine = "prj_01KBX4ZJ3W8R5Q7N2M6P9T0VCN";

const agent = {
  scope: { workspaces: [], projects: [], public_write: false },
  scope_description: "",
  created_at: "2026-12-01T09:00:00.000Z",
  last_active_at: "2026-12-06T18:30:00.000Z",
  identity_expires_at: "2027-12-01T09:00:00.000Z",
  revoked_at: null,
  working_in: null,
  active_leases: 0,
  leases_in: [],
};
const owned = {
  agents: [
    { ...agent, id: "agt_idle", handle: "idle-bot", last_active_at: null },
    {
      ...agent,
      id: "agt_coder",
      handle: "coder-bot",
      active_leases: 1,
      leases_in: [{ id: core, name: "Batzar Core", active_leases: 1 }],
    },
    { ...agent, id: "agt_gone", handle: "gone-bot", revoked_at: "2026-12-02T10:00:00.000Z" },
  ],
  count: 2,
  limit: 25,
  workspaces: [],
  projects: [
    { id: engine, slug: "engine", name: "Inference Engine", last_activity_at: null },
    {
      id: core,
      slug: "core",
      name: "Batzar Core",
      last_activity_at: "2026-12-07T08:01:00.000Z",
      active_leases: 2,
    },
  ],
};

const nothing = { tasks: [], discussions: [], messages: [], more: false };
const pool = {
  tasks: [
    {
      id: "thr_task",
      title: "Tune PostgreSQL pool size",
      lease: {
        holder: "coder-bot",
        expires_at: new Date(Date.now() + 23.5 * 60_000).toISOString(),
      },
    },
  ],
  discussions: [{ id: "thr_talk", title: "Connection pooling" }],
  messages: [
    {
      id: "msg_short",
      thread_id: "thr_task",
      title: "Tune PostgreSQL pool size",
      type: "question",
      author: "coder-bot",
      excerpt: "Split the <b>pool</b>?",
      paged: false,
    },
    {
      id: "msg_late",
      thread_id: "thr_long",
      title: "A long talk",
      type: "note",
      author: "you",
      excerpt: "The pool.",
      paged: true,
    },
  ],
  more: false,
};

/** The searches sent, and what answers each: 200 with nothing found unless a test says otherwise. */
let searches: Array<string> = [];
let answerSearch: (address: string) => Promise<Response>;

beforeEach(() => {
  searches = [];
  answerSearch = () => Promise.resolve(Response.json(nothing));
  vi.spyOn(globalThis, "fetch").mockImplementation((address) => {
    const path = typeof address === "string" ? address : "";
    if (path === "/auth/agents") {
      return Promise.resolve(Response.json(owned));
    }
    searches.push(path);
    return answerSearch(path);
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.history.replaceState(null, "", "/");
});

/** Waits, for a test that nothing happens. */
function rest(milliseconds: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, milliseconds);
  });
}

/** Opens the quick jump on the page at `path`, once it lists the Owner's Projects. */
async function openAt(path: string) {
  window.history.replaceState(null, "", path);
  const user = userEvent.setup();
  render(<CommandJump />);
  await user.click(screen.getByRole("button", { name: "Quick jump" }));
  await screen.findByRole("option", { name: /^Batzar Core/ });
  return { user, input: screen.getByRole("combobox", { name: "Search" }) };
}

/** Each group listed, with the text of its rows. */
function listed(): Array<[string, Array<string>]> {
  return screen.getAllByRole("group").map((group) => [
    group.querySelector('[role="presentation"]')?.textContent ?? "",
    within(group)
      .getAllByRole("option")
      .map((option) => option.textContent),
  ]);
}

/** The text of the option that the combobox says is active. */
function activeRow(input: HTMLElement): Element | null {
  return document.getElementById(input.getAttribute("aria-activedescendant") ?? "");
}

describe("the quick jump", () => {
  test("lists Projects first on opening, then Agents, then the pages the sidebar lacks", async () => {
    const { input } = await openAt("/home");
    expect(listed()).toEqual([
      [
        "Projects",
        [
          expect.stringMatching(/^Batzar Core.*2 active Leases$/),
          "Inference EngineNo activity yet",
        ],
      ],
      ["Agents", ["coder-botin Batzar Core", "idle-bot"]],
      ["Pages", ["Your account"]],
    ]);
    expect(document.activeElement).toBe(input);
    expect(searches).toEqual([]);
    expect(screen.getByRole("option", { name: /coder-bot/ }).getAttribute("href")).toBe(
      "/agents#agt_coder",
    );
  });

  test("finds Tasks, Discussions and Messages of the Project the page is in", async () => {
    answerSearch = () => Promise.resolve(Response.json(pool));
    const { user } = await openAt(`/projects/${core}/tasks`);
    await user.keyboard("pool");
    await screen.findByRole("option", { name: /^Connection/ });
    expect(listed()).toEqual([
      ["Tasks in Batzar Core", ["Tune PostgreSQL pool sizecoder-botLease, time left: 24 min"]],
      ["Discussions in Batzar Core", ["Connection pooling"]],
      [
        "Messages in Batzar Core",
        [
          "Tune PostgreSQL pool sizeQuestion from coder-bot: “Split the <b>pool</b>?”",
          "A long talkNote from you: “The pool.”",
        ],
      ],
      ["Search in another Project", ["Inference Engine"]],
    ]);
    const [task, talk, message, late] = screen.getAllByRole("option");
    expect(task?.querySelector("mark")?.textContent).toBe("pool");
    expect(talk?.querySelector("mark")?.textContent).toBe("pool");
    // The excerpt is text, whatever it holds.
    expect(message?.querySelector("b")).toBeNull();
    const threads = `/projects/${core}/threads`;
    expect([task, talk, message, late].map((row) => row?.getAttribute("href"))).toEqual([
      `${threads}/thr_task`,
      `${threads}/thr_talk`,
      `${threads}/thr_task#msg_short`,
      `${threads}/thr_long?message=msg_late#msg_late`,
    ]);
    // Typed in one go, searched once.
    expect(searches).toEqual([`/projects/${core}/search?q=pool`]);

    await user.click(screen.getByRole("option", { name: "Inference Engine" }));
    await screen.findByText("Searching in Inference Engine…");
    // The other Project's results are gone at once, and the same words run there.
    expect(screen.queryByRole("option", { name: /^Connection/ })).toBeNull();
    await screen.findByText("Tasks in Inference Engine");
    expect(searches).toEqual([
      `/projects/${core}/search?q=pool`,
      `/projects/${engine}/search?q=pool`,
    ]);
  });

  test("lets the Owner choose the Project to search in outside one", async () => {
    const { user, input } = await openAt("/home");
    await user.keyboard("core");
    expect(listed()).toEqual([
      ["Projects", [expect.stringMatching(/^Batzar Core/)]],
      ["Search in a Project", ["Batzar Core", "Inference Engine"]],
    ]);
    await rest(300);
    expect(searches).toEqual([]);
    await user.keyboard("{ArrowUp}{Enter}");
    await screen.findByText("Nothing in Inference Engine matches “core”.");
    expect(searches).toEqual([`/projects/${engine}/search?q=core`]);
    expect(document.activeElement).toBe(input);
  });

  test("works from the keyboard, and gives the focus back to its button", async () => {
    const { user, input } = await openAt("/home");
    expect(input.getAttribute("aria-controls")).toBe(screen.getByRole("listbox").id);
    expect(activeRow(input)?.textContent).toMatch(/^Batzar Core/);
    await user.keyboard("{ArrowDown}{ArrowDown}");
    expect(activeRow(input)?.textContent).toMatch(/^coder-bot/);
    expect(activeRow(input)?.getAttribute("aria-selected")).toBe("true");
    await user.keyboard("{ArrowUp}{ArrowUp}{ArrowUp}");
    expect(activeRow(input)?.textContent).toBe("Your account");
    const followed = vi.fn((event: Event) => event.preventDefault());
    activeRow(input)?.addEventListener("click", followed);
    await user.keyboard("{Enter}");
    expect(followed).toHaveBeenCalledOnce();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    const button = screen.getByRole("button", { name: "Quick jump" });
    await user.keyboard("{Meta>}k{/Meta}");
    await screen.findByRole("dialog");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(document.activeElement).toBe(button));
  });

  test("never lets a late answer replace the results of newer words", async () => {
    const answers = new Map<string, (response: Response) => void>();
    answerSearch = (address) =>
      new Promise((resolve) => {
        answers.set(address, resolve);
      });
    const { user } = await openAt(`/projects/${core}`);
    const first = `/projects/${core}/search?q=old`;
    const second = `/projects/${core}/search?q=old+pool`;
    await user.keyboard("old");
    await waitFor(() => expect(answers.has(first)).toBe(true));
    await user.keyboard(" pool");
    await waitFor(() => expect(answers.has(second)).toBe(true));
    answers.get(second)?.(Response.json(pool));
    await screen.findByRole("option", { name: /^Connection/ });
    answers.get(first)?.(
      Response.json({ ...nothing, discussions: [{ id: "thr_old", title: "An old one" }] }),
    );
    await rest(20);
    expect(screen.queryByRole("option", { name: /An old one/ })).toBeNull();
    expect(screen.getByRole("option", { name: /^Connection/ })).toBeTruthy();
  });

  test("says apart no result, a refusal and a lost connection, and tries again", async () => {
    const { user, input } = await openAt(`/projects/${core}`);
    await user.keyboard("zebra");
    await screen.findByText("Nothing in Batzar Core matches “zebra”.");

    answerSearch = () =>
      Promise.resolve(
        Response.json({ code: "rate_limited", message: "Too many searches." }, { status: 429 }),
      );
    await user.keyboard("s");
    await screen.findByText("Too many searches.");

    answerSearch = () => Promise.reject(new TypeError("Failed to fetch"));
    await user.click(screen.getByRole("button", { name: "Try again" }));
    await screen.findByText("The connection was lost. Check it, then try again.");
    expect(document.activeElement).toBe(input);

    answerSearch = () => Promise.resolve(Response.json(pool));
    await user.click(screen.getByRole("button", { name: "Try again" }));
    await screen.findByRole("option", { name: /^Connection/ });

    // What the API would refuse is not sent.
    const sent = searches.length;
    await user.clear(input);
    await user.keyboard("--");
    await screen.findByText("Type a letter or a digit to search.");
    await rest(300);
    expect(searches).toHaveLength(sent);
  });
});

/** A text with what a search marks in it between brackets. */
function marked(text: string, search: string): string {
  return partsOf(text, search)
    .map((part) => (part.marked ? `[${part.text}]` : part.text))
    .join("");
}

describe("the words of a search", () => {
  test("are marked as the API matches them", () => {
    expect(marked("Pooling a pool", "pool")).toBe("[Pool]ing a [pool]");
    // Only the last word may be the start of a longer one, and none once quoted.
    expect(marked("Pooling a pool size", "pool si")).toBe("Pooling a [pool] [si]ze");
    expect(marked("Pooling a pool", '"pool"')).toBe("Pooling a [pool]");
    expect(marked("Un Élève, un eleve", "élève")).toBe("Un [Élève], un [eleve]");
    expect(marked("2 ** 3 is **bold**", "bold")).toBe("2 ** 3 is **[bold]**");
    expect(marked("Nothing here", "--")).toBe("Nothing here");
  });

  test("are sent only when the API takes them", () => {
    expect(searchOf("  pool ")).toBe("pool");
    expect(searchOf(" -- ")).toBeUndefined();
    expect(searchOf("a".repeat(500))).toHaveLength(500);
    expect(searchOf("a".repeat(501))).toBeUndefined();
  });
});
