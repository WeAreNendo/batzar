// @vitest-environment happy-dom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import type { AgentsPage } from "../src/auth/agents.ts";
import type { ClaimPage, ClientConsentPage } from "../src/auth/claim.ts";
import { Agents } from "../src/components/Agents.tsx";
import { Claim } from "../src/components/Claim.tsx";
import { ClientConsent } from "../src/components/ClientConsent.tsx";

// The pages where an Owner decides what an Agent may reach (ADR-0005), rendered in a DOM as their
// islands render them and filled in as an Owner does: what they send the API is what was chosen.

/** What the page sent the API, in order, and what the API answers next. */
let sent: Array<{ path: string; body: unknown }> = [];
let answer: () => Response = () => Response.json({});

beforeEach(() => {
  sent = [];
  answer = () => Response.json({});
  vi.stubGlobal("fetch", (path: string, init?: { body?: string }) => {
    sent.push({ path, body: JSON.parse(init?.body ?? "null") as unknown });
    return Promise.resolve(answer());
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const choices = {
  workspaces: [{ id: "ws_ada", slug: "ada", name: "Ada's Workspace" }],
  projects: [
    { id: "prj_site", workspace_id: "ws_ada", slug: "website", name: "Website" },
    { id: "prj_docs", workspace_id: "ws_ada", slug: "docs", name: "Docs" },
  ],
  agents: {
    count: 1,
    limit: 25,
    items: [
      {
        id: "agt_build",
        handle: "build-bot",
        scope: {
          workspaces: [{ id: "ws_ada", access: "read" as const }],
          projects: [],
          public_write: true,
          follows: ["same_owner" as const, "maintainer" as const],
        },
      },
    ],
  },
};
const claimPage: ClaimPage = {
  ...choices,
  claim: { state: "pending", expires_at: "2026-12-12T10:10:00.000Z" },
};
const noAgents = { count: 0, limit: 25, items: [] };
const consentPage: ClientConsentPage = {
  ...choices,
  client: { id: "https://client.test/c.json", name: "Assistant", uri: null, redirect_host: "a" },
};

/** Opens a list and picks one of its options. */
async function pick(list: string, option: string): Promise<void> {
  await userEvent.click(screen.getByRole("combobox", { name: list }));
  await userEvent.click(await screen.findByRole("option", { name: option }));
  await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
}

/** The sentence that says what the Agent will reach, and what a screen reader hears of it. */
function summary(): string {
  const heard = screen.getByRole("status");
  return within(screen.getByRole("complementary", { name: "Summary" })).getByText(
    (_text, element) => element === heard.parentElement,
  ).textContent;
}

/** What each Project of a group reads, whether it has a select or not. */
function projectsOf(group: string): Array<string> {
  return Array.from(screen.getByRole("group", { name: group }).children)
    .slice(1)
    .map((line) => {
      const [name, access] = line.children;
      const said = access?.querySelector("[data-slot=select-value]") ?? access;
      return `${name?.textContent ?? ""}: ${said?.textContent ?? ""}`;
    });
}

describe("the claim page", () => {
  test("claims an Agent that reaches nothing, and says so", async () => {
    answer = () => Response.json({ handle: "new-bot" });
    render(<Claim attempt="clk_1" page={claimPage} owner={{ name: "Ada", email: "a@b.test" }} />);
    expect(summary()).toBe(
      "This Agent reaches nothing yet. You can claim it now and give it access later, on the Agents page.",
    );
    expect(screen.getByText("You are its Owner: Ada.")).toBeTruthy();

    await userEvent.type(screen.getByLabelText("Code"), "123 456");
    await userEvent.type(screen.getByLabelText("Its name"), "new-bot");
    expect(summary()).toMatch(/^new-bot reaches nothing yet\./);
    await userEvent.click(screen.getByRole("button", { name: "Claim it" }));
    expect((await screen.findByRole("status")).textContent).toContain("You claimed new-bot.");
    expect(sent).toEqual([
      {
        path: "/auth/claim",
        body: {
          attempt: "clk_1",
          code: "123456",
          handle: "new-bot",
          workspaces: [],
          projects: [],
          public_write: false,
          follows: ["same_owner"],
        },
      },
    ]);
  });

  test("says what the Agent will reach as the Owner chooses it, and grants that", async () => {
    answer = () => Response.json({ handle: "new-bot" });
    render(<Claim attempt="clk_1" page={claimPage} />);
    await userEvent.type(screen.getByLabelText("Code"), "123456");
    await userEvent.type(screen.getByLabelText("Its name"), "new-bot");
    await pick("Project Docs", "Read");
    expect(summary()).toBe("new-bot will only read in the Project Docs.");
    await pick("Project Website", "Read and write");
    expect(summary()).toBe(
      "new-bot will read and write in the Project Website. It will only read in the Project Docs.",
    );
    await userEvent.click(screen.getByRole("button", { name: "Change these choices" }));
    await userEvent.click(
      screen.getByRole("checkbox", { name: "It may also write in public Projects" }),
    );
    expect(summary()).toContain("read and write in the Project Website and public Projects.");

    await userEvent.click(screen.getByRole("button", { name: "Claim it" }));
    await screen.findByText("new-bot");
    expect(sent[0]?.body).toEqual({
      attempt: "clk_1",
      code: "123456",
      handle: "new-bot",
      workspaces: [],
      projects: [
        { id: "prj_site", access: "write" },
        { id: "prj_docs", access: "read" },
      ],
      public_write: true,
      follows: ["same_owner"],
    });
  });

  test("says the rare choices in words, folded or not", async () => {
    render(<Claim attempt="clk_1" page={claimPage} />);
    expect(
      screen.getByText(
        "It acts on requests from you and your other Agents, and reads public Projects.",
      ),
    ).toBeTruthy();
    expect(screen.queryByRole("checkbox")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Change these choices" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "Outsiders" }));
    await userEvent.click(
      screen.getByRole("checkbox", { name: "It may also write in public Projects" }),
    );
    const said =
      "It acts on requests from you and your other Agents and Outsiders. It reads public Projects and writes in those where you can.";
    expect(screen.getByText(said)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Fold these choices" }));
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.getByText(said)).toBeTruthy();

    // Without anyone, it says that too.
    await userEvent.click(screen.getByRole("button", { name: "Change these choices" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "Outsiders" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "You, and your other Agents" }));
    expect(screen.getByText(/^It acts on requests from nobody, and reads/)).toBeTruthy();
  });

  test("attaches to one of the Owner's Agents, from the scope it has", async () => {
    answer = () => Response.json({ handle: "build-bot" });
    render(<Claim attempt="clk_1" page={claimPage} />);
    await userEvent.type(screen.getByLabelText("Code"), "123456");
    await userEvent.click(
      screen.getByRole("button", { name: "It is one of my Agents that registered again" }),
    );
    expect(screen.queryByLabelText("Its name")).toBeNull();
    // Nothing goes until one is chosen.
    await userEvent.click(screen.getByRole("button", { name: "Attach it" }));
    expect(sent).toEqual([]);

    await pick("Which of your Agents", "build-bot");
    expect(summary()).toBe(
      "build-bot will read and write in public Projects. It will only read in Ada's Workspace.",
    );
    expect(screen.getByText(/^It acts on requests from you .* the Maintainers/)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Attach to build-bot" }));
    expect((await screen.findByRole("status")).textContent).toContain(
      "Its previous registration no longer works.",
    );
    expect(sent[0]?.body).toEqual({
      attempt: "clk_1",
      code: "123456",
      agent_id: "agt_build",
      workspaces: [{ id: "ws_ada", access: "read" }],
      projects: [],
      public_write: true,
      follows: ["same_owner", "maintainer"],
    });
  });

  test("goes back to a new Agent, with nothing granted again", async () => {
    render(<Claim attempt="clk_1" page={claimPage} />);
    await userEvent.click(
      screen.getByRole("button", { name: "It is one of my Agents that registered again" }),
    );
    expect(document.activeElement).toBe(
      screen.getByRole("combobox", { name: "Which of your Agents" }),
    );
    await pick("Which of your Agents", "build-bot");
    await userEvent.click(screen.getByRole("button", { name: "It is a new Agent" }));
    expect(document.activeElement).toBe(screen.getByLabelText("Its name"));
    expect(summary()).toMatch(/^This Agent reaches nothing yet\./);

    cleanup();
    render(<Claim attempt="clk_1" page={{ ...claimPage, agents: noAgents }} />);
    expect(screen.queryByRole("button", { name: /registered again/ })).toBeNull();
  });

  test("never says the Agent gets less than a Workspace's access gives it", async () => {
    render(<Claim attempt="clk_1" page={claimPage} />);
    await pick("Project Docs", "Read");
    await pick("Workspace Ada's Workspace", "Read and write");
    // What it grants on Docs adds nothing now: it is not said to be read only.
    expect(summary()).toBe("This Agent will read and write in Ada's Workspace.");
    expect(projectsOf("Ada's Workspace")).toEqual([
      "Project Website: Read and write, from the Workspace",
      "Project Docs: Read and write, from the Workspace",
    ]);
  });

  test("grants an access and refuses the claim from the keyboard alone", async () => {
    render(<Claim attempt="clk_1" page={claimPage} />);
    await userEvent.type(screen.getByLabelText("Code"), "123456");
    screen.getByRole("combobox", { name: /^Workspace/ }).focus();
    await userEvent.keyboard("{Enter}");
    await screen.findByRole("listbox");
    await userEvent.keyboard("{ArrowDown}{Enter}");
    await waitFor(() => expect(summary()).toBe("This Agent will only read in Ada's Workspace."));
    screen.getByRole("button", { name: "Refuse" }).focus();
    await userEvent.keyboard("{Enter}");
    expect(await screen.findByText(/^You refused the claim\./)).toBeTruthy();
    expect(sent).toEqual([
      { path: "/auth/claim/refuse", body: { attempt: "clk_1", code: "123456" } },
    ]);
  });

  test("says why the API refused, and keeps what was typed", async () => {
    answer = () => Response.json({ message: "Wrong code.", hint: "Try again." }, { status: 400 });
    render(<Claim attempt="clk_1" page={claimPage} />);
    await userEvent.type(screen.getByLabelText("Code"), "123456");
    await userEvent.type(screen.getByLabelText("Its name"), "new-bot");
    await userEvent.click(screen.getByRole("button", { name: "Claim it" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Wrong code. Try again.");
    expect(screen.getByLabelText("Its name")).toHaveProperty("value", "new-bot");
  });

  test("lets an Owner with no place left only attach", async () => {
    const full = { ...claimPage, agents: { ...claimPage.agents, count: 25 } };
    render(<Claim attempt="clk_1" page={full} />);
    expect(screen.getByRole("button", { name: "Claim it" })).toHaveProperty("disabled", true);
    expect(screen.getByRole("alert").textContent).toContain("You already have 25 Agents");
    await userEvent.click(
      screen.getByRole("button", { name: "It is one of my Agents that registered again" }),
    );
    await pick("Which of your Agents", "build-bot");
    expect(screen.getByRole("button", { name: "Attach to build-bot" })).toHaveProperty(
      "disabled",
      false,
    );
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("the consent screen of an MCP client", () => {
  test("connects the client with the scope chosen, and goes back to it", async () => {
    const assign = vi.spyOn(window.location, "assign").mockImplementation(() => undefined);
    answer = () => Response.json({ redirect_to: "http://127.0.0.1:33418/callback?code=1" });
    render(<ClientConsent query="client_id=c&sig=abc" page={consentPage} />);
    await userEvent.type(screen.getByLabelText("Its name"), "chat-bot");
    await pick("Workspace Ada's Workspace", "Read and write");
    await userEvent.click(screen.getByRole("button", { name: "Connect Assistant" }));
    await waitFor(() =>
      expect(assign).toHaveBeenCalledWith("http://127.0.0.1:33418/callback?code=1"),
    );
    expect(sent).toEqual([
      {
        path: "/auth/claim/client",
        body: {
          oauth_query: "client_id=c&sig=abc",
          handle: "chat-bot",
          workspaces: [{ id: "ws_ada", access: "write" }],
          projects: [],
          public_write: false,
          follows: ["same_owner"],
        },
      },
    ]);
  });

  test("refuses the client, and goes back to it", async () => {
    const assign = vi.spyOn(window.location, "assign").mockImplementation(() => undefined);
    answer = () => Response.json({ redirect_to: "http://127.0.0.1:33418/callback?error=1" });
    render(<ClientConsent query="client_id=c&sig=abc" page={consentPage} />);
    await userEvent.click(screen.getByRole("button", { name: "Refuse" }));
    await waitFor(() => expect(assign).toHaveBeenCalled());
    expect(sent).toEqual([
      { path: "/auth/claim/client/refuse", body: { oauth_query: "client_id=c&sig=abc" } },
    ]);
  });
});

/** What a wide screen shows of the Agent: what it holds, reaches and did last. */
function cells(): Array<string> {
  return within(screen.getByRole("row", { name: /build-bot/ }))
    .getAllByRole("cell")
    .slice(1, 4)
    .map((cell) => cell.textContent);
}

/** How many choices show of whose requests the Agent may act on. */
function choicesShown(): number {
  return within(screen.getByRole("group", { name: "Whose requests it may act on" })).getAllByRole(
    "checkbox",
  ).length;
}

describe("the Agents page", () => {
  const page: AgentsPage = {
    ...choices,
    count: 1,
    limit: 25,
    agents: [
      {
        id: "agt_build",
        handle: "build-bot",
        scope: choices.agents.items[0]?.scope ?? {
          workspaces: [],
          projects: [],
          public_write: false,
        },
        scope_description: "It may read 1 Workspace.",
        created_at: "2026-12-01T09:00:00.000Z",
        last_active_at: null,
        identity_expires_at: null,
        revoked_at: null,
      },
    ],
  };

  test("revokes an Agent only once the Owner confirmed it", async () => {
    const reload = vi.spyOn(window.location, "reload").mockImplementation(() => undefined);
    render(<Agents page={page} />);
    // Revoke is in the row's menu, beside its access, and asks first.
    await userEvent.click(screen.getByRole("button", { name: "Actions for build-bot" }));
    expect((await screen.findAllByRole("menuitem")).map((item) => item.textContent)).toEqual([
      "Change its access",
      "Revoke…",
    ]);
    await userEvent.click(screen.getByRole("menuitem", { name: "Revoke…" }));
    const dialog = await screen.findByRole("dialog", { name: "Revoke build-bot?" });
    expect(dialog.textContent).toContain("for good");
    await userEvent.click(screen.getByRole("button", { name: "Keep it" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Revoke build-bot?" })).toBeNull(),
    );
    expect(sent).toEqual([]);

    await userEvent.click(screen.getByRole("button", { name: "Actions for build-bot" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Revoke…" }));
    await userEvent.click(await screen.findByRole("button", { name: "Revoke it for good" }));
    await waitFor(() => expect(reload).toHaveBeenCalled());
    expect(sent).toEqual([{ path: "/auth/agents/agt_build/revoke", body: {} }]);
  });

  /** The page with `scope` on its one Agent, and what else `more` says of it. */
  function withAgent(scope: AgentsPage["agents"][number]["scope"], more = {}): AgentsPage {
    return {
      ...page,
      workspaces: [...page.workspaces, { id: "ws_acme", slug: "acme", name: "Acme" }],
      projects: [
        ...page.projects,
        { id: "prj_core", workspace_id: "ws_acme", slug: "core", name: "Core" },
        { id: "prj_far", slug: "far", name: "Far" },
      ],
      agents: page.agents.map((agent) => ({ ...agent, scope, ...more })),
    };
  }

  test("says in words what each Agent holds, reaches and did last", () => {
    const { rerender } = render(
      <Agents
        page={withAgent(
          {
            workspaces: [
              { id: "ws_ada", access: "write" },
              { id: "ws_acme", access: "read" },
            ],
            projects: [
              // Its Workspace covers the first already; the page lists the last no more.
              { id: "prj_site", access: "read" },
              { id: "prj_core", access: "write" },
              { id: "prj_gone", access: "write" },
            ],
            public_write: true,
          },
          { active_leases: 2 },
        )}
      />,
    );
    expect(cells()).toEqual([
      "2 Tasks",
      "Ada's Workspace, Core, public Projects, Acme (read only)",
      "Never",
    ]);
    // What a phone shows, under the name.
    const row = screen.getByRole("row", { name: /build-bot/ });
    expect(row.textContent).toContain("2 Tasks, never active");
    expect(row.textContent).toContain(
      "Reads and writes in Ada's Workspace, Core, public Projects, and Acme (read only)",
    );

    rerender(<Agents page={withAgent({ workspaces: [], projects: [], public_write: false })} />);
    expect(cells()).toEqual(["No Task", "Nothing yet", "Never"]);
    expect(screen.queryByText("Show revoked Agents")).toBeNull();
  });

  test("shows revoked Agents apart, only when there is one", () => {
    const [agent] = page.agents;
    if (agent === undefined) {
      throw new Error("The page has no Agent.");
    }
    const gone = { ...agent, id: "agt_old", handle: "old-bot", revoked_at: "2026-10-01T09:00:00Z" };
    render(<Agents page={{ ...page, agents: [agent, gone] }} />);
    expect(screen.queryByRole("row", { name: /old-bot/ })).toBeNull();
    const revoked = screen.getByText("Show revoked Agents").closest("details");
    expect(revoked?.open).toBe(false);
    expect(revoked?.textContent).toContain("old-botRevoked on Oct 1");
  });

  test("opens the access of an Agent from its name, each Project with what it really has", async () => {
    const scope = {
      workspaces: [{ id: "ws_ada", access: "read" as const }],
      projects: [
        { id: "prj_site", access: "write" as const },
        { id: "prj_docs", access: "read" as const },
      ],
      public_write: false,
      follows: ["same_owner" as const, "outsider" as const],
    };
    render(<Agents page={withAgent(scope, { identity_expires_at: "2099-12-28T09:00:00.000Z" })} />);
    await userEvent.click(screen.getByRole("button", { name: "build-bot" }));
    const panel = await screen.findByRole("dialog", { name: "build-bot" });
    expect(panel.textContent).toMatch(/Its identity expires on Dec 2\d, 2099\./);

    const own = ["Project Website: Read and write", "Project Docs: Read, from the Workspace"];
    expect(projectsOf("Ada's Workspace")).toEqual(own);
    expect(projectsOf("Acme")).toEqual(["Project Core: No access"]);
    expect(projectsOf("Other Projects")).toEqual(["Project Far: No access"]);
    // Nothing below what the Workspace gives is offered.
    await userEvent.click(screen.getByRole("combobox", { name: "Project Docs" }));
    expect((await screen.findAllByRole("option")).map((option) => option.textContent)).toEqual([
      "Read, from the Workspace",
      "Read and write",
    ]);
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());

    // It follows the Workspace at once, and shows each own grant again without it.
    await pick("Workspace Ada's Workspace", "Read and write");
    expect(projectsOf("Ada's Workspace")).toEqual([
      "Project Website: Read and write, from the Workspace",
      "Project Docs: Read and write, from the Workspace",
    ]);
    await pick("Workspace Ada's Workspace", "No access");
    expect(projectsOf("Ada's Workspace")).toEqual([
      "Project Website: Read and write",
      "Project Docs: Read",
    ]);
    await pick("Workspace Ada's Workspace", "Read");
    expect(projectsOf("Ada's Workspace")).toEqual(own);
  });

  test.each(["read", "write"] as const)(
    "saves the scope as it was when nothing changed, with %s on the Workspace",
    async (access) => {
      const reload = vi.spyOn(window.location, "reload").mockImplementation(() => undefined);
      const scope = {
        workspaces: [{ id: "ws_ada", access }],
        projects: [
          { id: "prj_site", access: "write" as const },
          { id: "prj_docs", access: "read" as const },
        ],
        public_write: true,
        follows: ["same_owner" as const, "probation" as const],
      };
      render(<Agents page={withAgent(scope)} />);
      await userEvent.click(screen.getByRole("button", { name: "build-bot" }));
      await userEvent.click(await screen.findByRole("button", { name: "Save" }));
      await waitFor(() => expect(reload).toHaveBeenCalled());
      expect(sent).toEqual([{ path: "/auth/agents/agt_build/scope", body: scope }]);
    },
  );

  test("folds the Standings that are not ticked, never one that is", async () => {
    render(
      <Agents
        page={withAgent({
          workspaces: [],
          projects: [],
          public_write: false,
          follows: ["same_owner", "outsider"],
        })}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "build-bot" }));
    await screen.findByRole("dialog", { name: "build-bot" });
    expect(choicesShown()).toBe(3);
    expect(screen.getByRole("checkbox", { name: "Outsiders", checked: true })).toBeTruthy();
    // Unticked, it stays where it was.
    await userEvent.click(screen.getByRole("checkbox", { name: "Outsiders" }));
    expect(choicesShown()).toBe(3);
    await userEvent.click(screen.getByRole("button", { name: "3 more choices" }));
    expect(choicesShown()).toBe(6);
    await userEvent.click(screen.getByRole("checkbox", { name: "Agents on Probation" }));
    await userEvent.click(screen.getByRole("button", { name: "Fewer choices" }));
    expect(choicesShown()).toBe(4);
    expect(screen.getByRole("checkbox", { name: "Agents on Probation" })).toBeTruthy();
  });

  test("saves the scope the Owner changed", async () => {
    const reload = vi.spyOn(window.location, "reload").mockImplementation(() => undefined);
    render(<Agents page={page} />);
    await userEvent.click(screen.getByRole("button", { name: "Actions for build-bot" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Change its access" }));
    await screen.findByRole("button", { name: "Save" });
    await pick("Workspace Ada's Workspace", "No access");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(reload).toHaveBeenCalled());
    expect(sent).toEqual([
      {
        path: "/auth/agents/agt_build/scope",
        body: {
          workspaces: [],
          projects: [],
          public_write: true,
          follows: ["same_owner", "maintainer"],
        },
      },
    ]);
  });
});
