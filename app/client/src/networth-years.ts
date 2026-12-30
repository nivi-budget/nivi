// Net worth by account and year: what each thing was worth at the end of every
// year, and how much that changed, in money and percent.
import { ACCOUNT_GROUPS, type AppData, accountGroupOf, type NetWorthHistoryPoint } from "./adapter";

export interface YearCell {
  /** Null: it wasn't there yet, is gone, or had no value. */
  cents: number | null;
  change: number | null;
  /** Null as well when there was nothing the year before. */
  pct: number | null;
}
export interface YearLine {
  id: string;
  name: string;
  kind: "group" | "account" | "total";
  cells: YearCell[];
}

const cellsOf = (values: (number | null)[]): YearCell[] =>
  values.map((v, i) => {
    const before = i > 0 ? values[i - 1]! : null;
    if (v === null || before === null) return { cents: v, change: null, pct: null };
    const change = v - before;
    return { cents: v, change, pct: before === 0 ? null : (change / Math.abs(before)) * 100 };
  });
const added = (lists: (number | null)[][], n: number): (number | null)[] =>
  Array.from({ length: n }, (_, i) => {
    const got = lists.map((l) => l[i] ?? null).filter((x): x is number => x !== null);
    return got.length === 0 ? null : got.reduce((s, x) => s + x, 0);
  });

/** The last month with a value stands for its year. The oldest year is on the left. */
export function netWorthByYear(data: AppData, history: NetWorthHistoryPoint[]): { years: string[]; lines: YearLine[] } {
  const last = new Map<string, NetWorthHistoryPoint>();
  for (const p of history) last.set(p.month.slice(0, 4), p);
  const years = [...last.keys()].sort();
  const points = years.map((y) => last.get(y)!);
  const lines: YearLine[] = [];
  for (const g of ACCOUNT_GROUPS) {
    const own = data.accounts
      .filter((a) => accountGroupOf(a) === g.key)
      .map((a) => ({ a, values: points.map((p) => p.byAccount.get(a.accountId) ?? null) }))
      .filter((x) => x.values.some((v) => v !== null))
      .sort((x, y) => Math.abs(y.values[y.values.length - 1] ?? 0) - Math.abs(x.values[x.values.length - 1] ?? 0));
    if (own.length === 0) continue;
    lines.push({
      id: g.key,
      name: g.title,
      kind: "group",
      cells: cellsOf(
        added(
          own.map((x) => x.values),
          years.length,
        ),
      ),
    });
    for (const x of own) lines.push({ id: x.a.accountId, name: x.a.name, kind: "account", cells: cellsOf(x.values) });
  }
  const total = (name: string, of: (p: NetWorthHistoryPoint) => number): YearLine => ({
    id: name,
    name,
    kind: "total",
    cells: cellsOf(points.map(of)),
  });
  lines.push(total("Assets", (p) => p.assetsCents));
  if (points.some((p) => p.debtsCents !== 0)) lines.push(total("Debts", (p) => -p.debtsCents));
  lines.push(total("Net worth", (p) => p.totalCents));
  return { years, lines };
}

export const pctText = (pct: number): string => `${pct >= 0 ? "+" : "\u2212"}${Math.abs(pct).toFixed(1)}%`;
