import { sendForm } from "../auth/client.ts";

/**
 * What the page of a Thread does beside its islands: it opens what its address points into, and saves
 * the priority of a Task as soon as it changes (issue #423). Without this script, a browser opens a
 * folded part that a link points into by itself, or on a click, and the priority has a button.
 */

/** Opens the folded parts of the page that hold what `hash` names, and takes the reader there. */
export function openTarget(hash: string): void {
  const target = hash === "" ? null : document.getElementById(hash.slice(1));
  let folded = target?.closest("details");
  let opened = false;
  while (folded !== null && folded !== undefined) {
    opened ||= !folded.open;
    folded.open = true;
    folded = folded.parentElement?.closest("details");
  }
  if (opened) {
    target?.scrollIntoView();
  }
  if (hash === "#write") {
    target?.querySelector<HTMLElement>("[name=body]")?.focus();
  }
}

/**
 * Saves what the select of `form` says each time it changes, one change at a time, and shows it in
 * `shown`. The focus stays where it is; `said` tells a screen reader, and shows a refusal.
 */
export function savePriority(
  form: HTMLFormElement,
  select: HTMLSelectElement,
  said: HTMLElement,
  shown: HTMLElement | null,
): void {
  let saved = select.value;
  let saving = false;

  async function save() {
    if (saving) {
      return;
    }
    saving = true;
    while (select.value !== saved) {
      const wanted = select.value;
      const body = new FormData(form);
      body.set("idempotency_key", crypto.randomUUID());
      const sent = await sendForm(window.location.pathname, body);
      const name = select.selectedOptions[0]?.text.trim() ?? "";
      if (sent.ok) {
        saved = wanted;
        said.className = "sr-only";
        said.textContent = `Priority saved: ${name}.`;
        if (shown !== null && select.value === wanted) {
          shown.textContent = name;
        }
      } else {
        select.value = saved;
        said.className = "mt-1 text-sm text-destructive";
        said.textContent = `The priority was not saved. ${sent.message}`;
      }
    }
    saving = false;
  }

  select.addEventListener("change", () => void save());
}
