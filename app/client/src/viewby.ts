// The "View by: Type / Group" choice, remembered for each page on this device.
// Apart from groups.ts, which the server uses too: a server has no page.

import { useState } from "react";
import type { ViewBy } from "./groups";
import { keepGet, keepSet } from "./keep";

const keptKey = (name: string): string => `budget-kept-${name}`;
export function readKept<T>(name: string, start: T, fits: (v: unknown) => boolean = (v) => typeof v === typeof start): T {
  try {
    const v = JSON.parse(keepGet(keptKey(name)) ?? "") as unknown;
    return fits(v) ? (v as T) : start;
  } catch {
    return start;
  }
}

/** A choice about how a page looks, kept for this person on every device, so
 *  that nobody sets it twice (F5). An unknown old value falls back to the start. */
export function useKept<T>(name: string, start: T, fits: (v: unknown) => boolean = (v) => typeof v === typeof start): [T, (v: T) => void] {
  const [value, setValue] = useState<T>(() => readKept(name, start, fits));
  return [
    value,
    (v) => {
      setValue(v);
      keepSet(keptKey(name), JSON.stringify(v));
    },
  ];
}
const oneOf =
  <T>(...all: T[]) =>
  (v: unknown): boolean =>
    all.includes(v as T);

export { oneOf };

export type ViewSurface = "budget" | "planner" | "spending" | "year-report" | "trends" | "picker" | "settings";

/** Where each surface starts: Group everywhere, because that is how people
 *  think of their spending (B5). */
export const VIEW_DEFAULTS: Record<ViewSurface, ViewBy> = {
  budget: "group",
  planner: "group",
  settings: "group",
  spending: "group",
  "year-report": "group",
  trends: "group",
  picker: "group",
};

export function readViewBy(surface: ViewSurface): ViewBy {
  try {
    const v = keepGet(`budget-viewby-${surface}`);
    if (v === "type" || v === "group") return v;
  } catch {
    /* no storage — the default applies */
  }
  return VIEW_DEFAULTS[surface];
}

export function useViewBy(surface: ViewSurface): [ViewBy, (v: ViewBy) => void] {
  const [view, setViewState] = useState<ViewBy>(() => readViewBy(surface));
  const setView = (v: ViewBy) => {
    setViewState(v);
    try {
      keepSet(`budget-viewby-${surface}`, v);
    } catch {
      /* the choice lasts for this visit */
    }
  };
  return [view, setView];
}
