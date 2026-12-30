// The slide between pages on a phone. The browser takes a picture of the page as
// it is and of the next one, each at its own scroll place, and moves both as one
// strip (theme.css, "slide"). Only the next page is ever drawn, so it costs no
// second render. A browser that can't do this changes the page at once.
import { flushSync } from "react-dom";
import { prefersReducedMotion } from "./swipe";

/** 1: the next page comes from the right. -1: from the left. 0: no slide. */
export type Slide = 1 | -1 | 0;

let latest = 0;

/** Draws the next page with `change`, puts it at its scroll place with `place`, and
 *  slides to it. False when there is no slide: then nothing was done. */
export function slide(dir: Slide, change: () => void, place: () => void): boolean {
  if (dir === 0 || window.innerWidth >= 900 || prefersReducedMotion() || !document.startViewTransition) return false;
  const root = document.documentElement;
  const mine = ++latest;
  root.dataset.slide = dir > 0 ? "next" : "prev";
  const t = document.startViewTransition(() => {
    flushSync(change);
    place();
  });
  // A quick second swipe ends the first slide; that is no fault.
  t.ready.catch(() => undefined);
  void t.finished.finally(() => {
    if (mine === latest) delete root.dataset.slide;
  });
  return true;
}
