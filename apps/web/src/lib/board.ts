import { hydrateRelativeTimes } from "./time.ts";

/**
 * Saves the priority of a Task as soon as its Owner changes it on the Board (#420). Each select is in
 * a form that posts to the page of the Board, which answers with the Board as it is now: what it
 * shows takes the place of the old one, the focus stays on the select, and its new place is said.
 * Without this script, the form has a button.
 */

/** Where the Task `id` stands now on the Board, for a screen reader. */
function placeOf(board: HTMLElement, id: string): string {
  const link = board.querySelector<HTMLElement>(`#task-${id}`);
  const title = link?.textContent.trim() ?? "The Task";
  const places = [...board.querySelectorAll("[data-next] > li")];
  const place = places.findIndex((row) => row.contains(link));
  return place === -1
    ? `“${title}” is no longer among the next Tasks.`
    : `“${title}” is now number ${place + 1} of ${places.length} in Next.`;
}

/** Says beside a form that nothing was saved, once its former value is back. */
function refuse(form: HTMLFormElement, message: string) {
  form.reset();
  const said = document.createElement("p");
  said.setAttribute("role", "alert");
  said.className = "basis-full text-sm text-destructive";
  said.textContent = message;
  const row = form.closest("li");
  row?.querySelector("[role=alert]")?.remove();
  row?.insertAdjacentElement("beforeend", said);
}

/** Puts the Board of the page `html` in place of `board`; false when it holds none. */
function replace(board: HTMLElement, html: string, id: string): boolean {
  const fresh = new DOMParser()
    .parseFromString(html, "text/html")
    .querySelector<HTMLElement>("[data-board]");
  if (fresh === null) {
    return false;
  }
  const focused = document.activeElement;
  const held = focused !== null && board.contains(focused) ? focused.id : undefined;
  board.replaceChildren(...fresh.childNodes);
  // Its times in the visitor's own, once: the page refreshes every one of them after that.
  hydrateRelativeTimes(board)();
  if (held !== undefined) {
    // A Task that left the list has no select any more: its link takes the focus.
    const target =
      (held === "" ? null : document.getElementById(held)) ?? document.getElementById(`task-${id}`);
    target?.focus();
  }
  return true;
}

export function steerBoard(board: HTMLElement, status: HTMLElement): void {
  /** The priorities chosen and not sent yet, by Task: one change is sent at a time. */
  const chosen = new Map<string, string>();
  let sending = false;

  async function send(id: string, priority: string) {
    const form = board.querySelector<HTMLFormElement>(`form[data-task="${id}"]`);
    if (form === null) {
      return;
    }
    const body = new FormData(form);
    body.set("priority", priority);
    body.set("idempotency_key", crypto.randomUUID());
    let html: string;
    let saved: boolean;
    try {
      const answer = await fetch(window.location.pathname, { method: "POST", body });
      saved = answer.ok;
      html = await answer.text();
    } catch {
      refuse(form, "The network failed: the priority was not saved. Check the connection.");
      return;
    }
    if (!replace(board, html, id)) {
      refuse(form, "The priority was not saved. Reload the page, then try again.");
      return;
    }
    // What was chosen meanwhile shows until it is sent in its turn.
    for (const [task, value] of chosen) {
      const select = board.querySelector(`form[data-task="${task}"]`)?.querySelector("select");
      if (select !== null && select !== undefined) {
        select.value = value;
      }
    }
    // A refusal is an alert of the new Board, beside its Task.
    status.textContent = saved ? placeOf(board, id) : "";
  }

  async function sendAll() {
    if (sending) {
      return;
    }
    sending = true;
    for (let [next] = chosen; next !== undefined; [next] = chosen) {
      chosen.delete(next[0]);
      await send(...next);
    }
    sending = false;
  }

  board.addEventListener("change", (event) => {
    const select = [...board.querySelectorAll("select")].find((each) => each === event.target);
    const id = select?.form?.dataset["task"];
    if (select !== undefined && id !== undefined) {
      chosen.set(id, select.value);
      void sendAll();
    }
  });
}
