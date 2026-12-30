// Exchange rates: the one place where an amount in one currency becomes an
// amount in another. The screens (adapter.ts) and the server both use it.
import { asCurrencyCode } from "./currency";

export interface RateRow {
  month: string;
  currency: string;
  rate: number;
}

/** Units of a currency for one US dollar in a month: that month's own rate, or
 *  the last one before it. Null when there is none; nobody guesses. */
export function rateIn(rates: readonly RateRow[], month: string, currency: string): number | null {
  const ccy = asCurrencyCode(currency, "USD");
  if (ccy === "USD") return 1;
  let best: RateRow | null = null;
  for (const r of rates) {
    if (r.rate <= 0 || r.month > month || asCurrencyCode(r.currency, "") !== ccy) continue;
    if (!best || r.month >= best.month) best = r;
  }
  return best ? best.rate : null;
}

/** An amount in another currency, at the rate of the month it belongs to. */
export function exchange(rates: readonly RateRow[], amount: number, from: string, to: string, month: string): number | null {
  const f = asCurrencyCode(from, to);
  const t = asCurrencyCode(to, "USD");
  if (f === t) return amount;
  const a = rateIn(rates, month, f);
  const b = rateIn(rates, month, t);
  return a === null || b === null ? null : (amount / a) * b;
}

/** The month whose rate a planned amount uses: its own, or, before the first rate
 *  there is, that first one. A plan is an estimate; without this a year begun in
 *  dollars in December had no price at all for January. What was really spent or
 *  held never goes through here. */
export function planMonth(rates: readonly RateRow[], from: string, to: string, month: string): string {
  if (exchange(rates, 1, from, to, month) !== null) return month;
  const later = [...new Set(rates.map((r) => r.month))].filter((m) => m > month).sort();
  return later.find((m) => exchange(rates, 1, from, to, m) !== null) ?? month;
}

/** The line for a "large purchase" is set in US dollars; at home it is worth
 *  the same in the household's own currency. */
export function largeLine(rates: readonly RateRow[], settings: Record<string, string>, month: string): number {
  const usd = Number(settings.large_transaction_alert_usd ?? "1000") || 1000;
  return exchange(rates, usd, "USD", asCurrencyCode(settings.currency, "USD"), month) ?? usd;
}
