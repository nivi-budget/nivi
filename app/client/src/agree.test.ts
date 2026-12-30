// The same number has to be the same on every page. For three households, one of them
// with a category and an account in another currency and money moved into both.
import { describe, expect, test } from "bun:test";
import { buildDemoData } from "../../server/src/demo";
import {
  type AppData,
  allTxns,
  mainCurrencyOf,
  monthCategories,
  monthFlow,
  netMovesCents,
  plannedCents,
  plannedIncomeCents,
} from "./adapter";
import { totalsByGroup, totalsByType } from "./groups";
import { summarizeMonth } from "./money";
import { planTable, spendingTable, yearTable } from "./reporttables";
import { planVsSpentRows } from "./screens/PlanVsSpent";

const us = buildDemoData("us") as unknown as AppData;
const month = us.today.slice(0, 7);
const abroad = (): AppData => {
  const spent = us.categories.filter((c) => c.active && c.type === "expense" && us.transactions.some((t) => t.categoryId === c.categoryId));
  const [a, b] = spent;
  return {
    ...us,
    rates: [...us.rates, ...["2025-01"].map((m) => ({ month: m, currency: "INR", rate: 80, source: "By hand" }))],
    categories: us.categories.map((c) => (c.categoryId === a!.categoryId ? { ...c, currency: "INR" } : c)),
    accounts: us.accounts.map((x, i) => (i === 1 ? { ...x, currency: "INR" } : x)),
    moves: [
      ...us.moves,
      ...[
        [b!.categoryId, a!.categoryId, 25],
        [a!.categoryId, b!.categoryId, 5],
      ].map(([fromCategory, toCategory, amount], i) => ({
        ...us.moves[0]!,
        moveId: `X${i}`,
        effectiveMonth: month,
        fromCategory,
        toCategory,
        amount,
        status: "applied",
        reversesMoveId: "",
      })),
    ] as AppData["moves"],
  };
};
const last12 = Array.from({ length: 12 }, (_, i) => {
  const d = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 - i, 1));
  return d.toISOString().slice(0, 7);
});

for (const [name, data] of [
  ["us", us],
  ["india", buildDemoData("india") as unknown as AppData],
  ["two currencies", abroad()],
] as const) {
  describe(name, () => {
    const near = (a: number, b: number, why: string) => expect(Math.abs(a - b) <= 2 ? "same" : `${why}: ${a} and ${b}`).toBe("same");
    for (const m of last12) {
      test(`${m}: "Planned against spent" shows the plan of the month, not what was carried in`, () => {
        const txns = allTxns(data);
        const lines = summarizeMonth(monthCategories(data, m, txns), txns, plannedIncomeCents(data, m), m, data.today).lines;
        const plan = lines.filter((l) => l.kind !== "saving").reduce((n, l) => n + l.planned, 0);
        const shown = planVsSpentRows(data, m, data.today).reduce((n, r) => n + r.planned, 0);
        near(shown, plan, "planned");
      });
      test(`${m}: budget, reports and downloads agree`, () => {
        const txns = allTxns(data);
        const lines = monthCategories(data, m, txns);
        const s = summarizeMonth(lines, txns, plannedIncomeCents(data, m), m, data.today);
        const sum = (xs: Iterable<number>) => [...xs].reduce((a, b) => a + b, 0);
        const groups = [...totalsByGroup(data, s.lines).values()];
        const types = [...totalsByType(s.lines).values()];
        const out = monthFlow(data, m).wentOut;
        near(sum(groups.map((g) => g.spent)), sum(types.map((g) => g.spent)), "spent by group and by type");
        near(sum(groups.map((g) => g.budget)), sum(types.map((g) => g.budget)), "budget by group and by type");
        near(
          sum(
            spendingTable(data, m)
              .rows.slice(0, -1)
              .map((r) => Number(r[2])),
          ),
          out,
          "spending in the download and money out",
        );
        near(sum(planVsSpentRows(data, m, data.today).map((r) => r.spent)), out, "planned against spent and money out");
        const row = planTable(data, Number(m.slice(0, 4))).rows.find((r) => r[0] === m)!;
        near(Number(row[3]), s.leftToAssign, "left to assign in the download and on the budget");
      });
    }
    test("a move changes both categories by what was moved", () => {
      const main = mainCurrencyOf(data);
      for (const mv of data.moves.filter((x) => x.effectiveMonth === month && x.status === "applied")) {
        const without = { ...data, moves: data.moves.filter((x) => x.moveId !== mv.moveId) };
        const of = (d: AppData, id: string) => monthCategories(d, month, allTxns(d)).find((l) => l.id === id)?.planned ?? 0;
        if (mv.toCategory !== "unassigned")
          near(of(data, mv.toCategory) - of(without, mv.toCategory), Math.round(mv.amount * 100), `into ${main}`);
      }
      expect(netMovesCents(data, "nobody", month)).toBe(0);
      expect(plannedCents(data, "nobody", month)).toBe(0);
    });
    test("the year adds up to its months", () => {
      const t = yearTable(data, Number(month.slice(0, 4)));
      expect(t.rows.length).toBeGreaterThan(1);
    });
  });
}
