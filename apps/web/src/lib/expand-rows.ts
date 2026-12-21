/**
 * Lets the rows of `root` expand in place. A row (`data-row`) shows its details while it has
 * `data-open`; its title (`data-expand`) is a link to the page that shows them all, which it stays
 * without this script, and in a new tab. Expanding puts the focus where the row is answered.
 */
export function expandRows(root: ParentNode): void {
  for (const row of root.querySelectorAll<HTMLElement>("[data-row]")) {
    const title = row.querySelector<HTMLAnchorElement>("a[data-expand]");
    const panel = row.querySelector<HTMLElement>("[data-panel]");
    if (title === null || panel === null) {
      continue;
    }
    title.setAttribute("aria-controls", panel.id);
    title.setAttribute("aria-expanded", String("open" in row.dataset));
    // Enter on a link is a click too.
    title.addEventListener("click", (event) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
        return;
      }
      event.preventDefault();
      const open = row.toggleAttribute("data-open");
      title.setAttribute("aria-expanded", String(open));
      if (open) {
        (panel.querySelector<HTMLElement>("textarea") ?? panel.querySelector("a, button"))?.focus();
      }
    });
  }
}
