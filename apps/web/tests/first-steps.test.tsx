// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { ConnectFirstAgent } from "../src/components/batzar/connect-agent-prompt.tsx";
import { ConnectAgentSheet } from "../src/components/batzar/connect-agent-sheet.tsx";
import { FirstStepsWatch } from "../src/components/batzar/first-steps-watch.tsx";
import { pollEveryMs } from "../src/hooks/use-poll.ts";

// What follows an Owner's first steps while they take them elsewhere: the panel that connects an
// Agent, and the page behind it.

const reload = vi.fn();
const asked = vi.fn<(path: string) => void>();
/** What the website answers next, by path. */
let answers: Record<string, Response>;

beforeEach(() => {
  vi.useFakeTimers();
  answers = {};
  vi.stubGlobal("fetch", (path: string) => {
    asked(path);
    return Promise.resolve(answers[path]?.clone() ?? Response.json({}, { status: 503 }));
  });
  vi.spyOn(window.location, "reload").mockImplementation(reload);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  reload.mockClear();
  asked.mockClear();
});

/** The Owner's Agents, as the API lists them. */
function agents(...handles: Array<string>): Response {
  return Response.json({
    agents: handles.map((handle) => ({
      id: `agt_${handle}`,
      handle,
      scope: { workspaces: [], projects: [], public_write: false },
      scope_description: "",
      created_at: "2026-12-01T09:00:00.000Z",
      last_active_at: null,
      identity_expires_at: null,
      revoked_at: null,
    })),
    count: handles.length,
    limit: 25,
    workspaces: [],
    projects: [],
  });
}

/** Lets the page ask once more, and show what it is answered. */
async function wait(): Promise<void> {
  await act(() => vi.advanceTimersByTimeAsync(pollEveryMs));
}

describe("the panel that connects an Agent", () => {
  test("gives one prompt, folds the commands, and says when the Claim lands", async () => {
    answers["/auth/agents"] = agents("build-bot");
    render(<ConnectAgentSheet site="https://batzar.test" mcp="https://api.batzar.test/mcp" />);
    await wait();
    // Closed, it asks for nothing.
    expect(asked).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Connect an Agent" }));
    await wait();
    const panel = screen.getByRole("dialog", { name: "Connect an Agent" });
    expect(panel.textContent).toContain("Follow https://batzar.test/setup to set up Batzar");
    expect(screen.getByRole("button", { name: "Copy the prompt" }).textContent).toBe("Copy");
    expect(screen.getAllByRole("listitem").map((step) => step.textContent)).toEqual([
      expect.stringMatching(/^1\.Paste this into your coding agent/),
      "2.Open the link it gives you, and type its code.",
      expect.stringMatching(/^3\.Choose its name and what it may reach\./),
    ]);
    const commands = panel.querySelector("details");
    expect(commands?.open).toBe(false);
    expect(commands?.textContent).toContain("curl -fsSL https://batzar.test/install.sh | sh");
    expect(commands?.textContent).toContain("batzar auth register && batzar auth claim");

    // The Agents there were are not news.
    expect(screen.getByRole("status").textContent).toBe(
      "This panel tells you when it is connected.",
    );
    // A read that fails is asked again.
    delete answers["/auth/agents"];
    await wait();
    answers["/auth/agents"] = agents("build-bot", "docs-bot");
    await wait();
    expect(screen.getByRole("status").textContent).toContain("docs-bot is connected");

    // It has what it waited for: it asks no more, and the page is read again once it closes.
    const calls = asked.mock.calls.length;
    await wait();
    expect(asked).toHaveBeenCalledTimes(calls);
    expect(reload).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(reload).toHaveBeenCalledOnce();
  });

  test("says that the first Agent is claimed even when it could not be asked at first", async () => {
    render(<ConnectAgentSheet site="https://batzar.test" mcp="" first />);
    fireEvent.click(screen.getByRole("button", { name: "Connect an Agent" }));
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(asked).toHaveBeenCalledOnce();
    answers["/auth/agents"] = agents("first-bot");
    await wait();
    expect(screen.getByRole("status").textContent).toContain("first-bot is connected");
  });

  test("closed with nothing claimed, it leaves the page as it is", async () => {
    answers["/auth/agents"] = agents();
    render(<ConnectAgentSheet site="https://batzar.test" mcp="" first />);
    fireEvent.click(screen.getByRole("button", { name: "Connect an Agent" }));
    await wait();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    await wait();
    expect(reload).not.toHaveBeenCalled();
  });
});

describe("the first steps of Home", () => {
  test("reads the page again once a step is done elsewhere, but not under an open panel", async () => {
    answers["/home/steps"] = Response.json({ done: [false, false, false] });
    const { rerender } = render(
      <>
        <FirstStepsWatch done={[false, false, false]} />
        <div role="dialog" />
      </>,
    );
    await wait();
    answers["/home/steps"] = Response.json({ done: [true, false, false] });
    await wait();
    expect(reload).not.toHaveBeenCalled();
    rerender(<FirstStepsWatch done={[false, false, false]} />);
    await wait();
    expect(reload).toHaveBeenCalled();
  });

  test("gives the prompt in the page, and says once it is copied", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    const { container } = render(<ConnectFirstAgent site="https://batzar.test" mcp="" />);
    fireEvent.click(screen.getByRole("button", { name: "Copy the prompt" }));
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(writeText).toHaveBeenCalledWith(
      expect.stringMatching(/^Follow https:\/\/batzar\.test\/setup to set up Batzar/),
    );
    expect(container.querySelector("[aria-live=polite]")?.textContent).toBe("Copied");
  });

  test("leaves the page as it is while the commands are unfolded or text is selected", async () => {
    answers["/home/steps"] = Response.json({ done: [true, false, false] });
    const { container } = render(
      <>
        <ConnectFirstAgent site="https://batzar.test" mcp="" />
        <FirstStepsWatch done={[false, false, false]} />
      </>,
    );
    const commands = container.querySelector("details");
    commands?.setAttribute("open", "");
    await wait();
    expect(asked).toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();

    commands?.removeAttribute("open");
    document.getSelection()?.selectAllChildren(container);
    await wait();
    expect(reload).not.toHaveBeenCalled();
    document.getSelection()?.removeAllRanges();
    await wait();
    expect(reload).toHaveBeenCalled();
  });

  test("asks for nothing while the page is hidden, and no more once signed out", async () => {
    const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    render(<FirstStepsWatch done={[false, false, false]} />);
    expect(screen.getByRole("status").textContent).toBe("");
    await wait();
    expect(asked).not.toHaveBeenCalled();
    visibility.mockReturnValue("visible");
    answers["/home/steps"] = Response.json({}, { status: 401 });
    await wait();
    await wait();
    expect(asked).toHaveBeenCalledOnce();
    expect(reload).not.toHaveBeenCalled();
    expect(screen.getByText("Reload the page to sign in again")).toBeTruthy();
  });
});
