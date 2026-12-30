import { expect, test } from "bun:test";
import { averageOver, monthsKnown } from "./months";

const months = ["2026-09", "2026-10", "2026-11", "2026-12"];
const book = (...dates: string[]) => ({ today: "2026-12-27", transactions: dates.map((date) => ({ date, deletedAt: "" })) }) as never;

test("an average counts from the first purchase, not from before the budget began", () => {
  expect(monthsKnown(book("2026-12-05"), months)).toBe(1);
  expect(monthsKnown(book("2026-12-05", "2026-10-31"), months)).toBe(3);
  expect(monthsKnown(book("2025-01-01"), months)).toBe(4);
  expect(monthsKnown(book(), months)).toBe(1);
  expect([averageOver(12), averageOver(3), averageOver(1)]).toEqual(["last 12 months", "last 3 months", "this month only"]);
});
