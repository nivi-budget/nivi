import { describe, expect, test } from "bun:test";
import { exampleName, examplePlanFor, isExampleAccount, linesFor, monthOfPlan, thingAccountId, thingsFor, worthOf } from "./exampleplan";
import { applyItemRemove, changeFrom, type Item, itemsYearlyTotalCents } from "./items";

const PLANS = [
  ["india", "INR", 124_183],
  ["united-states", "USD", 6_365],
  ["germany", "EUR", 4_357],
] as const;

describe("U32. The example plans", () => {
  test("a car and children are in unless somebody says no", () => {
    for (const [country, currency] of PLANS) {
      const ids = linesFor(examplePlanFor(country, currency)!, { home: null, car: null, kids: null }).map((l) => l.id);
      for (const id of ["car_payment", "car_insurance", "car_maintenance", "gas_and_charging", "extracurricular"])
        expect(ids).toContain(id);
    }
  });
  test("each country gets the one in its currency, and never converted amounts", () => {
    for (const [country, currency] of PLANS) expect(examplePlanFor(country, currency)).not.toBeNull();
    expect(examplePlanFor("india", "USD")).toBeNull();
    expect(examplePlanFor("japan", "JPY")).toBeNull();
    expect(examplePlanFor("switzerland", "CHF")).toBeNull();
  });
  test("what a month costs", () => {
    for (const [country, currency, month] of PLANS) expect(monthOfPlan(linesFor(examplePlanFor(country, currency)!, null))).toBe(month);
  });
  test("items never add up to more than their category, whatever is answered", () => {
    for (const [country, currency] of PLANS)
      for (const home of ["rent", "own"] as const)
        for (const car of [true, false])
          for (const kids of [true, false])
            for (const l of linesFor(examplePlanFor(country, currency)!, { home, car, kids })) {
              const items = (l.items ?? []).reduce((s, i) => s + i.amount, 0);
              expect(`${country} ${l.id} ${items <= (l.month ?? l.year ?? 0)}`).toBe(`${country} ${l.id} true`);
              expect(exampleName(l.id, country)).not.toBe(l.id);
            }
  });
  test("no car: no petrol, and nobody to clean it; no children: no school; an owner pays the society", () => {
    const ids = (a: Parameters<typeof linesFor>[1]) => linesFor(examplePlanFor("india", "INR")!, a);
    const none = ids({ home: "rent", car: false, kids: false });
    expect(none.map((l) => l.id)).not.toContain("gas_and_charging");
    expect(none.map((l) => l.id)).not.toContain("school");
    expect(none.map((l) => l.id)).not.toContain("society_maintenance");
    const help = none.find((l) => l.id === "domestic_help")!;
    expect([help.month, help.items!.map((i) => i.name)]).toEqual([6_000, ["House help", "Cook"]]);
    expect(ids({ home: "own", car: null, kids: null }).map((l) => l.id)).toContain("society_maintenance");
  });
  test("India says Petrol", () => {
    expect(exampleName("gas_and_charging", "india")).toBe("Petrol");
    expect(exampleName("car_payment", "india")).toBe("Car EMI");
    expect(exampleName("gas_and_charging", "united-states")).toBe("Gas and charging");
  });
});

describe("B15. A list in a category planned by the year belongs to the whole year", () => {
  const item: Item = {
    itemId: "a",
    categoryId: "festivals",
    name: "Diwali",
    amountCents: 1_000_000,
    period: "yearly",
    dueMonth: 10,
    firstMonth: "2026-01",
    lastMonth: "",
  };
  const total = (items: Item[]) => itemsYearlyTotalCents(items, "festivals", "2026");
  test("taken out in December, all of it goes; last year keeps it", () => {
    expect(changeFrom(true, "2026-12", "month")).toEqual({ month: "2026-01", scope: "onwards" });
    expect(changeFrom(false, "2026-12", "month")).toEqual({ month: "2026-12", scope: "month" });
    const old = { ...item, firstMonth: "2025-01" };
    const after = applyItemRemove([old], { itemId: "a", ...changeFrom(true, "2026-12", "onwards") });
    expect([total(after), itemsYearlyTotalCents(after, "festivals", "2025")]).toEqual([0, 1_000_000]);
    expect(applyItemRemove([item], { itemId: "a", ...changeFrom(true, "2026-12", "onwards") })).toEqual([]);
    expect(applyItemRemove([item], { itemId: "nobody", month: "2026-12", scope: "onwards" })).toEqual([item]);
  });
  test("one month can leave out an item of a monthly category, at the start, in between and at the end", () => {
    const at = (month: string, lastMonth = "") => applyItemRemove([{ ...item, lastMonth }], { itemId: "a", month, scope: "month" });
    expect(at("2026-01").map((i) => [i.firstMonth, i.lastMonth])).toEqual([["2026-02", ""]]);
    expect(at("2026-06").map((i) => [i.firstMonth, i.lastMonth])).toEqual([
      ["2026-01", "2026-05"],
      ["2026-07", ""],
    ]);
    expect(at("2026-06", "2026-06").map((i) => [i.firstMonth, i.lastMonth])).toEqual([["2026-01", "2026-05"]]);
    expect(at("2026-01", "2026-01")).toEqual([]);
    expect(at("2026-08", "2026-06")).toHaveLength(1);
  });
});

describe("U48. Example accounts and things", () => {
  const none = { home: null, car: null, kids: null };
  test("what they are worth together", () => {
    const worth = (c: string, m: string) => worthOf(thingsFor(examplePlanFor(c, m)!, none));
    expect([worth("india", "INR"), worth("united-states", "USD"), worth("germany", "EUR")]).toEqual([8_900_000, 315_000, 196_000]);
  });
  test("no house or mortgage for somebody who rents, no car without one", () => {
    const names = (c: string, m: string) => thingsFor(examplePlanFor(c, m)!, { ...none, home: "rent", car: false }).map((t) => t.id);
    expect(names("united-states", "USD")).toEqual(["checking", "savings", "workplace", "ira", "fund_1"]);
    expect(names("india", "INR")).toEqual(["savings", "fund_1", "fund_2", "fund_3", "gold"]);
  });
  test("one with another value or name is no example any more", () => {
    const t = thingsFor(examplePlanFor("united-states", "USD")!, none).find((x) => x.id === "mortgage")!;
    const a = { accountId: thingAccountId(t), name: t.name, currentBalance: -t.amount, active: 1 };
    expect(isExampleAccount(a)).toBe(true);
    expect(isExampleAccount({ ...a, currentBalance: -1 })).toBe(false);
    expect(isExampleAccount({ ...a, name: "Our mortgage" })).toBe(false);
    expect(isExampleAccount({ ...a, active: 0 })).toBe(false);
    expect(isExampleAccount({ ...a, accountId: "ACCT_1" })).toBe(false);
  });
});
