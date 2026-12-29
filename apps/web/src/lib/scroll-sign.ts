/**
 * Marks what a Message holds that is wider than the page (`message-markdown.ts`) while some of it is
 * left to see on the right, so that the styles show it, and takes what does not scroll out of the
 * order of the keyboard. Without this script, it all scrolls and takes the focus.
 */
export function signScroll(frame: HTMLElement): void {
  const box = frame.firstElementChild;
  if (box === null) {
    return;
  }
  const update = () => {
    const hidden = box.scrollWidth - box.clientWidth;
    // A browser may stop a fraction of a pixel before the end.
    frame.toggleAttribute("data-more", hidden - box.scrollLeft > 1);
    if (hidden > 1) {
      box.setAttribute("tabindex", "0");
    } else {
      box.removeAttribute("tabindex");
    }
  };
  update();
  box.addEventListener("scroll", update, { passive: true });
  // It changes with the page, and when a folded part that holds it opens.
  new ResizeObserver(update).observe(box);
  // The fonts of a formula come after it.
  void document.fonts.ready.then(update);
}
