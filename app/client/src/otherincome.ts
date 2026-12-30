// Income that is no paycheck: rent received, stock sold, a gift (SPEC I8, I9).
// The person types it in the year's plan. It counts in every month's budget,
// with or without a paycheck. Kept in one setting, by row and month.

export interface OtherIncome {
  rows: { id: string; name: string }[];
  /** Cents by "row|2027-01". Before 2026-12-29 a key was "row|0", without a year. */
  values: Record<string, number>;
  notes: Record<string, string>;
  /** 2: the rows are as somebody left them. Before that, rent was no row of its own. */
  v?: 2;
}
export const OTHER_INCOME = "planner_other_income";

/** What comes once: an amount typed in one month stays in that month. */
export const ONE_OFF: { id: string; name: string }[] = [
  { id: "oi_stock", name: "Stock sold" },
  { id: "oi_points", name: "Card points" },
  { id: "oi_bonus", name: "Bonus" },
  { id: "oi_refund", name: "Refund" },
  { id: "oi_gift", name: "Gift" },
];
/** Rent comes every month, so it is the first of the usual rows and repeats. */
const RENT = { id: "oi_rent", name: "Rental income" };
/** Comes once, unless somebody made something else of the row by renaming it. */
export const isOnce = (r: { id: string; name: string }): boolean => ONE_OFF.some((x) => x.id === r.id && x.name === r.name);
const keyOf = (rowId: string, month: string): string => `${rowId}|${month}`;
/** An old amount has no year. It stays where it was seen, in every year, until that month is typed again. */
const oldKey = (rowId: string, month: string): string => `${rowId}|${Number(month.slice(5, 7)) - 1}`;

export function readOther(settings: Record<string, string>): OtherIncome {
  try {
    const p = JSON.parse(settings[OTHER_INCOME] ?? "") as OtherIncome;
    if (Array.isArray(p.rows) && p.values) {
      const rows = p.v === 2 || p.rows.some((r) => /\brent/i.test(r.name)) ? p.rows : [RENT, ...p.rows];
      return { rows, values: p.values, notes: p.notes ?? {}, v: 2 };
    }
  } catch {
    // Nothing typed yet.
  }
  return { rows: [RENT, ...ONE_OFF], values: {}, notes: {}, v: 2 };
}

export const otherCents = (o: OtherIncome, rowId: string, month: string): number =>
  o.values[keyOf(rowId, month)] ?? o.values[oldKey(rowId, month)] ?? 0;
export const otherNote = (o: OtherIncome, rowId: string, month: string): string =>
  o.notes[keyOf(rowId, month)] ?? o.notes[oldKey(rowId, month)] ?? "";

/** All of it in one month. */
export function otherIncomeCents(settings: Record<string, string>, month: string): number {
  if (!settings[OTHER_INCOME]) return 0;
  const o = readOther(settings);
  return o.rows.reduce((s, r) => s + otherCents(o, r.id, month), 0);
}

const monthsFrom = (month: string): string[] => {
  const from = Number(month.slice(5, 7));
  return Array.from({ length: 13 - from }, (_, i) => `${month.slice(0, 5)}${String(from + i).padStart(2, "0")}`);
};

/** An amount for one month, or for it and every later one of that year. */
export function setOther(o: OtherIncome, rowId: string, month: string, cents: number, onwards: boolean, note = ""): OtherIncome {
  const values = { ...o.values };
  for (const m of onwards ? monthsFrom(month) : [month]) values[keyOf(rowId, m)] = cents;
  return { ...o, values, notes: { ...o.notes, [keyOf(rowId, month)]: note } };
}

/** Another name for a row; its amounts stay. An empty name changes nothing. */
export function renameOther(o: OtherIncome, rowId: string, name: string): OtherIncome {
  const to = name.trim().slice(0, 60);
  return to ? { ...o, rows: o.rows.map((r) => (r.id === rowId ? { ...r, name: to } : r)) } : o;
}

export function removeOther(o: OtherIncome, rowId: string): OtherIncome {
  const keep = <T>(x: Record<string, T>) => Object.fromEntries(Object.entries(x).filter(([k]) => !k.startsWith(`${rowId}|`)));
  return { ...o, rows: o.rows.filter((r) => r.id !== rowId), values: keep(o.values), notes: keep(o.notes) };
}

/** The next year starts with this year's amounts that repeat; what came once doesn't. */
export function copyOtherYear(o: OtherIncome, year: number, factor: number): OtherIncome {
  const values = { ...o.values };
  for (const r of o.rows)
    for (let m = 1; m <= 12; m++) {
      const mm = String(m).padStart(2, "0");
      const cents = isOnce(r) ? 0 : Math.round(otherCents(o, r.id, `${year}-${mm}`) * factor);
      if (cents !== otherCents(o, r.id, `${year + 1}-${mm}`)) values[keyOf(r.id, `${year + 1}-${mm}`)] = cents;
    }
  return { ...o, values };
}

/** Should a change in one month go on to December by itself? Yes for an amount
 *  that is the same, or empty, in every later month; no once somebody planned
 *  the months differently. The person sees the answer and can turn it. */
export const goesOn = (months: number[], idx: number): boolean =>
  idx < 11 && months.slice(idx + 1).every((v) => v === (months[idx] ?? 0) || v === 0);
