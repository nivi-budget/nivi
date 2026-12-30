import { describe, expect, test } from "bun:test";
import { buildDemoData } from "../../server/src/demo";
import type { AppData } from "./adapter";
import { ruleFromSentence } from "./rulesentence";

const demo = buildDemoData("us") as unknown as AppData;
const cat = (name: string) => demo.categories.find((c) => c.name === name)!.categoryId;
const read = (s: string) => ruleFromSentence(s, demo);
const shop = (...values: string[]) => ({ kind: "merchant" as const, op: "contains" as const, values });

describe("a rule from a sentence", () => {
  const plain: [string, string[], string][] = [
    ["Put everything from Chipotle in Restaurants", ["Chipotle"], "Restaurants"],
    ["put chipotle under restaurants", ["chipotle"], "Restaurants"],
    ["Netflix is Subscriptions", ["Netflix"], "Subscriptions"],
    ["Always file Blue Bottle Coffee as Restaurants.", ["Blue Bottle Coffee"], "Restaurants"],
    ["When I shop at Trader Joe's, set Groceries", ["Trader Joe's"], "Groceries"],
    ["If the shop contains Costco then it goes to Groceries", ["Costco"], "Groceries"],
    ["hey can you please put all my Starbucks purchases into restaurants", ["Starbucks"], "Restaurants"],
    ["if it's from Whole Foods then groceries", ["Whole Foods"], "Groceries"],
    ["Whole Foods groceries", ["Whole Foods"], "Groceries"],
    ["I want Trader Joe's to be Groceries", ["Trader Joe's"], "Groceries"],
    ["Put AT&T in Phone", ["AT&T"], "Phone"],
    ["7-Eleven in groceries", ["7-Eleven"], "Groceries"],
    ["Anything at Best Buy goes to Household supplies", ["Best Buy"], "Household supplies"],
  ];
  for (const [said, shops, to] of plain)
    test(said, () => {
      const r = read(said);
      expect(r.conditions).toEqual([shop(...shops)]);
      expect(r.actions).toEqual([{ kind: "category", categoryId: cat(to) }]);
      expect(r.unused).toEqual([]);
    });
  test("'under' an amount is not 'under' a category", () => {
    const r = read("File Amazon under $25 under Household supplies");
    expect(r.conditions).toEqual([shop("Amazon"), { kind: "amount", op: "lt", cents: 2500, cents2: 0, pct: 0 }]);
    expect(r.actions).toEqual([{ kind: "category", categoryId: cat("Household supplies") }]);
  });
  test("two shops, an amount, a day and a label", () => {
    const r = read('Purchases from Uber and Lyft over $1,200.50 on weekends go to Travel and label it "trip"');
    expect(r.conditions).toEqual([
      shop("Uber", "Lyft"),
      { kind: "amount", op: "gt", cents: 120050, cents2: 0, pct: 0 },
      { kind: "weekday", days: [0, 6] },
    ]);
    expect(r.actions).toEqual([
      { kind: "category", categoryId: cat("Travel") },
      { kind: "labels", labels: ["trip"] },
    ]);
  });
  test("rupees in lakhs, between two amounts, days of the month", () => {
    expect(read("Anything over ₹2 lakh, ask me").conditions).toEqual([{ kind: "amount", op: "gt", cents: 20_000_000, cents2: 0, pct: 0 }]);
    expect(read("Corner Gym between 10 and 20 is Fitness").conditions).toContainEqual({
      kind: "amount",
      op: "between",
      cents: 1000,
      cents2: 2000,
      pct: 0,
    });
    expect(read("Rent Co from the 1st to the 5th goes to Rent").conditions).toContainEqual({ kind: "day_of_month", fromDay: 1, toDay: 5 });
  });
  test("other things to do", () => {
    expect(read("Leave Venmo out of the budget").actions).toEqual([]);
    expect(read("Don't count Venmo")).toEqual({ conditions: [shop("Venmo")], actions: [{ kind: "exclude" }], unused: [] });
    expect(read("Anything from Zelle is a transfer")).toEqual({ conditions: [shop("Zelle")], actions: [{ kind: "transfer" }], unused: [] });
  });
  test("an account of the household is not a shop", () => {
    const a = demo.accounts.find((x) => x.active)!;
    const r = read(`Put Target on my ${a.name} in Groceries`);
    expect(r.conditions).toEqual([shop("Target"), { kind: "account", op: "one_of", accountIds: [a.accountId], accountNames: [] }]);
  });
  test("a person, and a new name", () => {
    expect(read("When Sam spends at Costco it should be Groceries").conditions).toEqual([
      shop("Costco"),
      { kind: "owner", owners: ["Sam"] },
    ]);
    expect(read("Rename AMZN Mktp to Amazon")).toEqual({
      conditions: [shop("AMZN Mktp")],
      actions: [{ kind: "rename", newName: "Amazon" }],
      unused: [],
    });
  });
  test("without a category or a shop it says so by leaving them out", () => {
    expect(read("Chipotle").actions).toEqual([]);
    expect(read("").conditions).toEqual([]);
    expect(read("Put Chipotle in Moonbase").actions).toEqual([]);
  });
});
