import { dateLocale } from "./household-style";
import { type CategoryLine, formatMoney, hasNoBudget, type MonthSummary } from "./money";

// The app's voice. Every sentence states a fact the user can check, then what
// it means. No praise, no jokes about money, no exclamation marks.

export interface Headline {
  before: string;
  amount: string;
  after: string;
  detail: string;
}

/** The headline's everyday sentence is about everyday money only
 *  (s.everydayLeft). A bill or non-monthly category that is over is named
 *  separately in the detail — never folded into the everyday sentence. */
export function headline(s: MonthSummary, until: string): Headline {
  const [firstOver, ...restOver] = s.overLines;
  const overNote = firstOver
    ? `${firstOver.name} is ${formatMoney(firstOver.over)} over${restOver.length > 0 ? `, and ${restOver.length} other ${restOver.length === 1 ? "category is" : "categories are"} over too` : ""}.`
    : "";
  const everyday = s.lines.filter((l) => l.kind === "everyday");
  if (everyday.length > 0 && everyday.every(hasNoBudget)) {
    return {
      before: "You spent ",
      amount: formatMoney(everyday.reduce((sum, l) => sum + l.spent, 0) + s.uncategorized),
      after: " on everyday things.",
      detail: overNote || "No monthly amounts are set yet.",
    };
  }
  if (s.everydayLeft <= -50) {
    return {
      before: "You’re ",
      amount: formatMoney(-s.everydayLeft),
      after: " over on everyday things.",
      detail: overNote || "Some other part of the budget can cover it.",
    };
  }
  if (s.everydayLeft < 100)
    return {
      before: "Everyday money is ",
      amount: "used up",
      after: ` until ${until}.`,
      detail: overNote || "Monthly bills and savings are not affected.",
    };
  return {
    before: "You have ",
    amount: formatMoney(s.everydayLeft),
    after: " left for everyday things.",
    detail:
      overNote ||
      (s.daysLeft <= 1 ? "Today is the last day of the month." : `About ${formatMoney(s.everydayPerDay)} a day until ${until}.`),
  };
}

/** Picks where overspending could come from: everyday money with room to
 *  spare that is not itself being spent fast. */
export function coverFrom(over: CategoryLine, lines: CategoryLine[]): CategoryLine | null {
  return (
    lines
      .filter((l) => l.kind === "everyday" && l.id !== over.id && l.status === "ok" && l.left >= -over.left)
      .sort((a, b) => b.left - a.left)[0] ?? null
  );
}

/** The day of a saved time where the person is: a change made in the evening in
 *  California is stamped with tomorrow's date in London. A plain day stays. */
export function localDay(at: string): string {
  if (at.length <= 10) return at;
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return at.slice(0, 10);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function whenText(date: string, today: string): string {
  const days = Math.round((Date.parse(date) - Date.parse(today)) / 86_400_000);
  if (days === 0) return "today";
  if (days === 1) return "tomorrow";
  if (days === -1) return "yesterday";
  const d = new Date(`${date}T12:00:00`);
  if (Math.abs(days) < 7) return `${days < 0 ? "last " : ""}${d.toLocaleDateString(dateLocale(), { weekday: "long" })}`;
  return d.toLocaleDateString(dateLocale(), { month: "long", day: "numeric" });
}

/** A moment: "today at 8:12 PM". The day is the one on this person's clock. */
export function momentText(ms: number, today: string): string {
  const d = new Date(ms);
  const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return `${whenText(day, today)} at ${d.toLocaleTimeString(dateLocale(), { hour: "numeric", minute: "2-digit" })}`;
}
/** A day with its year: "Dec 14, 2026". For the day something was added. */
export const fullDate = (date: string): string =>
  new Date(`${date}T12:00:00`).toLocaleDateString(dateLocale(), {
    month: "short",
    day: "numeric",
    year: "numeric",
  });

/** A date as a person would say it in a list: "Dec 14". Never the
 *  ISO form (2026-12-14) — that is storage, not speech (C71). */
export function shortDate(date: string): string {
  return new Date(`${date}T12:00:00`).toLocaleDateString(dateLocale(), { month: "short", day: "numeric" });
}

/** A date named by its month and year: "June 2030". For target dates,
 *  where the day does not matter and dropping the year misleads
 *  ("by June 1" reads as this June) (C70). */
/** "Nov 1 to Dec 31", and with the years when they are not both this one. */
export function periodText(from: string, to: string, today: string): string {
  const year = today.slice(0, 4);
  const plain = from.slice(0, 4) === year && to.slice(0, 4) === year;
  const say = (d: string): string => (plain ? shortDate(d) : `${shortDate(d)}, ${d.slice(0, 4)}`);
  return `${say(from)} to ${say(to)}`;
}
export function monthYearOf(date: string): string {
  return new Date(`${date}T12:00:00`).toLocaleDateString(dateLocale(), { month: "long", year: "numeric" });
}

export function monthName(month: string): string {
  return new Date(`${month}-02T12:00:00`).toLocaleDateString(dateLocale(), { month: "long" });
}

export function monthLabel(month: string): string {
  return new Date(`${month}-02T12:00:00`).toLocaleDateString(dateLocale(), { month: "long", year: "numeric" });
}

/** "Dec 2026" — the short month form Settings shows (C124). */
export function shortMonthLabel(month: string): string {
  return new Date(`${month}-02T12:00:00`).toLocaleDateString(dateLocale(), { month: "short", year: "numeric" });
}

export function nextMonthName(month: string): string {
  const [y = 1970, m = 1] = month.split("-").map(Number);
  const d = new Date(y, m, 2);
  return d.toLocaleDateString(dateLocale(), { month: "long" });
}

export function addMonths(month: string, delta: number): string {
  const [y = 1970, m = 1] = month.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

const SMALL = ["Nothing", "One thing", "Two things", "Three things", "Four things", "Five things"];
export const needsTitle = (n: number) => `${SMALL[n] ?? `${n} things`} need${n === 1 ? "s" : ""} you`;
