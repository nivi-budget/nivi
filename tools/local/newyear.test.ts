// The turn of the year: the budget goes on, with December's amounts.
import { afterAll, expect, setSystemTime, test } from "bun:test";
import { makeHarness } from "./harness";
import { drain } from "./storm";

const appDir = process.env.LOCAL_APP_DIR!;
afterAll(() => {
  setSystemTime();
});

test("a new year goes on with December's amounts, and what was for one month stays behind", async () => {
  setSystemTime(new Date("2026-12-30T18:00:00Z"));
  // biome-ignore lint/suspicious/noExplicitAny: what the app answers, as a test reads it
  const x: any = await makeHarness(appDir);
  await x.run("createWorkbook", { name: "Year", country: "united-states", currency: "USD" });
  const id = async (name: string) => (await x.run("getData")).categories.find((c: { name: string }) => c.name === name).categoryId;
  const [food, rent, save] = [await id("Groceries"), await id("Rent or mortgage"), await id("Retirement")];
  await x.run("setPlan", { categoryId: rent, month: "2026-12", cents: 145_000, scope: "onwards" });
  await x.run("setPlan", { categoryId: food, month: "2026-12", cents: 40_000, scope: "onwards" });
  await x.run("setPlan", { categoryId: food, month: "2026-12", cents: 55_000, scope: "month" });
  // Saving has a line in a new budget too.
  await x.run("setPlan", { categoryId: save, month: "2026-12", cents: 20_000, scope: "onwards" });
  await drain(x);

  setSystemTime(new Date("2027-01-01T18:00:00Z"));
  const plan = async (c: string, m: string) => {
    const l = (await x.run("getData")).planLines.find((p: { categoryId: string; month: string }) => p.categoryId === c && p.month === m);
    return l && (l.override ?? l.monthly);
  };
  await x.run("startNextYear", { year: 2026 });
  const seen = async () => Promise.all([rent, food, save].flatMap((c) => [plan(c, "2027-01"), plan(c, "2027-07"), plan(c, "2027-12")]));
  const want = [1450, 1450, 1450, 400, 400, 400, 200, 200, 200];
  expect(await seen()).toEqual(want);
  expect((await drain(x)).failed).toBe(0);
  await x.run("refreshData");
  expect(await seen()).toEqual(want);
  expect(await plan(food, "2026-12")).toBe(550);
});

test("an amount for next year starts that year; a second person finds it there", async () => {
  setSystemTime(new Date("2026-12-30T18:00:00Z"));
  // biome-ignore lint/suspicious/noExplicitAny: what the app answers, as a test reads it
  const x: any = await makeHarness(appDir);
  await x.run("createWorkbook", { name: "Year", country: "india", currency: "INR" });
  // biome-ignore lint/suspicious/noExplicitAny: what the app answers, as a test reads it
  const y: any = await makeHarness(appDir, { source: "local", isOwner: true }, x.sheets);
  await y.run("saveDeploymentConfig", { workbook: `https://docs.google.com/spreadsheets/d/${[...x.sheets.books.keys()][0]}/edit` });
  const food = (await x.run("getData")).categories.find((c: { name: string }) => c.name === "Groceries").categoryId;
  await x.run("setPlan", { categoryId: food, month: "2027-02", cents: 900_000, scope: "month" });
  await drain(x);
  const of = async (h: typeof x, m: string) =>
    (await h.run("getData")).planLines.find((p: { categoryId: string; month: string }) => p.categoryId === food && p.month === m)?.override;
  expect(await of(x, "2027-02")).toBe(9000);
  // The other copy doesn't know of the new year yet.
  await y.run("setPlan", { categoryId: food, month: "2027-03", cents: 800_000, scope: "month" });
  await drain(y);
  await x.run("refreshData");
  expect([await of(x, "2027-02"), await of(x, "2027-03"), await of(y, "2027-02")]).toEqual([9000, 8000, 9000]);
  const log = (await x.run("getData")).actionLog.map((l: { summary: string }) => l.summary).join(" ");
  expect(log).toContain("₹9,000");
  expect(log).not.toContain("$");
});
