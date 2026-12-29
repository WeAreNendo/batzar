// @vitest-environment happy-dom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import type { LinkedProvider } from "../src/auth/account.ts";
import type { AccountSession } from "../src/auth/session.ts";
import type { ListedWorkspace, ReceivedInvitation } from "../src/auth/workspaces.ts";
import { Account } from "../src/components/Account.tsx";
import { AccountMenu, NavList } from "../src/components/batzar/app-nav.tsx";
import { AccountDeletion } from "../src/components/AccountDeletion.tsx";
import { AwaitingLead } from "../src/components/AwaitingLead.tsx";
import { InboxEmail } from "../src/components/InboxEmail.tsx";
import { Invitations } from "../src/components/Invitations.tsx";
import { WorkspaceDetail } from "../src/components/WorkspaceDetail.tsx";
import { WorkspacesOverview } from "../src/components/WorkspacesOverview.tsx";
import {
  WorkspaceActions,
  WorkspaceList,
  addressOf,
  createdSummary,
  viewOf,
  workspaceSummary,
} from "../src/components/Workspaces.tsx";
import type { WorkspaceTab } from "../src/components/Workspaces.tsx";

// The Owner's own pages, rendered in a DOM as their islands render them and used as an Owner uses
// them: the account, their Workspaces and their invitations. What they send the API is what was
// chosen, and only once it was confirmed where it asks.

/** What the page sent the API, in order, and what the API answers next. */
let sent: Array<{ path: string; body: unknown }> = [];
let answer: () => Response = () => Response.json({});
const reload = vi.fn();
const assign = vi.fn();

beforeEach(() => {
  sent = [];
  answer = () => Response.json({});
  vi.stubGlobal("fetch", (path: string, init?: { body?: string }) => {
    sent.push({ path, body: JSON.parse(init?.body ?? "null") as unknown });
    return Promise.resolve(answer());
  });
  vi.spyOn(window.location, "reload").mockImplementation(reload);
  vi.spyOn(window.location, "assign").mockImplementation(assign);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  reload.mockClear();
  assign.mockClear();
});

const refuse = (message: string) => () => Response.json({ message }, { status: 403 });
const button = (name: string) => screen.getByRole("button", { name });
const inDialog = async () => within(await screen.findByRole("dialog"));

const session: AccountSession = {
  owner: { id: "own_ada", name: "Ada", email: "ada@example.test" },
  personal_workspace: { id: "ws_ada", slug: "ada", name: "Ada's Workspace" },
  operator: false,
  signed_in_at: "2026-12-12T09:00:00.000Z",
  recent_sign_in: true,
  passkeys: [
    { id: "pk_1", name: "Laptop", created_at: "2026-12-01T09:00:00.000Z", last_used_at: null },
  ],
};
const github: LinkedProvider = {
  id: "github",
  name: "GitHub",
  linked_at: "2026-12-10T09:00:00.000Z",
};
const google: LinkedProvider = {
  id: "google",
  name: "Google",
  linked_at: "2026-12-11T09:00:00.000Z",
};

describe("the account page", () => {
  test("unlinks the provider the Owner chose, once they confirmed it", async () => {
    const user = userEvent.setup();
    render(<Account session={session} providers={[github, google]} offered={[]} />);

    await user.click(button("Unlink Google"));
    const dialog = await inDialog();
    await user.click(dialog.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(sent).toEqual([]);

    await user.click(button("Unlink Google"));
    await user.click((await inDialog()).getByRole("button", { name: "Unlink Google" }));
    await waitFor(() => expect(reload).toHaveBeenCalledOnce());
    expect(sent).toEqual([{ path: "/auth/account/providers/google/unlink", body: {} }]);
  });

  test("says why a provider was not unlinked, and lets the Owner try again", async () => {
    const user = userEvent.setup();
    answer = refuse("Unlinking a provider needs a sign-in of the last 10 minutes.");
    render(<Account session={session} providers={[github]} offered={[]} />);
    await user.click(button("Unlink GitHub"));
    const dialog = await inDialog();
    await user.click(dialog.getByRole("button", { name: "Unlink GitHub" }));
    expect((await dialog.findByRole("alert")).textContent).toContain("needs a sign-in");
    expect(reload).not.toHaveBeenCalled();

    answer = () => Response.json({ unlinked: true });
    await user.click(dialog.getByRole("button", { name: "Unlink GitHub" }));
    await waitFor(() => expect(reload).toHaveBeenCalledOnce());
  });

  test("offers no way to cancel while the provider is being unlinked", async () => {
    const user = userEvent.setup();
    const waiting: Array<(response: Response) => void> = [];
    vi.stubGlobal(
      "fetch",
      () =>
        new Promise<Response>((resolve) => {
          waiting.push(resolve);
        }),
    );
    render(<Account session={session} providers={[github]} offered={[]} />);
    await user.click(button("Unlink GitHub"));
    const dialog = await inDialog();
    await user.click(dialog.getByRole("button", { name: "Unlink GitHub" }));
    for (const name of ["Cancel", "Unlink GitHub"]) {
      expect(dialog.getByRole("button", { name }).getAttribute("aria-disabled")).toBe("true");
    }
    waiting[0]?.(Response.json({ unlinked: true }));
    await waitFor(() => expect(reload).toHaveBeenCalledOnce());
  });

  test("names the providers the Owner may link, if any is offered", () => {
    const { rerender } = render(<Account session={session} providers={[]} offered={["GitHub"]} />);
    expect(screen.getByText(/choose GitHub the next time you sign in/)).toBeDefined();
    rerender(<Account session={session} providers={[]} offered={[]} />);
    expect(screen.getByText(/none is offered here/)).toBeDefined();
  });

  test("asks for a recent sign-in only of an Owner whose sign-in is not", () => {
    const { rerender } = render(<Account session={session} providers={[github]} offered={[]} />);
    expect(screen.queryByText(/needs a sign-in from/)).toBeNull();
    rerender(
      <Account session={{ ...session, recent_sign_in: false }} providers={[github]} offered={[]} />,
    );
    expect(screen.getAllByText(/needs a sign-in from/)).toHaveLength(2);
  });

  test("renames the Owner and a passkey, and removes a passkey once confirmed", async () => {
    const user = userEvent.setup();
    render(<Account session={session} providers={[]} offered={[]} />);
    const name = screen.getByRole("textbox", { name: "Name" });
    await user.clear(name);
    answer = refuse("Not now.");
    await user.type(name, "Ada L.{Enter}");
    expect((await screen.findByRole("alert")).textContent).toBe("Not now.");

    const passkey = screen.getByRole("textbox", { name: "Passkey name" });
    await user.clear(passkey);
    await user.type(passkey, "Desk{Enter}");
    await waitFor(() => expect(sent).toHaveLength(2));
    await waitFor(() => expect(button("Remove Laptop")).toHaveProperty("disabled", false));

    answer = () => Response.json({});
    await user.click(button("Remove Laptop"));
    expect(sent).toHaveLength(2);
    await user.click((await inDialog()).getByRole("button", { name: "Remove the passkey" }));
    await waitFor(() => expect(reload).toHaveBeenCalledOnce());
    expect(sent).toEqual([
      { path: "/auth/update-user", body: { name: "Ada L." } },
      { path: "/auth/passkey/update-passkey", body: { id: "pk_1", name: "Desk" } },
      { path: "/auth/passkey/delete-passkey", body: { id: "pk_1" } },
    ]);
  });

  test("turns the Inbox email off, keeping the delay it had", async () => {
    const user = userEvent.setup();
    render(<InboxEmail settings={{ enabled: true, delay_minutes: 240, delays: [60, 240] }} />);
    const choice = screen.getByRole("combobox", { name: "Email me" });
    expect(choice.textContent).toContain("4 hours after the first item that waits");
    await user.click(choice);
    await user.click(await screen.findByRole("option", { name: "Never" }));
    await user.click(button("Save"));
    await waitFor(() => expect(reload).toHaveBeenCalledOnce());
    expect(sent).toEqual([
      { path: "/auth/account/inbox-email", body: { enabled: false, delay_minutes: 240 } },
    ]);
  });

  test("deletes the account with the address typed, or says why not", async () => {
    const user = userEvent.setup();
    render(<AccountDeletion email="ada@example.test" allowed />);
    answer = refuse("The address typed is not the account's.");
    await user.type(
      screen.getByRole("textbox", { name: /Type your address, ada@example.test/ }),
      "eve@example.test",
    );
    await user.click(button("Delete my account for good"));
    expect((await screen.findByRole("alert")).textContent).toContain("not the account's");
    expect(sent).toEqual([{ path: "/auth/account/delete", body: { email: "eve@example.test" } }]);
    expect(assign).not.toHaveBeenCalled();
  });
});

const limit = { value: null, default: 120, floor: 10, ceiling: 1200 };
const team: ListedWorkspace = {
  id: "ws_team",
  slug: "platform",
  name: "Platform",
  personal: false,
  created_at: "2026-12-02T09:00:00.000Z",
  role: "owner",
  members: [
    { owner_id: "own_ada", name: "Ada", role: "owner", joined_at: "2026-12-02T09:00:00.000Z" },
    { owner_id: "own_bob", name: "Bob", role: "member", joined_at: "2026-12-03T09:00:00.000Z" },
  ],
  projects: [],
  invitations: [
    {
      id: "inv_1",
      email: "grace@example.test",
      role: "member",
      status: "pending",
      inviter_id: "own_ada",
      inviter_name: "Ada",
      member_id: null,
      created_at: "2026-12-05T09:00:00.000Z",
      expires_at: "2026-12-12T09:00:00.000Z",
      settled_at: null,
    },
  ],
  limits: {
    writes_per_agent: { ...limit, value: 300 },
    writes_per_owner: limit,
    lease_timeout_minutes: limit,
  },
};
const now = "2026-12-05T10:00:00.000Z";
const showWorkspace = (workspace: ListedWorkspace, tab: WorkspaceTab = "overview") =>
  render(<WorkspaceDetail workspace={workspace} ownerId="own_ada" initialTab={tab} now={now} />);
const showTeam = (tab?: WorkspaceTab) => showWorkspace(team, tab);

/** The Workspace with another Member as an `owner` too. */
const twoOwners: ListedWorkspace = {
  ...team,
  members: team.members.map((member) => ({ ...member, role: "owner" })),
};

/** The text of each cell of a table's row. */
function cellsOf(row: HTMLElement | undefined): Array<string> {
  return within(row ?? document.body)
    .getAllByRole("cell")
    .map((cell) => cell.textContent);
}

/** What Ada may do on the Members tab of `workspace`, by the names of its controls. */
function controlsOf(workspace: ListedWorkspace): Array<string | null> {
  showWorkspace(workspace, "members");
  const found = ["combobox", "button"].flatMap((role) =>
    screen.queryAllByRole(role).map((each) => each.getAttribute("aria-label") ?? each.textContent),
  );
  cleanup();
  return found;
}

const personal = { ...team, id: "ws_ada", slug: "ada", name: "Ada's", personal: true };

describe("the Workspaces page", () => {
  test("lists each Workspace in a row that is one link, in plain text", () => {
    render(
      <WorkspaceList
        page={{ workspaces: [team, { ...personal, invitations: [] }], created: 1, limit: 5 }}
        agents={[]}
      />,
    );
    const [, first, second] = screen.getAllByRole("row");
    expect(cellsOf(first)).toEqual([
      "PlatformYou are an owner. 2 Members, 0 Projects.",
      "Owner",
      "2, and 1 invited",
      "0",
      "0",
    ]);
    expect(cellsOf(second)).toEqual(["Ada'sPersonal. 0 Projects.", "Personal", "2", "0", "0"]);
    expect(screen.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual([
      "/workspaces?w=platform",
      "/workspaces?w=ada",
    ]);
    expect(document.querySelector('[data-slot="badge"]')).toBeNull();
    expect(workspaceSummary(team)).toBe("2 Members, 0 Projects. You are an owner.");
  });

  test("keeps the tab in the address, which opens it again", async () => {
    const user = userEvent.setup();
    window.history.replaceState(null, "", `/workspaces?w=${team.slug}`);
    showTeam();
    expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual([
      "Overview",
      "Members",
      "Settings",
    ]);
    await user.click(screen.getByRole("tab", { name: "Settings" }));
    expect(window.location.search).toBe(`?w=${team.slug}&tab=settings`);
    // What a reload reads: the same Workspace, on the same tab.
    const view = viewOf(new URLSearchParams(window.location.search), [team]);
    expect(view).toEqual({ workspaceId: "ws_team", tab: "settings" });
    cleanup();
    showTeam(view.tab);
    expect(screen.getByRole("tab", { name: "Settings", selected: true })).toBeTruthy();
  });

  test("leads from the overview to a new Project in this Workspace", () => {
    showTeam();
    const link = screen.getByRole("link", { name: "New Project" });
    expect(link.getAttribute("href")).toBe("/projects/new?w=platform");
    expect(link.dataset["opens"]).toBe("project");
  });

  test("reads a view from the address, by slug or by the identifier older links carry", () => {
    const workspaces = [team];
    const read = (query: string) => viewOf(new URLSearchParams(query), workspaces);
    expect(read(`w=${team.slug}&tab=members`)).toEqual({ workspaceId: "ws_team", tab: "members" });
    expect(read("workspace=ws_team")).toEqual({ workspaceId: "ws_team", tab: "overview" });
    expect(read(`w=${team.slug}&tab=nowhere`)).toEqual({ workspaceId: "ws_team", tab: "overview" });
    expect(read("w=not-mine&tab=members")).toEqual({ workspaceId: null, tab: "overview" });
    expect(addressOf({ workspaceId: "ws_team", tab: "overview" }, workspaces)).toBe(
      `/workspaces?w=${team.slug}`,
    );
    expect(addressOf({ workspaceId: null, tab: "overview" }, workspaces)).toBe("/workspaces");
  });

  test("asks before it removes a Member, from the menu of their row", async () => {
    const user = userEvent.setup();
    showTeam("members");
    await user.click(button("More actions for Bob"));
    await user.click(await screen.findByRole("menuitem", { name: "Remove from Workspace…" }));
    const dialog = await inDialog();
    expect(sent).toEqual([]);
    await user.click(dialog.getByRole("button", { name: "Remove the Member" }));
    await waitFor(() => expect(reload).toHaveBeenCalledOnce());
    expect(sent).toEqual([{ path: "/auth/workspaces/ws_team/members/own_bob/remove", body: {} }]);
  });

  test("lets its only owner leave once another Member is an owner", async () => {
    const user = userEvent.setup();
    showTeam("settings");
    expect(screen.queryByRole("button", { name: "Leave…" })).toBeNull();
    expect(screen.getByText(/You are its only owner/)).toBeDefined();
    expect(
      screen.getByRole("link", { name: "make another Member an owner" }).getAttribute("href"),
    ).toBe("/workspaces?w=platform&tab=members");
    cleanup();

    showWorkspace(twoOwners, "settings");
    expect(screen.queryByText(/You are its only owner/)).toBeNull();
    await user.click(button("Leave…"));
    const dialog = await inDialog();
    expect(sent).toEqual([]);
    await user.click(dialog.getByRole("button", { name: "Leave the Workspace" }));
    await waitFor(() => expect(reload).toHaveBeenCalledOnce());
    expect(sent).toEqual([{ path: "/auth/workspaces/ws_team/leave", body: {} }]);
  });

  test("changes a role between member and admin at once, and says so", async () => {
    const user = userEvent.setup();
    showTeam("members");
    const path = "/auth/workspaces/ws_team/members/own_bob/role";
    const role = screen.getByRole<HTMLSelectElement>("combobox", { name: "Role of Bob" });
    expect(role.value).toBe("member");

    answer = refuse("Only an owner changes roles.");
    await user.selectOptions(role, "admin");
    expect((await screen.findByRole("alert")).textContent).toBe("Only an owner changes roles.");
    expect(role.value).toBe("member");

    answer = () => Response.json({});
    await user.selectOptions(role, "admin");
    expect(await screen.findByText("Saved. Bob is now an admin.")).toBeDefined();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(role.value).toBe("admin");
    expect(reload).not.toHaveBeenCalled();
    expect(sent).toEqual([
      { path, body: { role: "admin" } },
      { path, body: { role: "admin" } },
    ]);
  });

  test.each([
    {
      gives: "owner",
      from: "member",
      workspace: team,
      asks: "Make Bob an owner?",
      says: "An owner can change every setting, invite and remove Members, and change roles, yours included.",
      confirms: "Make owner",
    },
    {
      gives: "admin",
      from: "owner",
      workspace: twoOwners,
      asks: "Withdraw the owner role from Bob?",
      says: /As an admin, they still invite and remove Members/,
      confirms: "Withdraw the owner role",
    },
  ])("asks before it makes an $from an $gives", async (each) => {
    const user = userEvent.setup();
    showWorkspace(each.workspace, "members");
    const role = screen.getByRole<HTMLSelectElement>("combobox", { name: "Role of Bob" });
    await user.selectOptions(role, each.gives);
    let dialog = await inDialog();
    expect(dialog.getByRole("heading", { name: each.asks })).toBeDefined();
    expect(dialog.getByText(each.says)).toBeDefined();
    await user.click(dialog.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(role.value).toBe(each.from);
    expect(sent).toEqual([]);

    await user.selectOptions(role, each.gives);
    dialog = await inDialog();
    await user.click(dialog.getByRole("button", { name: each.confirms }));
    await waitFor(() => expect(reload).toHaveBeenCalledOnce());
    expect(sent).toEqual([
      { path: "/auth/workspaces/ws_team/members/own_bob/role", body: { role: each.gives } },
    ]);
  });

  test("shows each role only what it may do", () => {
    const tabs = new Set(["Overview", "Members", "Settings"]);
    const seen = (workspace: ListedWorkspace) =>
      controlsOf(workspace).filter((name) => !tabs.has(name ?? ""));
    const asMember = { ...team, role: "member" };
    expect(seen(team)).toEqual([
      "Role of Bob",
      "Invite",
      "More actions for Bob",
      "Withdraw the invitation to grace@example.test",
    ]);
    expect(seen({ ...team, role: "admin" })).toEqual([
      "Invite",
      "More actions for Bob",
      "Withdraw the invitation to grace@example.test",
    ]);
    // An admin removes no owner.
    expect(seen({ ...twoOwners, role: "admin" })).not.toContain("More actions for Bob");
    expect(seen(asMember)).toEqual([]);
    expect(seen({ ...team, personal: true })).toEqual([]);

    showWorkspace(asMember, "members");
    expect(screen.queryByText("grace@example.test")).toBeNull();
    cleanup();
    showWorkspace({ ...team, personal: true }, "settings");
    expect(screen.queryByRole("heading", { name: "Leave" })).toBeNull();
  });

  test("creates a Workspace, keeping what was typed when the slug is taken", async () => {
    const user = userEvent.setup();
    render(<WorkspaceActions created={1} limit={5} />);
    await user.click(button("Create a Workspace"));
    const dialog = await inDialog();
    await user.type(dialog.getByRole("textbox", { name: "Name" }), "Data");
    const slug = dialog.getByRole("textbox", { name: /Slug/ });
    answer = refuse("This slug is taken.");
    await user.type(slug, "data{Enter}");
    expect((await dialog.findByRole("alert")).textContent).toBe("This slug is taken.");
    answer = () => Response.json({});
    await user.type(slug, "-team{Enter}");
    await waitFor(() => expect(reload).toHaveBeenCalledOnce());
    expect(sent).toEqual([
      { path: "/auth/workspaces", body: { name: "Data", slug: "data" } },
      { path: "/auth/workspaces", body: { name: "Data", slug: "data-team" } },
    ]);
  });

  test("reloads at the new slug once a rename is saved, and keeps the old one when refused", async () => {
    const user = userEvent.setup();
    window.history.replaceState(null, "", "/workspaces?w=platform&tab=settings");
    showTeam("settings");
    const slug = screen.getByRole("textbox", { name: "Address" });
    await user.clear(slug);
    await user.type(slug, "platform-team");
    answer = refuse("This slug is taken.");
    await user.click(button("Save the name and address"));
    expect((await screen.findByRole("alert")).textContent).toBe("This slug is taken.");
    expect(window.location.search).toBe("?w=platform&tab=settings");
    answer = () => Response.json({});
    await user.click(button("Save the name and address"));
    await waitFor(() => expect(reload).toHaveBeenCalledOnce());
    expect(window.location.search).toBe("?w=platform-team&tab=settings");
  });

  test("offers no Workspace past the ceiling, and says why", () => {
    render(<WorkspaceActions created={5} limit={5} />);
    expect(screen.queryByRole("button", { name: "Create a Workspace" })).toBeNull();
    expect(createdSummary({ created: 5, limit: 5 })).toMatch(/You created 5 Workspaces, the most/);
    expect(createdSummary({ created: 1, limit: 5 })).toBe(
      "You created 1 of the 5 you may create, besides your personal one.",
    );
  });

  test("renames a Workspace, and tunes its brakes, an empty one following the platform", async () => {
    const user = userEvent.setup();
    showTeam("settings");
    await user.type(screen.getByRole("textbox", { name: "Name" }), " team");
    answer = refuse("Not now.");
    await user.click(button("Save the name and address"));
    expect((await screen.findByRole("alert")).textContent).toBe("Not now.");

    answer = () => Response.json({});
    await user.clear(screen.getByRole("spinbutton", { name: /Writes per Agent/ }));
    await user.type(screen.getByRole("spinbutton", { name: /Writes per Owner/ }), "600");
    await user.click(button("Save the limits"));
    await waitFor(() => expect(reload).toHaveBeenCalledOnce());
    expect(sent).toEqual([
      { path: "/auth/workspaces/ws_team", body: { name: "Platform team", slug: "platform" } },
      {
        path: "/auth/workspaces/ws_team/limits",
        body: { writes_per_agent: null, writes_per_owner: 600, lease_timeout_minutes: null },
      },
    ]);
  });

  test("invites an Owner, and says so when the invitation's email could not go out", async () => {
    const user = userEvent.setup();
    answer = () => Response.json({ email_sent: false });
    showTeam("members");
    await user.click(button("Invite"));
    const dialog = await inDialog();
    await user.type(dialog.getByRole("textbox", { name: "Email address" }), "eve@example.test");
    await user.click(dialog.getByRole("button", { name: "Send the invitation" }));
    expect((await dialog.findByRole("status")).textContent).toContain(
      "its email could not go out today",
    );
    expect(reload).not.toHaveBeenCalled();
    expect(sent).toEqual([
      { path: "/auth/workspaces/ws_team/invitations", body: { email: "eve@example.test" } },
    ]);
    // Read, the page reloads, so that the invitation shows in the list.
    await user.click(dialog.getByRole("button", { name: "Close" }));
    expect(reload).toHaveBeenCalledOnce();
  });

  test("withdraws a pending invitation", async () => {
    const user = userEvent.setup();
    showTeam("members");
    expect(screen.getByText("Invited, expires in 7 days.")).toBeDefined();
    await user.click(button("Withdraw the invitation to grace@example.test"));
    const dialog = await inDialog();
    expect(sent).toEqual([]);
    await user.click(dialog.getByRole("button", { name: "Withdraw invitation" }));
    await waitFor(() => expect(reload).toHaveBeenCalledOnce());
    expect(sent).toEqual([
      { path: "/auth/workspaces/ws_team/invitations/inv_1/withdraw", body: {} },
    ]);
  });
});

const invitation = (id: string, name: string): ReceivedInvitation => ({
  id,
  workspace: { id: `ws_${id}`, slug: id, name },
  role: "member",
  inviter_name: "Eve",
  created_at: "2026-12-06T09:00:00.000Z",
  expires_at: "2026-12-13T09:00:00.000Z",
});

/** The row of an invitation. */
const rowOf = (id: string) => {
  const row = document.querySelector<HTMLElement>(`[data-invitation="${id}"]`);
  if (row === null) {
    throw new Error(`No row for the invitation ${id}.`);
  }
  return row;
};

describe("the invitations received", () => {
  const now = "2026-12-06T09:00:10.000Z";

  test("joins one Workspace, then declines another, without a reload", async () => {
    const user = userEvent.setup();
    render(
      <>
        <NavList path="/home" awaiting={3} pendingInvitations={2} operator={false} />
        <AwaitingLead awaiting={3} invitations={2} />
        <Invitations
          now={now}
          invitations={[
            invitation("data", "Data"),
            { ...invitation("us", "US"), inviter_name: "" },
          ]}
        />
      </>,
    );
    expect(rowOf("data").textContent).toContain(
      "Eve invites you to join Data.You would be a Member. It expires in 7 days.",
    );
    expect(rowOf("us").textContent).toContain("An Owner invites you to join US.");
    expect(screen.getByText("5 items await you.")).toBeDefined();
    expect(screen.getByRole("link", { name: "Workspaces 2 pending invitations" })).toBeDefined();

    await user.click(button("Join Data"));
    const joined = within(rowOf("data"));
    await waitFor(() =>
      expect(joined.getByRole("status").textContent).toBe(
        "You are now a Member of Data.Your Agents reach nothing there yet.",
      ),
    );
    expect(document.activeElement).toBe(rowOf("data"));
    const next = joined
      .getAllByRole("link")
      .map((link) => [link.textContent, link.getAttribute("href")]);
    expect(next).toEqual([
      ["Give an Agent access", "/agents"],
      ["Open it", "/workspaces?w=data"],
    ]);
    expect(screen.getByText("4 items await you.")).toBeDefined();
    expect(screen.getByRole("link", { name: "Workspaces 1 pending invitations" })).toBeDefined();

    await user.click(button("Decline the invitation to US"));
    const dialog = await inDialog();
    expect(dialog.getByText("Decline this invitation?")).toBeDefined();
    expect(dialog.getByText("To join US later, you will need a new one.")).toBeDefined();
    await user.click(dialog.getByRole("button", { name: "Keep it" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(sent).toHaveLength(1);

    await user.click(button("Decline the invitation to US"));
    await user.click((await inDialog()).getByRole("button", { name: "Decline" }));
    await waitFor(() =>
      expect(within(rowOf("us")).getByRole("status").textContent).toBe(
        "You declined the invitation to US.",
      ),
    );
    await waitFor(() => expect(document.activeElement).toBe(rowOf("us")));
    expect(screen.getByText("3 items await you across your Projects.")).toBeDefined();
    expect(screen.getByRole("link", { name: "Workspaces" })).toBeDefined();
    expect(sent).toEqual([
      { path: "/auth/invitations/data/accept", body: {} },
      { path: "/auth/invitations/us/decline", body: {} },
    ]);
    expect(reload).not.toHaveBeenCalled();
    expect(assign).not.toHaveBeenCalled();
  });

  test("says in its row why an invitation was not answered, and lets the Owner try again", async () => {
    const user = userEvent.setup();
    render(<Invitations now={now} invitations={[invitation("data", "Data")]} />);
    answer = () =>
      Response.json(
        { code: "invitation_not_found", message: "No invitation.", hint: "Open the page." },
        { status: 404 },
      );
    await user.click(button("Join Data"));
    const row = within(rowOf("data"));
    expect((await row.findByRole("alert")).textContent).toBe(
      "This invitation is no longer pending: it was withdrawn or answered, or it expired.",
    );
    expect(document.activeElement).toBe(button("Join Data"));

    answer = refuse("Not now.");
    await user.click(button("Decline the invitation to Data"));
    await user.click((await inDialog()).getByRole("button", { name: "Decline" }));
    await waitFor(() => expect(row.getByRole("alert").textContent).toBe("Not now."));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    answer = () => Response.json({});
    await user.click(button("Join Data"));
    await waitFor(() => expect(row.getByRole("status").textContent).toContain("You are now"));
    expect(row.queryByRole("alert")).toBeNull();
  });

  test("puts a Workspace just joined in the table", async () => {
    const user = userEvent.setup();
    const alone = { workspaces: [{ ...personal, invitations: [] }], created: 0, limit: 5 };
    render(
      <WorkspacesOverview
        page={alone}
        agents={[]}
        invitations={[invitation("team", "Team")]}
        now={now}
      />,
    );
    expect(document.querySelector('[data-workspace="ws_team"]')).toBeNull();
    answer = () =>
      Response.json({ ...alone, workspaces: [...alone.workspaces, { ...team, role: "member" }] });
    await user.click(button("Join Team"));
    await waitFor(() =>
      expect(document.querySelector('[data-workspace="ws_team"]')).not.toBeNull(),
    );
    expect(rowOf("team").textContent).toContain("You are now a Member of Team.");
    expect(sent.map(({ path }) => path)).toEqual([
      "/auth/invitations/team/accept",
      "/auth/workspaces",
    ]);
  });
});

describe("signing out", () => {
  test.each([
    {
      from: "the menu of the account",
      page: () => <AccountMenu path="/home" owner={session.owner} />,
      open: /Ada/,
      role: "menuitem",
    },
    {
      from: "the account page",
      page: () => <Account session={session} providers={[]} offered={[]} />,
      open: undefined,
      role: "button",
    },
  ])(
    "from $from leads to sign-in, or says why it failed and can be tried again",
    async ({ page, open, role }) => {
      const user = userEvent.setup();
      render(page());
      if (open !== undefined) {
        await user.click(screen.getByRole("button", { name: open }));
      }
      answer = refuse("Not now.");
      await user.click(await screen.findByRole(role, { name: "Sign out" }));
      expect((await screen.findByRole("alert")).textContent).toBe("Not now.");
      expect(assign).not.toHaveBeenCalled();

      answer = () => Response.json({ signed_out: true });
      await user.click(screen.getByRole(role, { name: "Sign out" }));
      await waitFor(() => expect(assign).toHaveBeenCalledExactlyOnceWith("/sign-in"));
      expect(sent.map(({ path }) => path)).toEqual(["/auth/sign-out", "/auth/sign-out"]);
    },
  );
});
