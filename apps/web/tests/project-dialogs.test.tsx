// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { ProjectDialogs } from "../src/components/batzar/project-dialogs.tsx";

// The dialogs of a Project's page, opened by its links, which send their form to the page of the
// form.

const assign = vi.fn();
const sent = vi.fn<(path: string, fields: Record<string, FormDataEntryValue>) => void>();
let answer: Response;

beforeEach(() => {
  vi.stubGlobal("fetch", (path: string, init: { body: FormData }) => {
    sent(path, Object.fromEntries(init.body.entries()));
    return Promise.resolve(answer.clone());
  });
  vi.spyOn(window.location, "assign").mockImplementation(assign);
  render(
    <>
      <a href="/projects/prj_1/new-task" data-opens="task">
        New Task
      </a>
      <a href="/projects/prj_1/new-discussion" data-opens="discussion">
        <span>New Discussion</span>
      </a>
      <ProjectDialogs
        projectId="prj_1"
        candidates={[{ id: "thr_1", title: "Pick a host", state: "open" }]}
        actors={[]}
        types={["note", "question"]}
      />
    </>,
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  assign.mockClear();
  sent.mockClear();
});

test("creates a Task from a dialog, which keeps what was typed when it is refused", async () => {
  await userEvent.click(screen.getByRole("link", { name: "New Task" }));
  await screen.findByRole("dialog", { name: "New Task" });
  await userEvent.type(screen.getByLabelText("Title"), "Ship it");
  await userEvent.type(screen.getByLabelText(/What done means/), "Merged.");
  expect(screen.getByLabelText<HTMLSelectElement>("Priority").value).toBe("normal");
  await userEvent.selectOptions(screen.getByLabelText("Priority"), "High");
  await userEvent.type(screen.getByRole("combobox", { name: "Waits on" }), "host");
  await userEvent.click(await screen.findByRole("option", { name: "Pick a host" }));
  await userEvent.click(screen.getByText("Add a link"));
  await userEvent.type(screen.getByLabelText("Links"), "https://vite.dev Vite");

  answer = Response.json({ message: "Too many writes.", hint: "Wait." }, { status: 429 });
  await userEvent.click(screen.getByRole("button", { name: "Create the Task" }));
  await screen.findByText("Too many writes. Wait.");
  expect(assign).not.toHaveBeenCalled();
  expect(screen.getByLabelText<HTMLInputElement>("Title").value).toBe("Ship it");
  expect(screen.getByRole("button", { name: "Remove Pick a host" })).toBeTruthy();

  answer = Response.json({ address: "/projects/prj_1/threads/thr_2" }, { status: 201 });
  await userEvent.click(screen.getByRole("button", { name: "Create the Task" }));
  await waitFor(() => expect(assign).toHaveBeenCalledWith("/projects/prj_1/threads/thr_2"));
  const fields = {
    title: "Ship it",
    description: "Merged.",
    priority: "high",
    depends_on: "thr_1",
    links: "https://vite.dev Vite",
  };
  expect(sent).toHaveBeenLastCalledWith(
    "/projects/prj_1/new-task",
    expect.objectContaining(fields),
  );
  // Sent twice, it has the same idempotency key.
  const keys = sent.mock.calls.map(([, { idempotency_key: key }]) => key);
  expect(keys[0]).toMatch(/^[0-9a-f-]{36}$/);
  expect(new Set(keys).size).toBe(1);
});

test("opens a Discussion from a dialog, and says to sign in again when the page did not write it", async () => {
  await userEvent.click(screen.getByText("New Discussion"));
  await screen.findByRole("dialog", { name: "New Discussion" });
  await userEvent.click(screen.getByRole("radio", { name: "Question" }));
  await userEvent.type(screen.getByLabelText("Title"), "Which host?");
  await userEvent.type(screen.getByLabelText("Message"), "Workers?");
  // The sign-in page, where the browser was sent.
  answer = new Response("<!DOCTYPE html>");
  await userEvent.click(screen.getByRole("button", { name: "Open the Discussion" }));
  await screen.findByText(/Sign in again/);
  expect(sent).toHaveBeenLastCalledWith(
    "/projects/prj_1/new-discussion",
    expect.objectContaining({ type: "question", title: "Which host?", body: "Workers?" }),
  );
});

test("leaves the link alone when it is opened in another tab", () => {
  const link = screen.getByRole("link", { name: "New Task" });
  // Whether the browser follows the link.
  expect(fireEvent.click(link, { metaKey: true })).toBe(true);
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(fireEvent.click(link)).toBe(false);
});
