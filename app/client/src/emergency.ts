// The one goal every new budget starts with.
import type { CategoryLine } from "./money";

export const EMERGENCY_GOAL_ID = "emergency_fund";
export const EMERGENCY_MONTHS = 3;

/** The target it starts with, set by the owner on 2026-12-27: a round amount to
 *  change, about the same in each currency. A currency that isn't here starts
 *  without one, because a guess could be off by a hundred times. */
const START: Record<string, number> = { USD: 10_000, INR: 700_000, EUR: 10_000, GBP: 10_000, CAD: 10_000, AUD: 10_000 };
export const emergencyStart = (currency: string): number => START[currency.toUpperCase()] ?? 0;

/** Still as the app made it, so the app may follow a change of currency. */
export const isUntouchedEmergency = (g: {
  goalId: string;
  targetAmount: number;
  targetDate?: string | null;
  currency?: string | null;
}): boolean => g.goalId === EMERGENCY_GOAL_ID && !g.targetDate && g.targetAmount === emergencyStart(g.currency || "USD");

/** Three months of what has to be paid and lived on: monthly bills and everyday
 *  spending as planned, or as spent where nothing is planned. Rounded up to a
 *  hundred. 0 when there is nothing to go by yet. */
export function emergencyTarget(lines: Pick<CategoryLine, "kind" | "planned" | "spent">[]): number {
  const month = lines
    .filter((l) => l.kind === "bill" || l.kind === "everyday")
    .reduce((sum, l) => sum + (l.planned > 0 ? l.planned : Math.max(0, l.spent)), 0);
  return Math.ceil((month * EMERGENCY_MONTHS) / 10_000) * 10_000;
}
