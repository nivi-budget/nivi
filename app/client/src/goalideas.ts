// A goal to start from: a house down payment in five years. The amounts are
// examples for a currency, looked up in December 2026, and everything can be
// changed before the goal is saved.
import { goalPlan } from "./money";

/** Whole units. Rupees: 20 lakh, dollars: 100,000, as the owner set them. Euros: a
 *  tenth of an existing house of 130 square metres in Germany at about 3,000 euros
 *  each. No figure for a currency means no idea is offered, rather than a wrong one. */
const DOWN_PAYMENT: Record<string, number> = { USD: 100_000, INR: 2_000_000, EUR: 40_000 };
const YEARS = 5;

export interface GoalIdea {
  name: string;
  targetCents: number;
  /** YYYY-MM-DD */
  date: string;
  monthlyCents: number;
}

export function houseIdea(currency: string, today: string): GoalIdea | null {
  const target = DOWN_PAYMENT[currency.toUpperCase()];
  if (!target) return null;
  // A round amount a month, a little more than needed, so that it is there in time.
  const step = target >= 1_000_000 ? 100 : 10;
  const monthly = Math.ceil(target / (YEARS * 12) / step) * step;
  const date = `${Number(today.slice(0, 4)) + YEARS}${today.slice(4)}`.replace(/-02-29$/, "-02-28");
  return { name: "House down payment", targetCents: target * 100, date, monthlyCents: monthly * 100 };
}

/** What a goal takes each month to be there in time, in whole units and never too little.
 *  0 when there is nothing to work out. The same count of months as on the goal's page. */
export function monthlyFor(targetCents: number, date: string, today: string): number {
  if (targetCents <= 0 || date.slice(0, 7) <= today.slice(0, 7)) return 0;
  const goal = { id: "", name: "", target: targetCents, targetDate: date, spendingReducesProgress: false };
  return Math.ceil(goalPlan(goal, 0, 0, today).needed / 100) * 100;
}
