import { expect, test } from "bun:test";
import { houseIdea, monthlyFor } from "./goalideas";

test("G7: a house down payment in five years, by currency", () => {
  expect(houseIdea("USD", "2026-12-28")).toEqual({
    name: "House down payment",
    targetCents: 100_000_00,
    date: "2031-12-28",
    monthlyCents: 1_670_00,
  });
  expect(houseIdea("INR", "2026-12-28")).toMatchObject({ targetCents: 20_00_000_00, monthlyCents: 33_400_00 });
  expect(houseIdea("EUR", "2028-02-29")).toMatchObject({ targetCents: 40_000_00, monthlyCents: 670_00, date: "2033-02-28" });
  for (const c of ["USD", "INR", "EUR"]) {
    const g = houseIdea(c, "2026-12-28")!;
    expect(g.monthlyCents * 60).toBeGreaterThanOrEqual(g.targetCents);
    expect(g.monthlyCents * 59).toBeLessThan(g.targetCents);
  }
});

test("a currency without a figure of its own offers none", () => {
  expect(houseIdea("JPY", "2026-12-28")).toBeNull();
});

test("G8: a new goal says what it takes each month, never too little", () => {
  expect(monthlyFor(40_000_00, "2028-12-15", "2026-12-29")).toBe(1_667_00);
  expect(monthlyFor(40_000_00, "2028-12-15", "2026-12-29") * 24).toBeGreaterThanOrEqual(40_000_00);
  expect(monthlyFor(1_200_00, "2027-01-02", "2026-12-29")).toBe(1_200_00);
  for (const [cents, date] of [
    [0, "2028-12-15"],
    [100_00, ""],
    [100_00, "2026-12-31"],
    [100_00, "2026-01-01"],
  ] as const)
    expect(monthlyFor(cents, date, "2026-12-29")).toBe(0);
});
