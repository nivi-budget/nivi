import { expect, test } from "bun:test";
import { netWorthHistory } from "./adapter";
import { netWorthByYear, pctText } from "./networth-years";

const account = (accountId: string, name: string, acctType: string, currentBalance: number | null, more = {}) => ({
  accountId,
  name,
  acctType,
  currentBalance,
  currency: "USD",
  active: true,
  kind: "",
  sharePct: null,
  balanceAsOf: "2027-03-01",
  ...more,
});
const data = {
  today: "2027-03-10",
  settings: { currency: "USD" },
  rates: [],
  accounts: [
    account("a", "Everyday checking", "checking", 3000),
    account("b", "Rainy day savings", "savings", 1500),
    account("c", "Made-up card", "credit card", 400),
  ],
  balanceSnapshots: [
    { accountId: "a", date: "2025-06-30", balance: 1500 },
    { accountId: "a", date: "2025-12-31", balance: 2000 },
    { accountId: "a", date: "2026-12-31", balance: 2500 },
    { accountId: "b", date: "2026-08-01", balance: 1000 },
    { accountId: "c", date: "2026-05-01", balance: 500 },
  ],
  // biome-ignore lint/suspicious/noExplicitAny: only the fields that count here
} as any;

test("N7: each account by year, with the change in money and percent", () => {
  const { years, lines } = netWorthByYear(data, netWorthHistory(data, "2027-03"));
  expect(years).toEqual(["2025", "2026", "2027"]);
  const of = (name: string) =>
    lines.find((l) => l.name === name)!.cells.map((c) => [c.cents, c.change, c.pct === null ? null : pctText(c.pct)]);
  expect(of("Everyday checking")).toEqual([
    [200000, null, null],
    [250000, 50000, "+25.0%"],
    [300000, 50000, "+20.0%"],
  ]);
  // Not there in 2025: no zero, and no growth out of nothing.
  expect(of("Rainy day savings")).toEqual([
    [null, null, null],
    [100000, null, null],
    [150000, 50000, "+50.0%"],
  ]);
  // Owing less is a change for the better.
  expect(of("Made-up card")[2]).toEqual([-40000, 10000, "+20.0%"]);
  expect(of("Cash")).toEqual([
    [200000, null, null],
    [350000, 150000, "+75.0%"],
    [450000, 100000, "+28.6%"],
  ]);
  expect(of("Net worth").map((c) => c[0])).toEqual([200000, 300000, 410000]);
  // Every year adds up: the accounts are the net worth.
  years.forEach((_, i) => {
    const sum = lines.filter((l) => l.kind === "account").reduce((s, l) => s + (l.cells[i]!.cents ?? 0), 0);
    expect(sum).toBe(lines.find((l) => l.name === "Net worth")!.cells[i]!.cents!);
  });
});
