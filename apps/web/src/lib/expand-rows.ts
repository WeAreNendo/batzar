/**
 * Lets the rows of `root` expand in place. A row (`data-row`) shows its details while it has
 * `data-open`; its title (`data-expand`) is a link to the page that shows them all, which it stays
 * without this script, and in a new tab. Expanding puts the focus where the row is answered.
 *
 * With `one`, expanding a row collapses the others, and the focus stays on its title, so that a
 * screen reader says it is expanded.
 */
export function expandRows(root: ParentNode, { one = false }: { one?: boolean } = {}): void {
  const rows = [...root.querySelectorAll<HTMLElement>("[data-row]")].flatMap((row) => {
    const title = row.querySelector<HTMLAnchorElement>("a[data-expand]");
    const panel = row.querySelector<HTMLElement>("[data-panel]");
    return title === null || panel === null ? [] : [{ row, title, panel }];
  });
  for (const { row, title, panel } of rows) {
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
      if (!open) {
        return;
      }
      if (!one) {
        (panel.querySelector<HTMLElement>("textarea") ?? panel.querySelector("a, button"))?.focus();
        return;
      }
      for (const other of rows) {
        if (other.row !== row) {
          other.row.removeAttribute("data-open");
          other.title.setAttribute("aria-expanded", "false");
        }
      }
      // A row that collapses above may take this one out of the screen.
      title.scrollIntoView({ block: "nearest" });
    });
  }
}
