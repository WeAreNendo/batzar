// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { steerBoard } from "../src/lib/board.ts";

// The script of the Board of a Project: a priority is saved as soon as it is chosen, and the Board
// the page answers takes the place of the old one.

/** The Next column with the Tasks `rows`, each an identifier and its priority. */
function boardOf(rows: ReadonlyArray<readonly [string, string]>, elsewhere = "", refused = "") {
  const items = rows.map(
    ([id, priority]) => `<li><a id="task-${id}" href="/t/${id}">Task ${id}</a>
      <form method="post" data-task="${id}"><input type="hidden" name="task_id" value="${id}">
      <select id="priority-${id}" name="priority">${["high", "normal", "low"]
        .map(
          (each) =>
            `<option value="${each}"${each === priority ? " selected" : ""}>${each}</option>`,
        )
        .join("")}</select></form>${refused}</li>`,
  );
  return `<div data-board><ol data-next>${items.join("")}</ol>${elsewhere}</div>`;
}

const sent = vi.fn<(task: unknown, priority: unknown) => void>();
let answers: Array<() => Promise<Response>>;

function answer(html: string, status = 200) {
  return () => Promise.resolve(new Response(`<!doctype html>${html}`, { status }));
}

function select(id: string) {
  const found = document.querySelector(`form[data-task="${id}"]`)?.querySelector("select");
  if (found === null || found === undefined) {
    throw new Error(`The Task ${id} has no select.`);
  }
  return found;
}

function choose(id: string, priority: string) {
  const chosen = select(id);
  chosen.focus();
  chosen.value = priority;
  chosen.dispatchEvent(new Event("change", { bubbles: true }));
}

const said = () => document.querySelector("[data-board-status]")?.textContent;

beforeEach(() => {
  vi.stubGlobal("fetch", (_path: string, init: { body: FormData }) => {
    sent(init.body.get("task_id"), init.body.get("priority"));
    return answers.shift()?.() ?? Promise.reject(new Error("offline"));
  });
  document.body.innerHTML = `<p data-board-status></p>${boardOf([
    ["a", "normal"],
    ["b", "normal"],
  ])}`;
  const board = document.querySelector<HTMLElement>("[data-board]");
  const status = document.querySelector<HTMLElement>("[data-board-status]");
  if (board !== null && status !== null) {
    steerBoard(board, status);
  }
});
afterEach(() => {
  vi.unstubAllGlobals();
  sent.mockClear();
});

test("saves a priority at once, moves the Task, keeps the focus and says its new place", async () => {
  answers = [
    answer(
      boardOf([
        ["b", "high"],
        ["a", "normal"],
      ]),
    ),
  ];
  choose("b", "high");
  await vi.waitFor(() => expect(said()).toBe("“Task b” is now number 1 of 2 in Next."));
  expect(sent).toHaveBeenCalledWith("b", "high");
  expect(document.activeElement?.id).toBe("priority-b");
  expect(select("b").value).toBe("high");
  expect(document.querySelector("[data-next] > li a")?.id).toBe("task-b");
});

test("shows a refusal beside the Task, with its former priority", async () => {
  answers = [answer(boardOf([["a", "normal"]], "", '<p role="alert">No longer.</p>'), 409)];
  choose("a", "low");
  await vi.waitFor(() => expect(document.querySelector("[role=alert]")).not.toBeNull());
  expect(select("a").value).toBe("normal");
  expect(said()).toBe("");
});

test("puts the former priority back when the network fails or the page shows no Board", async () => {
  answers = [];
  choose("a", "low");
  await vi.waitFor(() =>
    expect(document.querySelector("li [role=alert]")?.textContent).toMatch(/network failed/),
  );
  expect(select("a").value).toBe("normal");

  answers = [answer("<main>Sign in</main>")];
  choose("a", "low");
  await vi.waitFor(() =>
    expect(document.querySelector("li [role=alert]")?.textContent).toMatch(/Reload the page/),
  );
  expect(document.querySelectorAll("[role=alert]")).toHaveLength(1);
  expect(select("a").value).toBe("normal");
});

test("moves the focus to the link of a Task an Agent took meanwhile", async () => {
  answers = [answer(boardOf([["a", "normal"]], '<a id="task-b" href="/t/b">Task b</a>'))];
  choose("b", "high");
  await vi.waitFor(() => expect(said()).toBe("“Task b” is no longer among the next Tasks."));
  expect(document.activeElement?.id).toBe("task-b");
});

test("sends one change at a time, and keeps what was chosen meanwhile", async () => {
  const held: Array<(response: Response) => void> = [];
  const first = new Promise<Response>((resolve) => {
    held.push(resolve);
  });
  answers = [
    () => first,
    answer(
      boardOf([
        ["a", "high"],
        ["b", "low"],
      ]),
    ),
  ];
  choose("a", "high");
  choose("b", "low");
  expect(sent).toHaveBeenCalledTimes(1);
  held[0]?.(
    new Response(
      boardOf([
        ["a", "high"],
        ["b", "normal"],
      ]),
    ),
  );
  await vi.waitFor(() => expect(said()).toBe("“Task b” is now number 2 of 2 in Next."));
  expect(sent.mock.calls).toEqual([
    ["a", "high"],
    ["b", "low"],
  ]);
  expect(document.activeElement?.id).toBe("priority-b");
});
