import { describe, expect, test } from "bun:test";
import { buildDemoData } from "../../server/src/demo";
import { type AppData, monthFlow } from "./adapter";
import { museRequest } from "./muse-help";
import { historyLines } from "./screens/BudgetHistory";
import { planVsSpentRows } from "./screens/PlanVsSpent";

for (const h of ["us", "india"] as const) {
  const data = buildDemoData(h) as unknown as AppData;
  const month = data.today.slice(0, 7);
  describe(`${h} household`, () => {
    test("planned against spent adds up to the month's spending", () => {
      const rows = planVsSpentRows(data, month, data.today);
      expect(rows.reduce((n, r) => n + r.spent, 0)).toBe(monthFlow(data, month).wentOut);
      expect(rows.length).toBeGreaterThan(3);
      // Spending in a group without a plan is over, as on the Budget page.
      const none = { ...data, planLines: [], categories: data.categories.map((c) => ({ ...c, baseMonthlyAmount: 0 })) };
      const bare = planVsSpentRows(none, month, data.today).filter((r) => r.planned === 0 && r.spent > 100);
      expect(bare.length).toBeGreaterThan(0);
      expect(bare.every((r) => r.over || r.id === "other")).toBe(true);
    });
    test("a budget's history is newest first and marks what was undone", () => {
      const cat = data.categories.find((c) => c.name === data.history[0]!.category)!;
      const lines = historyLines(data, cat.categoryId, () => "x");
      expect(lines.length).toBe(3);
      expect(lines.map((l) => l.at)).toEqual([...lines.map((l) => l.at)].sort().reverse());
      expect(lines.filter((l) => l.undone).length).toBe(1);
    });
  });
}

test("the message for Muse names one copy, holds nothing secret and says it only suggests", () => {
  const text = museRequest('"Budget - Test" (budget-test)');
  expect(text).toContain('one copy of the app only: "Budget - Test" (budget-test)');
  expect(text).not.toMatch(/\bpass\b|\bkey\b/i);
  expect(text).toContain("You only suggest");
});
