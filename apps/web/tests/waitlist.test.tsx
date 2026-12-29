// @vitest-environment happy-dom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, test, vi } from "vite-plus/test";
import type { WaitlistEntry, WaitlistPage, WaitlistTab } from "../src/auth/waitlist.ts";
import { WaitlistAdmissions } from "../src/components/WaitlistAdmissions.tsx";

// The Operators' Waitlist, used as an Operator would, over a stand-in for the API that keeps its
// entries: what the page shows after a change is what the API then lists.

const entry = (name: string, more: Partial<WaitlistEntry> = {}): WaitlistEntry => ({
  id: `wle_${name}`,
  email: `${name}@example.test`,
  note: `The note of ${name}`,
  joined_by: "form",
  joined_at: "2026-12-11T09:30:00.000Z",
  admitted: false,
  admitted_at: null,
  email_sent: false,
  email_sent_at: null,
  verified: true,
  ...more,
});

const admittedAt = "2026-12-12T10:00:00.000Z";

const waitlistApi = "/auth/operator/waitlist";

/** An API with `entries` and `emailsLeft` emails in the share; `calls` are its changes. */
function anApi(entries: ReadonlyArray<WaitlistEntry>, emailsLeft = 5) {
  const api = {
    calls: new Array<string>(),
    entries: [...entries],
    emailsLeft,
    readsFail: false,
    /** The entries whose changes fail. */
    refuses: new Set<string>(),
    /** Holds back every change until it settles. */
    hold: Promise.resolve(),
    page(tab: WaitlistTab): WaitlistPage {
      return {
        entries: api.entries.filter((one) => one.admitted === (tab === "admitted")),
        next_cursor: null,
        waiting_count: api.entries.filter((one) => !one.admitted).length,
        invitation_emails_left: api.emailsLeft,
      };
    },
  };
  vi.stubGlobal("fetch", async (path: string, init: RequestInit = {}) => {
    const method = init.method ?? "GET";
    if (method === "GET") {
      const state = new URL(path, "https://batzar.test").searchParams.get("state");
      return api.readsFail
        ? new Response(null, { status: 500 })
        : Response.json(api.page(state === "admitted" ? "admitted" : "waiting"));
    }
    api.calls.push(`${method} ${path}`);
    await api.hold;
    const id = path.split("/")[4] ?? "";
    if (api.refuses.has(id)) {
      return Response.json({ message: "Try again later." }, { status: 503 });
    }
    const found = api.entries.find((one) => one.id === id);
    if (found === undefined) {
      return Response.json({ message: "No Waitlist entry has this identifier." }, { status: 404 });
    }
    if (method === "DELETE") {
      api.entries = api.entries.filter((one) => one !== found);
      return new Response(null, { status: 204 });
    }
    const sent = api.emailsLeft > 0;
    api.emailsLeft = Math.max(0, api.emailsLeft - 1);
    const after = {
      ...found,
      admitted: true,
      admitted_at: admittedAt,
      email_sent: sent,
      email_sent_at: sent ? admittedAt : null,
    };
    api.entries = api.entries.map((one) => (one === found ? after : one));
    return Response.json(after);
  });
  return api;
}

const three = () => [entry("ada"), entry("bob"), entry("carl")];

const box = (name: string) => screen.getByRole("checkbox", { name: new RegExp(`^${name}@`) });
const noBox = (name: string) =>
  expect(screen.queryByRole("checkbox", { name: new RegExp(`^${name}@`) })).toBeNull();

/** Checks the addresses of `names`, then opens the dialog that confirms `button`. */
async function choose(names: ReadonlyArray<string>, button: string): Promise<HTMLElement> {
  for (const name of names) {
    await userEvent.click(box(name));
  }
  await userEvent.click(screen.getByRole("button", { name: button }));
  return screen.findByRole("dialog", { name: /\?$/ });
}

/** Confirms the dialog, and waits until it closes. */
async function confirm(dialog: HTMLElement, name: "Admit" | "Remove"): Promise<void> {
  await userEvent.click(within(dialog).getByRole("button", { name }));
  await waitFor(() => expect(screen.queryByRole("dialog", { name: /\?$/ })).toBeNull());
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("the Operators' Waitlist", () => {
  test("admits several addresses with one confirmation, which names them", async () => {
    const api = anApi(three());
    render(<WaitlistAdmissions initial={api.page("waiting")} />);
    expect(screen.getByText("3 addresses wait for an account. 5 emails left today.")).toBeTruthy();
    expect(screen.getByText("Choose the addresses to admit.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Admit/ })).toBeNull();

    const dialog = await choose(["ada", "carl"], "Admit 2 addresses");
    expect(dialog.textContent).toContain(
      "An email asks each address to create its account. It goes out now and cannot be taken back.",
    );
    expect(
      within(dialog)
        .getAllByRole("listitem")
        .map((one) => one.textContent),
    ).toEqual(["ada@example.test", "carl@example.test"]);
    expect(api.calls).toEqual([]);

    await confirm(dialog, "Admit");
    expect(api.calls).toEqual([
      `POST ${waitlistApi}/wle_ada/admit`,
      `POST ${waitlistApi}/wle_carl/admit`,
    ]);
    expect(await screen.findByText("2 addresses admitted.")).toBeTruthy();
    expect(screen.getByText("1 address waits for an account. 3 emails left today.")).toBeTruthy();
    noBox("ada");
    noBox("carl");
    await waitFor(() => expect(document.activeElement).toBe(box("bob")));
  });

  test("admits a single address, by the keyboard alone, and reads the count as it changes", async () => {
    const api = anApi(three());
    render(<WaitlistAdmissions initial={api.page("waiting")} />);
    const count = screen
      .getAllByRole("status")
      .find((one) => one.textContent === "" && one.classList.contains("sr-only"));
    box("ada").focus();
    await userEvent.keyboard(" ");
    expect(count?.textContent).toBe("1 address chosen");
    await userEvent.tab();
    await userEvent.keyboard(" ");
    expect(count?.textContent).toBe("2 addresses chosen");
    await userEvent.keyboard(" ");
    await userEvent.tab();
    await userEvent.tab();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Admit 1 address" }));
    await userEvent.keyboard("{Enter}");
    const dialog = await screen.findByRole("dialog", { name: "Admit ada@example.test?" });
    expect(dialog.textContent).toContain("An email asks this address to create its account.");
    within(dialog).getByRole("button", { name: "Admit" }).focus();
    await userEvent.keyboard("{Enter}");
    expect(await screen.findByText("1 address admitted.")).toBeTruthy();
    expect(api.calls).toEqual([`POST ${waitlistApi}/wle_ada/admit`]);
    expect(count?.textContent).toBe("");
  });

  test("keeps the address whose Admission failed checked, with its reason, for another try", async () => {
    const api = anApi(three());
    api.refuses.add("wle_bob");
    render(<WaitlistAdmissions initial={api.page("waiting")} />);
    await confirm(await choose(["ada", "bob", "carl"], "Admit 3 addresses"), "Admit");

    expect(await screen.findByText("2 addresses admitted.")).toBeTruthy();
    expect(screen.getByText(/^1 address could not be admitted/)).toBeTruthy();
    noBox("ada");
    noBox("carl");
    expect(box("bob").getAttribute("aria-checked")).toBe("true");
    const why = box("bob").getAttribute("aria-describedby") ?? "";
    expect(document.getElementById(why)?.textContent).toBe("Try again later.");

    api.refuses.clear();
    await userEvent.click(screen.getByRole("button", { name: "Admit 1 address" }));
    await confirm(await screen.findByRole("dialog", { name: /\?$/ }), "Admit");
    expect(await screen.findByText("Nobody is waiting")).toBeTruthy();
    expect(screen.queryByText("Try again later.")).toBeNull();
  });

  test("counts an address that is gone as no failure", async () => {
    const api = anApi(three());
    render(<WaitlistAdmissions initial={api.page("waiting")} />);
    api.entries = api.entries.slice(1);
    await confirm(await choose(["ada", "bob"], "Admit 2 addresses"), "Admit");
    expect(await screen.findByText("1 address admitted.")).toBeTruthy();
    expect(screen.getByText("1 address was no longer on the list.")).toBeTruthy();
    noBox("ada");
    expect(screen.getByText("Choose the addresses to admit.")).toBeTruthy();
  });

  test.each([
    [1, ["ada", "bob"], "1 email is left today: the others go later, without you."],
    [2, ["ada", "bob", "carl"], "2 emails are left today: the others go later, without you."],
    [0, ["ada", "bob"], "No email is left today, so the ones that say so go later, without you."],
    [0, ["ada"], "No email is left today, so the one that says so goes later, without you."],
  ])("says before it is confirmed that %i emails are left for %j", async (left, names, said) => {
    const api = anApi(three(), left);
    render(<WaitlistAdmissions initial={api.page("waiting")} />);
    const count = names.length === 1 ? "1 address" : `${String(names.length)} addresses`;
    const dialog = await choose(names, `Admit ${count}`);
    expect(dialog.textContent).toContain("at once. ");
    expect(dialog.textContent).toContain(said);
    expect(api.calls).toEqual([]);
  });

  test("starts nothing on a second click while it runs", async () => {
    const api = anApi(three());
    const held = new AbortController();
    api.hold = new Promise((resolve) => {
      held.signal.addEventListener("abort", () => resolve());
    });
    render(<WaitlistAdmissions initial={api.page("waiting")} />);
    const dialog = await choose(["ada"], "Admit 1 address");
    const button = within(dialog).getByRole("button", { name: "Admit" });
    button.click();
    button.click();
    await waitFor(() => expect(button.getAttribute("aria-busy")).toBe("true"));
    await userEvent.click(button);
    expect(within(dialog).getByRole("button", { name: "Cancel" })).toHaveProperty("disabled", true);
    held.abort();
    expect(await screen.findByText("1 address admitted.")).toBeTruthy();
    expect(api.calls).toHaveLength(1);
  });

  test("removes the addresses chosen, down to an empty list", async () => {
    const api = anApi(three().slice(0, 2));
    render(<WaitlistAdmissions initial={api.page("waiting")} />);
    const dialog = await choose(["ada", "bob"], "Remove…");
    expect(dialog.textContent).toContain(
      "Their entries and their notes are erased. Nothing is sent, and they may join the Waitlist again.",
    );
    await confirm(dialog, "Remove");
    expect(api.calls).toEqual([`DELETE ${waitlistApi}/wle_ada`, `DELETE ${waitlistApi}/wle_bob`]);
    expect(await screen.findByText("2 addresses removed.")).toBeTruthy();
    expect(screen.getByText("No address waits for an account. 5 emails left today.")).toBeTruthy();
    expect(screen.getByText("Nobody is waiting")).toBeTruthy();
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole("group", { name: "Addresses that wait" }),
      ),
    );
  });

  test("clears the choice, and keeps the focus on the list", async () => {
    const api = anApi(three());
    render(<WaitlistAdmissions initial={api.page("waiting")} />);
    await userEvent.click(box("ada"));
    await userEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(box("ada").getAttribute("aria-checked")).toBe("false");
    expect(screen.getByText("Choose the addresses to admit.")).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole("group", { name: "Addresses that wait" }));
  });

  test("asks to reload when the Waitlist cannot be read again, without what was admitted", async () => {
    const api = anApi(three());
    render(<WaitlistAdmissions initial={api.page("waiting")} />);
    api.readsFail = true;
    await confirm(await choose(["ada"], "Admit 1 address"), "Admit");
    expect(await screen.findByText(/could not be read again\. Reload the page/)).toBeTruthy();
    noBox("ada");
    expect(screen.getByText(/^2 addresses wait/)).toBeTruthy();
  });

  test("shows those admitted, when they were told, and removes one from its menu", async () => {
    const api = anApi([
      entry("ada", {
        admitted: true,
        admitted_at: admittedAt,
        email_sent: true,
        email_sent_at: admittedAt,
      }),
      entry("bob", { admitted: true, admitted_at: admittedAt, note: null }),
      entry("carl"),
    ]);
    render(<WaitlistAdmissions initial={api.page("admitted")} tab="admitted" />);
    expect(screen.queryByRole("checkbox")).toBeNull();
    const [ada, bob] = screen.getAllByRole("listitem");
    expect(ada?.textContent).toContain("Admitted and emailed ");
    expect(ada?.textContent).not.toContain("Email waits for room");
    expect(bob?.textContent).toContain("Email waits for room");
    expect(bob?.textContent).toContain("No note.");

    await userEvent.click(
      screen.getByRole("button", { name: "More actions for ada@example.test" }),
    );
    await userEvent.click(await screen.findByRole("menuitem", { name: "Remove…" }));
    const dialog = await screen.findByRole("dialog", { name: "Remove ada@example.test?" });
    expect(dialog.textContent).toContain("its Admission withdrawn");
    await confirm(dialog, "Remove");
    expect(api.calls).toEqual([`DELETE ${waitlistApi}/wle_ada`]);
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole("button", { name: "More actions for bob@example.test" }),
      ),
    );
    expect(screen.getByText(/^1 address waits/)).toBeTruthy();
  });

  test("offers a search from 20 entries on the page, which keeps the choice", async () => {
    const many = Array.from({ length: 20 }, (_, index) => entry(`visitor${String(index)}`));
    const few = anApi(many.slice(1));
    const { unmount } = render(<WaitlistAdmissions initial={few.page("waiting")} />);
    expect(screen.queryByRole("searchbox")).toBeNull();
    unmount();

    const api = anApi(many);
    render(<WaitlistAdmissions initial={api.page("waiting")} />);
    await userEvent.click(box("visitor3"));
    await userEvent.type(screen.getByRole("searchbox"), "visitor7");
    expect(screen.getAllByRole("checkbox")).toHaveLength(1);
    await userEvent.click(box("visitor7"));
    expect(screen.getByRole("button", { name: "Admit 2 addresses" })).toBeTruthy();
    await userEvent.type(screen.getByRole("searchbox"), " nobody");
    await userEvent.click(screen.getByRole("button", { name: "Clear the search" }));
    expect(screen.getAllByRole("checkbox")).toHaveLength(20);
  });
});
