// A budget made in one currency whose household changes to another: the plan goes along, with one Undo.
import { beforeEach, expect, test } from "bun:test";
import type { makeHarness } from "./harness";
import { drain, household } from "./storm";

const appDir = process.env.LOCAL_APP_DIR!;
// biome-ignore lint/suspicious/noExplicitAny: what the app answers, as a test reads it
type Any = any;
let me: Awaited<ReturnType<typeof makeHarness>>;
let month = "";
let gifts = "";
let groceries = "";

const data = (): Promise<Any> => me.run("getData");
const landed = async () => {
  expect((await drain(me)).items.map((w: Any) => [w.label, w.error])).toEqual([]);
  await me.run("refreshData");
};
const plan = (d: Any, id: string) => {
  const l = d.planLines.find((p: Any) => p.categoryId === id && p.month === month);
  return l.override ?? l.monthly;
};
const addItem = (categoryId: string, name: string, cents: number, currency = "") =>
  me.run("saveItem", { itemId: "", categoryId, name, cents, period: "monthly", month, scope: "onwards", currency });

beforeEach(async () => {
  ({ me } = await household(appDir));
  const d = await data();
  month = d.today.slice(0, 7);
  [gifts, groceries] = ["Restaurants", "Groceries"].map((n) => d.categories.find((c: Any) => c.name === n).categoryId) as [string, string];
  await me.run("saveRate", { month, currency: "INR", rate: 90 });
  await me.run("setPlan", { categoryId: gifts, month, cents: 10_000, scope: "onwards" });
  await me.run("setPlan", { categoryId: groceries, month, cents: 50_000, scope: "month" });
  await addItem(gifts, "Birthdays", 4_000);
  await landed();
});

test("the whole plan is worth the same in the new currency, in the app and in the sheet, and one Undo takes it back", async () => {
  await me.run("moveBudget", { month, moves: [{ from: groceries, to: gifts, cents: 1_000 }] });
  const before = await data();
  await me.run("saveSetting", { key: "currency", value: "INR" });
  const { actionId } = await me.run("planInCurrency", { from: "USD", to: "INR", moves: true });
  for (const when of ["at once", "from the sheet"]) {
    if (when === "from the sheet") await landed();
    const d = await data();
    expect([when, plan(d, gifts), plan(d, groceries)]).toEqual([when, plan(before, gifts) * 90, plan(before, groceries) * 90]);
    expect(d.categories.filter((c: Any) => c.currency !== "INR")).toEqual([]);
    expect(d.items.map((i: Any) => [i.name, i.amount, i.currency])).toEqual([["Birthdays", 3_600, "INR"]]);
    expect(d.moves.map((m: Any) => m.amount)).toEqual(before.moves.map((m: Any) => m.amount * 90));
    expect(d.history.map((h: Any) => h.after ?? 0)).toEqual(before.history.map((h: Any) => (h.after ?? 0) * 90));
  }
  await me.run("undo", { actionId });
  await landed();
  const back = await data();
  expect([plan(back, gifts), plan(back, groceries), back.items[0].amount]).toEqual([plan(before, gifts), plan(before, groceries), 40]);
});

test("one category alone, and nothing without a rate", async () => {
  await me.run("planInCurrency", { from: "USD", to: "INR", categoryId: gifts });
  await landed();
  const d = await data();
  expect([plan(d, gifts), plan(d, groceries)]).toEqual([9_000, 500]);
  expect(me.run("planInCurrency", { from: "USD", to: "THB" })).rejects.toThrow("no exchange rate");
  expect(me.run("planInCurrency", { from: "EUR", to: "INR" })).rejects.toThrow("Nothing is planned in EUR");
});

test("an item in rupees moves a category in dollars by what it is worth", async () => {
  // Birthdays has 40 of the 100; 9,000 rupees are 100 dollars, 40 more than what is free.
  await addItem(gifts, "Winter", 900_000, "INR");
  await landed();
  expect(plan(await data(), gifts)).toBe(140);
});
