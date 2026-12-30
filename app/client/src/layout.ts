import { useLayoutEffect, useRef, useState } from "react";

/** C127 (points 2–6): layout is decided by the width of the app
 *  itself — the element the screen actually gets — never by the
 *  screen or window. Muse's own bar and chat take space beside the
 *  app, so a viewport media query picks the wrong layout on a laptop
 *  (the app can be 956px wide on a much wider screen). This is the
 *  same measured-width approach the Budget Month table already uses
 *  (point 1): a ResizeObserver on the screen's own container, and
 *  pure threshold functions below so the rules can be tested at the
 *  exact app widths the brief names (700, 820, 956, 1100, 1280,
 *  1440) without needing a window of that size. */

export function useMeasuredWidth<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(el.clientWidth);
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return { ref, width };
}

/** Where the words of marks on a chart go: inside the chart, and only where they don't
 *  lie over the ones before. Null: no room, the mark stands without its words. */
export function labelSpots(
  marks: { x: number; text: string }[],
  width: number,
): ({ x: number; anchor: "start" | "middle" | "end" } | null)[] {
  let free = 0;
  return marks.map(({ x, text }) => {
    const wide = text.length * 6.2;
    const left = Math.max(0, Math.min(width - wide, x - wide / 2));
    if (left < free) return null;
    free = left + wide + 8;
    const anchor = left === 0 ? "start" : left === width - wide ? "end" : "middle";
    return { x: anchor === "start" ? 0 : anchor === "end" ? width : x, anchor };
  });
}

/** How high a table may be so that it ends with the screen: what is left below
 *  its top edge, less the page's own margin, and never less than a few rows. */
export const restOfScreen = (screen: number, top: number): number => Math.max(320, Math.round(screen - top - 44));

/** Transactions (point 2): the list's own width decides its columns.
 *  The Details panel takes a third of the container when a purchase
 *  is chosen, so the tier is worked out from the LIST's width, not
 *  the container's. "wide" shows Shop / Category / Account / Amount;
 *  "mid" drops the Account column (the account moves to a small line
 *  under the shop's name) so Shop and Category keep their room;
 *  "compact" keeps only Shop and Amount, with the category and
 *  account on the line under the shop's name — nothing is cut off
 *  with "…" at any tier. */
export type TxnTier = "wide" | "mid" | "compact";
export function transactionsTier(listWidth: number): TxnTier {
  if (listWidth >= 820) return "wide";
  if (listWidth >= 580) return "mid";
  return "compact";
}

/** The list's width inside its container: the whole container when
 *  no purchase is chosen (point 2 — the Details panel, and its
 *  placeholder, are simply not there), or the 8-of-12 share beside
 *  the panel when one is. Mirrors the grid classes in Transactions. */
export function transactionsListWidth(containerWidth: number, hasDetails: boolean): number {
  if (!hasDetails || containerWidth <= 0) return containerWidth;
  return Math.max(0, ((containerWidth - 20) * 8) / 12);
}

/** Bills (point 3): the two-column layout (bills left, calendar and
 *  the checking forecast right) only when the container is wide
 *  enough for the forecast card to hold its title and its switch;
 *  below that everything stacks in one column at full width. */
export function billsTwoColumns(containerWidth: number): boolean {
  return containerWidth >= 880;
}

/** Home (point 4): a goal's name and its "$saved / $target" amount
 *  sit side by side only when the page container is wide enough for
 *  the right-hand column to hold both; below that the amount goes
 *  on its own second line so the two never touch. */
export function homeGoalsStack(containerWidth: number): boolean {
  return containerWidth > 0 && containerWidth < 1150;
}

/** Budget Year (points 5–6): the 12-month table shows only when the
 *  container can hold it at its minimum width; below that the page
 *  uses its card layout (the one phones use), decided by the measured
 *  container — not by the screen. The first column is wide enough
 *  for "Non-Monthly/Annual" plus its chevron and padding, with room
 *  to spare, so the group name never touches the column line; the
 *  table's minimum width grows by the same amount, so the month
 *  columns keep the width they had. */
/** C136: the sidebar fold. The person's own choice, once made, is
 *  remembered on the device and always wins; a page may only REQUEST
 *  a folded start when no choice is stored yet. The Planner page does
 *  not exist yet — when it is built it should request a folded start
 *  (pass `startFolded` to Shell in nav.tsx), and this rule is what
 *  will honour that request only until the person chooses for
 *  themselves. */
/** Below this the whole menu would leave the page too little room for two columns. */
export const MENU_FOLDS_BELOW = 1100;
export function sidebarStartFolded(stored: boolean | null, pageRequestsFolded: boolean): boolean {
  return stored ?? pageRequestsFolded;
}

/** C136: wide screens — normal pages cap at about 1,200px (the shell's
 *  <main>), but a page whose main content is a wide table uses the
 *  full available width instead: the Budget Year table, Reports and
 *  the Transactions table. */
export function pageUsesFullWidth(page: string): boolean {
  return page === "reports" || page === "transactions" || page === "planner";
}
/** How wide a page grows, in pixels; what is left over goes to both sides. On a very
 *  wide screen a name and its amount would else stand a meter apart. The year's table
 *  with all its months needs about 1,560. */
export function pageMaxWidth(page: string): number {
  return page === "planner" ? 1680 : page === "transactions" ? 1440 : page === "reports" ? 1320 : 1200;
}

export const YEAR_FIRST_COLUMN_PX = 216;
export const YEAR_TABLE_MIN_PX = 1028;
export function budgetYearShowsTable(containerWidth: number): boolean {
  // A container a little under the table's minimum still shows the
  // table — it scrolls a few pixels inside its card, as it always
  // could — but well under it the card layout takes over.
  return containerWidth >= 960;
}
