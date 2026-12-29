// @vitest-environment happy-dom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { MessageMenu } from "../src/components/batzar/more-menu.tsx";
import { TaskDialogs } from "../src/components/batzar/task-dialogs.tsx";
import { signScroll } from "../src/lib/scroll-sign.ts";
import { openTarget, savePriority } from "../src/lib/thread-page.ts";

// What the page of a Thread does in the browser: the two dialogs of a Task, the menu of a Message,
// what scrolls sideways in it, the folded parts and the priority of a Task.

const page = "/projects/prj_1/threads/thr_1";
const assign = vi.fn();
const reload = vi.fn();
const sent = vi.fn<(path: string, fields: Record<string, FormDataEntryValue>) => void>();
let answers: Array<() => Response>;

beforeEach(() => {
  answers = [];
  vi.stubGlobal("fetch", (path: string, init: { body: FormData }) => {
    sent(path, Object.fromEntries(init.body.entries()));
    const answer = answers.shift();
    return answer === undefined ? Promise.reject(new Error("offline")) : Promise.resolve(answer());
  });
  vi.spyOn(window.location, "assign").mockImplementation(assign);
  vi.spyOn(window.location, "reload").mockImplementation(reload);
});
afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  assign.mockClear();
  reload.mockClear();
  sent.mockClear();
});

const saved = () => Response.json({ address: `${page}#task` }, { status: 201 });
const refused = () => Response.json({ message: "Not now.", hint: "Wait." }, { status: 409 });

describe("the dialogs of a Task", () => {
  const steering = {
    tasks: [{ id: "thr_2", title: "Pick a host" }],
    questions: [{ id: "msg_2", title: "Which host?" }],
    replacements: [{ id: "thr_2", title: "Pick a host" }],
  };

  test("make it wait on a Task, a date or an answer, and give the focus back", async () => {
    const user = userEvent.setup();
    render(<TaskDialogs page={page} {...steering} />);
    const opens = screen.getByRole("button", { name: "Make it wait…" });
    await user.click(opens);
    await screen.findByRole("dialog", { name: "Make it wait" });
    expect(screen.getByLabelText("Until this Task is done")).toBeTruthy();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(document.activeElement).toBe(opens));

    await user.click(opens);
    await user.click(await screen.findByLabelText("An answer"));
    answers = [refused, saved];
    const submit = screen.getByRole("button", { name: "Make it wait" });
    await user.click(submit);
    // Refused, it stays open and says why.
    await screen.findByText("Not now. Wait.");
    expect(assign).not.toHaveBeenCalled();
    await user.click(submit);
    await waitFor(() => expect(assign).toHaveBeenCalled());
    expect(sent).toHaveBeenLastCalledWith(
      page,
      expect.objectContaining({ intent: "gate", question: "msg_2" }),
    );
    // The same change sent again is the same write.
    const keys = sent.mock.calls.map(([, fields]) => fields["idempotency_key"]);
    expect(new Set(keys).size).toBe(1);
  });

  test("cancel it with a reason and what replaces it", async () => {
    const user = userEvent.setup();
    render(<TaskDialogs page={page} {...steering} />);
    await user.click(screen.getByRole("button", { name: "Cancel the Task…" }));
    await user.type(await screen.findByLabelText("Reason"), "Done elsewhere.");
    await user.selectOptions(screen.getByLabelText("Replaced by (optional)"), "thr_2");
    answers = [saved];
    await user.click(screen.getByRole("button", { name: "Cancel the Task" }));
    await waitFor(() => expect(assign).toHaveBeenCalled());
    expect(sent).toHaveBeenCalledWith(
      page,
      expect.objectContaining({
        intent: "cancel",
        reason: "Done elsewhere.",
        replaced_by: "thr_2",
      }),
    );
  });

  test("offer only what the Task may wait on", () => {
    render(<TaskDialogs page={page} tasks={[]} replacements={[]} />);
    expect(screen.queryByRole("button", { name: "Make it wait…" })).toBeNull();
    expect(screen.getByRole("button", { name: "Cancel the Task…" })).toBeTruthy();
  });
});

test("the menu of a Message corrects it, or sends the form that deletes it", async () => {
  const user = userEvent.setup();
  const submitted = vi.fn<(event: SubmitEvent) => void>((event) => event.preventDefault());
  render(
    <>
      <form id="delete-msg_1" />
      <MessageMenu label="More actions" edits="?supersede=msg_1#write" deletes="delete-msg_1" />
    </>,
  );
  document.querySelector("form")?.addEventListener("submit", submitted);
  const opens = screen.getByRole("button", { name: "More actions" });
  opens.focus();
  await user.keyboard("{Enter}");
  const edit = await screen.findByRole("menuitem", { name: "Edit" });
  // Only "Delete" is red, and only here.
  expect(edit.dataset["variant"]).toBe("default");
  expect(screen.getByRole("menuitem", { name: "Delete" }).dataset["variant"]).toBe("destructive");
  expect(edit.getAttribute("href")).toBe("?supersede=msg_1#write");
  await user.keyboard("{Escape}");
  await waitFor(() => expect(document.activeElement).toBe(opens));
  await user.keyboard("{Enter}");
  await user.click(await screen.findByRole("menuitem", { name: "Delete" }));
  expect(submitted).toHaveBeenCalledTimes(1);
});

const open = (id: string) => document.querySelector<HTMLDetailsElement>(`#${id}`)?.open;

test("an address that points into a folded part opens it, and the composer takes the focus", () => {
  Element.prototype.scrollIntoView = vi.fn<() => void>();
  document.body.innerHTML = `
    <details id="card"><summary>Ready</summary><div id="task"></div></details>
    <details id="composer"><summary>Write</summary>
      <div id="write"><textarea name="body"></textarea></div></details>`;
  openTarget("");
  openTarget("#nothing");
  expect([open("card"), open("composer")]).toEqual([false, false]);
  openTarget("#task");
  expect([open("card"), open("composer")]).toEqual([true, false]);
  openTarget("#write");
  expect(open("composer")).toBe(true);
  expect(document.activeElement).toBe(document.querySelector("textarea"));
});

test("what scrolls sideways says so until its end, and takes the focus only if it scrolls", () => {
  let resized: (() => void) | undefined;
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(told: () => void) {
        resized = told;
      }
      observe() {}
    },
  );
  Object.defineProperty(document, "fonts", {
    configurable: true,
    value: { ready: Promise.resolve() },
  });
  document.body.innerHTML = '<div id="frame"><pre tabindex="0"></pre></div>';
  const frame = document.querySelector<HTMLElement>("#frame");
  const box = document.querySelector("pre");
  if (frame === null || box === null) {
    throw new Error("The page has nothing that scrolls.");
  }
  let width = 300;
  Object.defineProperty(box, "scrollWidth", { value: 500 });
  Object.defineProperty(box, "clientWidth", { get: () => width });
  signScroll(frame);
  expect([frame.hasAttribute("data-more"), box.getAttribute("tabindex")]).toEqual([true, "0"]);
  box.scrollLeft = 199.5;
  box.dispatchEvent(new Event("scroll"));
  expect([frame.hasAttribute("data-more"), box.getAttribute("tabindex")]).toEqual([false, "0"]);
  width = 500;
  resized?.();
  expect([frame.hasAttribute("data-more"), box.getAttribute("tabindex")]).toEqual([false, null]);
});

/** A page with the priority of a Task, saved as it changes, and the line of its card. */
function shown() {
  document.body.innerHTML = `<span data-shown>Normal</span>
    <form><input type="hidden" name="intent" value="priority"><select name="priority">
    <option value="high">High</option><option value="normal" selected>Normal</option></select>
    </form><p role="status"></p>`;
  const form = document.querySelector("form");
  const select = document.querySelector("select");
  const said = document.querySelector<HTMLElement>("p");
  const line = document.querySelector<HTMLElement>("[data-shown]");
  if (form === null || select === null || said === null || line === null) {
    throw new Error("The page has no priority.");
  }
  savePriority(form, select, said, line);
  const choose = () => {
    select.value = "high";
    select.dispatchEvent(new Event("change", { bubbles: true }));
  };
  return { select, said, line, choose };
}

describe("the priority of a Task", () => {
  test("is saved as soon as it is chosen, and shows on the line of the card", async () => {
    const { said, line, choose } = shown();
    answers = [saved];
    choose();
    await waitFor(() => expect(said.textContent).toBe("Priority saved: High."));
    expect(sent.mock.calls[0]?.[1]).toMatchObject({ intent: "priority", priority: "high" });
    expect(line.textContent).toBe("High");
  });

  test("goes back to what it was when it is refused, and says why", async () => {
    const { select, said, line, choose } = shown();
    answers = [refused];
    choose();
    await waitFor(() =>
      expect(said.textContent).toBe("The priority was not saved. Not now. Wait."),
    );
    expect(select.value).toBe("normal");
    expect(line.textContent).toBe("Normal");
  });
});
