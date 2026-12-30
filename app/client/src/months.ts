import type { AppData } from "./adapter";

/** How many of these months this budget knows anything about: from its first
 *  purchase to this month, and never less than one. An average over months before
 *  the budget began would be a tenth of the truth in the first month. */
export function monthsKnown(data: Pick<AppData, "transactions" | "today">, months: string[]): number {
  const now = data.today.slice(0, 7);
  let first = now;
  for (const t of data.transactions) if (!t.deletedAt && t.date.slice(0, 7) < first) first = t.date.slice(0, 7);
  return Math.max(1, months.filter((m) => m >= first && m <= now).length);
}

/** "last 12 months", or "since you started" in the first year. */
export const averageOver = (n: number): string => (n >= 12 ? "last 12 months" : n === 1 ? "this month only" : `last ${n} months`);
