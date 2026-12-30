import { expect, test } from "bun:test";
import { annualInfoFor } from "./adapter";
import { exchange, planMonth } from "./rates";

const rates = [
  { month: "2026-12", currency: "INR", rate: 90 },
  { month: "2027-02", currency: "INR", rate: 91 },
  { month: "2027-02", currency: "EUR", rate: 0.9 },
];

test("E29: a plan from before the first rate uses the first one; what was spent never does", () => {
  expect(planMonth(rates, "USD", "INR", "2026-01")).toBe("2026-12");
  expect(planMonth(rates, "USD", "INR", "2027-01")).toBe("2027-01");
  expect(planMonth(rates, "EUR", "INR", "2026-01")).toBe("2027-02");
  expect(planMonth(rates, "USD", "USD", "2026-01")).toBe("2026-01");
  // No rate at all: still no price.
  expect(exchange(rates, 1, "GBP", "INR", planMonth(rates, "GBP", "INR", "2026-01"))).toBeNull();
  expect(exchange(rates, 100, "USD", "INR", "2026-01")).toBeNull();
});

test("E29: gifts of $1,200 a year, in a rupee budget begun in December, are not nothing", () => {
  const cat = { categoryId: "gifts", annualType: "through", yearlyAmount: 1200, currency: "USD", entryBasis: "year" };
  const data = { settings: { currency: "INR" }, rates, categories: [cat], planLines: [] };
  // biome-ignore lint/suspicious/noExplicitAny: only the fields that count here
  expect(annualInfoFor(data as any, cat as any, "2026")?.yearlyCents).toBe(1200 * 90 * 100);
});
