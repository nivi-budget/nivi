// The reports as tables, for downloading. The figures come from the same
// functions as the screens, so a file and a page never disagree.
import {
  type AppData,
  allTxns,
  convertCents,
  isDebtAccount,
  mainCurrencyOf,
  monthCategories,
  monthFlow,
  netWorthForMonth,
  netWorthHistory,
  plannedIncomeCents,
  type ServerTxn,
} from "./adapter";
import type { Table } from "./files";
import { toCents } from "./money";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const monthsOf = (year: number): string[] => MONTHS.map((_, i) => `${year}-${String(i + 1).padStart(2, "0")}`);
const sum = (list: number[]): number => list.reduce((a, b) => a + b, 0);
const nameOf = (data: AppData, id: string): string => data.categories.find((c) => c.categoryId === id)?.name ?? "No category yet";
const currencyOf = (data: AppData, accountId: string): string =>
  data.accounts.find((a) => a.accountId === accountId)?.currency || mainCurrencyOf(data);

/** Purchases that no total can include, because their currency has no rate. */
export function leftOutNote(data: AppData, from: string, to: string): string {
  const n = allTxns(data).filter((t) => t.unpriced && !t.hidden && t.date.slice(0, 7) >= from && t.date.slice(0, 7) <= to).length;
  return n === 0 ? "" : `${n} ${n === 1 ? "purchase has" : "purchases have"} no exchange rate and ${n === 1 ? "is" : "are"} left out.`;
}

export function spendingTable(data: AppData, month: string): Table {
  const planned = new Map(monthCategories(data, month, allTxns(data)).map((c) => [c.id, c.planned]));
  const rows = [...monthFlow(data, month).byCategory]
    .map(([id, cents]) => ({ name: nameOf(data, id), planned: planned.get(id) ?? 0, cents }))
    .sort((a, b) => b.cents - a.cents);
  const spent = sum(rows.map((r) => r.cents));
  return {
    title: `Spending ${month}`,
    note: leftOutNote(data, month, month),
    currency: mainCurrencyOf(data),
    total: true,
    columns: [
      { name: "Category", kind: "text" },
      { name: "Planned", kind: "money" },
      { name: "Spent", kind: "money" },
      { name: "Share", kind: "percent" },
    ],
    rows: [
      ...rows.map((r) => [r.name, r.planned, r.cents, spent > 0 ? (r.cents / spent) * 100 : null]),
      ["Total", sum(rows.map((r) => r.planned)), spent, spent > 0 ? 100 : null],
    ],
  };
}

/** Each category over a run of months. */
export function monthsTable(data: AppData, months: string[], title: string): Table {
  const txns = allTxns(data);
  const flows = months.map((m) => monthFlow(data, m, txns).byCategory);
  const ids = [...new Set(flows.flatMap((f) => [...f.keys()]))];
  const rows = ids
    .map((id) => {
      const v = flows.map((f) => f.get(id) ?? 0);
      return { name: nameOf(data, id), v, all: sum(v) };
    })
    .sort((a, b) => b.all - a.all);
  const head = (m: string): string =>
    months[0]!.slice(0, 4) === months[months.length - 1]!.slice(0, 4)
      ? MONTHS[Number(m.slice(5)) - 1]!
      : `${MONTHS[Number(m.slice(5)) - 1]} ${m.slice(2, 4)}`;
  return {
    title,
    note: leftOutNote(data, months[0]!, months[months.length - 1]!),
    currency: mainCurrencyOf(data),
    total: true,
    columns: [
      { name: "Category", kind: "text" },
      ...months.map((m) => ({ name: head(m), kind: "money" as const })),
      { name: "Total", kind: "money" },
    ],
    rows: [
      ...rows.map((r) => [r.name, ...r.v, r.all]),
      ["Total", ...months.map((_, i) => sum(rows.map((r) => r.v[i]!))), sum(rows.map((r) => r.all))],
    ],
  };
}
export const yearTable = (data: AppData, year: number): Table => monthsTable(data, monthsOf(year), `Spending ${year}`);

export function cashFlowTable(data: AppData, months: string[]): Table {
  const txns = allTxns(data);
  const rows = months.map((m) => {
    const f = monthFlow(data, m, txns);
    return [m, f.cameIn, f.wentOut, f.cameIn - f.wentOut] as [string, number, number, number];
  });
  return {
    title: "Cash flow",
    currency: mainCurrencyOf(data),
    total: true,
    note: leftOutNote(data, months[0]!, months[months.length - 1]!),
    columns: [
      { name: "Month", kind: "text" },
      { name: "Money in", kind: "money" },
      { name: "Money out", kind: "money" },
      { name: "Difference", kind: "money" },
    ],
    rows: [...rows, ["Total", sum(rows.map((r) => r[1])), sum(rows.map((r) => r[2])), sum(rows.map((r) => r[3]))]],
  };
}

/** Planned and spent for each month of a year. */
export function planTable(data: AppData, year: number): Table {
  const today = data.today.slice(0, 7);
  const txns = allTxns(data);
  const rows = monthsOf(year).map((m) => {
    const cats = monthCategories(data, m, txns).filter((c) => c.kind !== "income" && c.kind !== "transfer");
    const income = plannedIncomeCents(data, m);
    const planned = sum(cats.map((c) => c.planned));
    return [m, income, planned, income - planned, m > today ? null : monthFlow(data, m, txns).wentOut] as (string | number | null)[];
  });
  const col = (i: number): number => sum(rows.map((r) => (typeof r[i] === "number" ? (r[i] as number) : 0)));
  return {
    title: `Plan ${year}`,
    currency: mainCurrencyOf(data),
    total: true,
    columns: [
      { name: "Month", kind: "text" },
      { name: "Planned income", kind: "money" },
      { name: "Planned", kind: "money" },
      { name: "Left to assign", kind: "money" },
      { name: "Spent", kind: "money" },
    ],
    rows: [...rows, ["Total", col(1), col(2), col(3), col(4)]],
  };
}

export function netWorthTable(data: AppData, month: string): Table {
  const last = new Map<string, ReturnType<typeof netWorthHistory>[number]>();
  for (const p of netWorthHistory(data, month)) last.set(p.month.slice(0, 4), p);
  const points = [...last.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  return {
    title: "Net worth by year",
    currency: mainCurrencyOf(data),
    columns: [
      { name: "Year", kind: "text" },
      { name: "Assets", kind: "money" },
      { name: "Debts", kind: "money" },
      { name: "Net worth", kind: "money" },
      { name: "Change", kind: "money" },
      { name: "Change %", kind: "percent" },
    ],
    rows: points.map(([y, p], i) => {
      const before = i > 0 ? points[i - 1]![1] : undefined;
      const change = before ? p.totalCents - before.totalCents : null;
      return [
        y,
        p.assetsCents,
        p.debtsCents,
        p.totalCents,
        change,
        before && before.totalCents !== 0 ? (change! / Math.abs(before.totalCents)) * 100 : null,
      ];
    }),
  };
}

/** Every account with its own currency, and what it is in the main one. */
export function accountsTable(data: AppData, month: string): Table {
  const main = mainCurrencyOf(data);
  const nw = netWorthForMonth(data, month);
  return {
    title: "What you own and owe",
    currency: main,
    note: nw.unpriced.length > 0 ? `No exchange rate for ${nw.unpriced.map((u) => u.currency).join(", ")}: not converted.` : "",
    columns: [
      { name: "Account", kind: "text" },
      { name: "Owner", kind: "text" },
      { name: "Country", kind: "text" },
      { name: "Date", kind: "date" },
      { name: "Own currency", kind: "text" },
      { name: "Own balance", kind: "number" },
      { name: "Balance", kind: "money" },
    ],
    rows: data.accounts
      .filter((a) => a.active && a.currentBalance !== null && !a.endedOn)
      .map((a) => {
        const sign = isDebtAccount(a) ? -1 : 1;
        const own = sign * (sign < 0 ? Math.abs(a.currentBalance!) : a.currentBalance!);
        return [
          a.name,
          a.owner,
          a.country,
          a.balanceAsOf || null,
          a.currency || main,
          Math.round(own * 100) / 100,
          convertCents(data, toCents(own), a.currency, month),
        ];
      }),
  };
}

/** Purchases as they are, in the currency they were paid in, and converted.
 *  A split one is listed by its parts, so the column adds up. */
export function transactionsTable(data: AppData, list: ServerTxn[], title = "Transactions"): Table {
  const main = mainCurrencyOf(data);
  const split = new Set(data.transactions.filter((t) => t.isSplitChild && !t.deletedAt).map((t) => t.splitParentId));
  const parts = new Map<string, ServerTxn[]>();
  for (const t of data.transactions)
    if (t.isSplitChild && !t.deletedAt) parts.set(t.splitParentId, [...(parts.get(t.splitParentId) ?? []), t]);
  const shown = new Set<string>();
  const rows = list
    .filter((t) => !t.deletedAt)
    .flatMap((t) => (split.has(t.txnId) ? parts.get(t.txnId)! : [t]))
    .filter((t) => !shown.has(t.txnId) && (shown.add(t.txnId), true));
  return {
    title,
    currency: main,
    note: "Money that came in has a minus.",
    columns: [
      { name: "Date", kind: "date" },
      { name: "Shop", kind: "text" },
      { name: "Category", kind: "text" },
      { name: "Account", kind: "text" },
      { name: "Currency", kind: "text" },
      { name: "Spent, own currency", kind: "number" },
      { name: "Spent", kind: "money" },
      { name: "Counts", kind: "text" },
      { name: "Labels", kind: "text" },
      { name: "Note", kind: "text" },
    ],
    rows: rows.map((t) => {
      const ccy = currencyOf(data, t.accountId);
      return [
        t.date,
        t.merchant || t.description,
        t.category,
        t.accountName,
        ccy,
        t.amount,
        convertCents(data, toCents(t.amount), ccy, t.date.slice(0, 7)),
        t.excludeFromReports ? "No" : "Yes",
        t.tags,
        t.note,
      ];
    }),
  };
}

/** Everything about one year. The PDF leaves the list of purchases out. */
export function yearReport(data: AppData, year: number, withPurchases: boolean): Table[] {
  const last = year < Number(data.today.slice(0, 4)) ? `${year}-12` : data.today.slice(0, 7);
  const tables = [
    planTable(data, year),
    yearTable(data, year),
    cashFlowTable(
      data,
      monthsOf(year).filter((m) => m <= last),
    ),
    netWorthTable(data, last),
    accountsTable(data, data.today.slice(0, 7)),
  ];
  if (withPurchases)
    tables.push(
      transactionsTable(
        data,
        data.transactions.filter((t) => t.date.startsWith(`${year}-`)),
        `Transactions ${year}`,
      ),
    );
  return tables;
}
