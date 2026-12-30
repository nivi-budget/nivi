import { describe, expect, mock, test } from "bun:test";
import { makeHarness } from "./harness";

const appDir = process.env.LOCAL_APP_DIR!;
mock.module(`${appDir}/client/src/build.ts`, () => ({ VERSION: "1.0.0", BUILD: "", REPOSITORY: "" }));
const { allTxns, monthCategories } = await import(`${appDir}/client/src/adapter.ts`);
const { exampleName, examplePlanFor, linesFor, monthOfPlan } = await import(`${appDir}/client/src/exampleplan.ts`);
const { COUNTRY_CATEGORY_EXTRAS, defaultCategoriesFor } = await import(`${appDir}/client/src/groups.ts`);

// biome-ignore lint/suspicious/noExplicitAny: what the app answers, as a test reads it
type Any = any;
const drain = async (x: Any) => {
  for (let i = 0; i < 20; i++) {
    await x.run("drainWrites");
    if ((await x.run("getData")).sync.pending === 0) break;
  }
  return (await x.run("getData")).sync;
};
const start = async (more: object) => {
  const x: Any = await makeHarness(appDir);
  await x.run("createWorkbook", { name: "Made-up budget", ...more });
  return x;
};
const spending = (d: Any, month: string) =>
  monthCategories(d, month, allTxns(d))
    .filter((c: Any) => !["income", "transfer", "saving"].includes(c.kind))
    .reduce((s: number, c: Any) => s + c.planned, 0);

describe("U32. A new budget with an example plan", () => {
  for (const [country, currency] of [
    ["india", "INR"],
    ["united-states", "USD"],
    ["germany", "EUR"],
  ] as const)
    test(`${country}: the sheet holds what setup showed, this month and next year`, async () => {
      const x = await start({ country, currency, examplePlan: true });
      const d = await x.run("getData");
      const lines = linesFor(examplePlanFor(country, currency), null);
      const month = d.today.slice(0, 7);
      expect(d.settings).toMatchObject({ country, currency, example_plan: "yes" });
      // Twelfths are rounded a line at a time, so a few cents either way.
      expect(Math.abs(spending(d, month) / 100 - monthOfPlan(lines))).toBeLessThan(2);
      expect(Math.abs(spending(d, `${Number(month.slice(0, 4)) + 1}-02`) / 100 - monthOfPlan(lines))).toBeLessThan(2);
      for (const l of lines) {
        const c = d.categories.find((r: Any) => r.categoryId === l.id);
        expect([c?.name, Boolean(c?.active), c?.currency]).toEqual([exampleName(l.id, country), true, currency]);
        const items = d.items.filter((i: Any) => i.categoryId === l.id);
        expect(items.map((i: Any) => [i.name, i.amount, i.dueMonth ?? undefined])).toEqual(
          (l.items ?? []).map((i: Any) => [i.name, i.amount, i.due]),
        );
      }
      expect(d.transactions).toEqual([]);
    });

  test("example accounts are in net worth, and only the untouched ones are taken out (U48)", async () => {
    const x = await start({ country: "united-states", currency: "USD", examplePlan: true });
    let d = await x.run("getData");
    const worth = () => d.accounts.filter((a: Any) => a.active).reduce((s: number, a: Any) => s + a.currentBalance, 0);
    expect(worth()).toBe(315_000);
    expect(d.accounts.find((a: Any) => a.accountId === "example_start_home")).toMatchObject({
      name: "House",
      country: "United States",
      currency: "USD",
    });
    await x.run("bulkUpdateBalances", { asOf: d.today, entries: [{ accountId: "example_start_home", cents: 51_000_000 }] });
    expect((await x.run("removeExampleAccounts")).removed).toBe(7);
    expect((await drain(x)).items).toEqual([]);
    await x.run("refreshData");
    d = await x.run("getData");
    expect(d.accounts.filter((a: Any) => a.active).map((a: Any) => [a.name, a.currentBalance])).toEqual([["House", 510_000]]);
    await expect(x.run("removeExampleAccounts")).rejects.toThrow(/no example/);
  });

  test("festivals are set aside for through the year, and an item can be changed", async () => {
    const x = await start({ country: "india", currency: "INR", examplePlan: true });
    let d = await x.run("getData");
    const month = d.today.slice(0, 7);
    const line = (r: Any) => monthCategories(r, month, allTxns(r)).find((c: Any) => c.id === "festivals");
    expect(Math.abs(line(d).planned - 166_667)).toBeLessThan(2);
    const diwali = d.items.find((i: Any) => i.name === "Diwali");
    expect([diwali.period, diwali.dueMonth]).toEqual(["yearly", 10]);
    await x.run("setPlan", { categoryId: "groceries", month, cents: 1_800_000, scope: "onwards" });
    expect((await drain(x)).items).toEqual([]);
    await x.run("refreshData");
    d = await x.run("getData");
    expect(monthCategories(d, month, allTxns(d)).find((c: Any) => c.id === "groceries").planned).toBe(1_800_000);
  });

  test("an item that doesn't fit is deleted with all of its amount, and Undo brings it back", async () => {
    const x = await start({ country: "india", currency: "INR", examplePlan: true });
    const at = async (id: string) => {
      const d = await x.run("getData");
      const c = d.categories.find((r: Any) => r.categoryId === id);
      const line = monthCategories(d, d.today.slice(0, 7), allTxns(d)).find((r: Any) => r.id === id);
      return {
        year: c.yearlyAmount,
        month: line.planned / 100,
        items: d.items.filter((i: Any) => i.categoryId === id).map((i: Any) => i.name),
      };
    };
    const item = async (name: string) => (await x.run("getData")).items.find((i: Any) => i.name === name).itemId;
    const month = (await x.run("getData")).today.slice(0, 7);
    const holi = await x.run("removeItem", { itemId: await item("Holi"), month, scope: "onwards" });
    expect(await at("festivals")).toMatchObject({ year: 10_000, items: ["Diwali"] });
    await x.run("removeItem", { itemId: await item("Car cleaner"), month, scope: "onwards" });
    expect((await at("domestic_help")).month).toBe(6_000);
    expect((await drain(x)).items).toEqual([]);
    await x.run("refreshData");
    expect(await at("festivals")).toMatchObject({ year: 10_000, items: ["Diwali"] });
    expect((await at("domestic_help")).month).toBe(6_000);
    await x.run("undo", { actionId: holi.actionId });
    expect(await at("festivals")).toMatchObject({ year: 20_000 });
  });

  test("a yearly item that is changed or added counts in full, in any month", async () => {
    const x = await start({ country: "india", currency: "INR", examplePlan: true });
    const d = await x.run("getData");
    const month = d.today.slice(0, 7);
    const year = async () => (await x.run("getData")).categories.find((r: Any) => r.categoryId === "festivals").yearlyAmount;
    const diwali = d.items.find((i: Any) => i.name === "Diwali").itemId;
    const yearly = { categoryId: "festivals", period: "yearly", month, scope: "onwards" };
    await x.run("saveItem", { ...yearly, itemId: diwali, name: "Diwali", cents: 1_500_000, dueMonth: 10 });
    expect(await year()).toBe(25_000);
    await x.run("saveItem", { ...yearly, itemId: "", name: "Eid", cents: 500_000, dueMonth: 3 });
    expect(await year()).toBe(30_000);
  });

  test("without it there is no amount, but the country's own categories are there", async () => {
    const x = await start({ country: "india", currency: "INR" });
    const d = await x.run("getData");
    expect(spending(d, d.today.slice(0, 7))).toBe(0);
    expect(d.items).toEqual([]);
    expect(d.settings.example_plan).toBeUndefined();
    const names = d.categories.map((c: Any) => c.name);
    for (const c of defaultCategoriesFor("india")) expect(names).toContain(c.name);
    for (const c of COUNTRY_CATEGORY_EXTRAS.india) expect(d.categories.find((r: Any) => r.name === c.name).active).toBeFalsy();
  });
});

describe("U34. The first amount counts in the household's own currency", () => {
  const typed = async (x: Any) => {
    const month = (await x.run("getData")).today.slice(0, 7);
    await x.run("setPlan", { categoryId: "groceries", month, cents: 300_000, scope: "onwards" });
    const d = await x.run("getData");
    return monthCategories(d, month, allTxns(d)).find((c: Any) => c.id === "groceries").planned;
  };
  test("when the currency is said with the new sheet", async () => {
    expect(await typed(await start({ country: "india", currency: "INR" }))).toBe(300_000);
  });
  test("when it is said afterwards, also after a refresh", async () => {
    const x = await start({});
    await x.run("saveSetting", { key: "currency", value: "EUR" });
    expect((await drain(x)).items).toEqual([]);
    await x.run("refreshData");
    expect(await typed(x)).toBe(300_000);
  });
  test("amounts that somebody typed stay in the currency they were typed in", async () => {
    const x = await start({ country: "united-states", currency: "USD" });
    await typed(x);
    await x.run("saveSetting", { key: "currency", value: "EUR" });
    const d = await x.run("getData");
    expect(d.categories.find((c: Any) => c.categoryId === "groceries").currency).toBe("USD");
  });
});
