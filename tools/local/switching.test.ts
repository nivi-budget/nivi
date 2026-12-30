import { expect, mock, test } from "bun:test";
import { makeHarness } from "./harness";

const appDir = process.env.LOCAL_APP_DIR!;
mock.module(`${appDir}/client/src/build.ts`, () => ({ VERSION: "1.0.0", BUILD: "", REPOSITORY: "" }));

// biome-ignore lint/suspicious/noExplicitAny: what the app answers, as a test reads it
type Any = any;
const shops = (x: Any, book: number) =>
  [...x.sheets.books.values()][book].tabs.find((t: Any) => t.title === "Transactions").rows.map((r: Any) => String(r[4]));

test("U38: a change that waits is saved to the sheet it was made in, not to the one that comes next", async () => {
  const x: Any = await makeHarness(appDir);
  await x.run("createWorkbook", { name: "First" });
  await x.run("saveSetting", { key: "time_zone", value: "UTC" });
  await x.run("createManualAccount", {
    name: "Card",
    kind: "bank",
    country: "US",
    currency: "USD",
    cents: 5_000,
    asOf: "2026-12-01",
    showInBudget: true,
  });
  const accountId = (await x.run("getData")).accounts[0].accountId;
  await x.run("addTransaction", { date: "2026-12-04", merchant: "Last minute", amountCents: 250, direction: "spent", accountId });
  await x.run("createWorkbook", { name: "Second", replaceExisting: true });
  expect(shops(x, 0)).toContain("Last minute");
  expect(shops(x, 1)).not.toContain("Last minute");
  // And back again, with everything in it. Then the other way round.
  expect((await x.run("getData")).previousSheet).toBe("First");
  await x.run("goBackToSheet");
  let d = await x.run("getData");
  expect([d.workbookTitle, d.previousSheet, d.transactions.map((t: Any) => t.merchant)]).toEqual(["First", "Second", ["Last minute"]]);
  await x.run("goBackToSheet");
  d = await x.run("getData");
  expect([d.workbookTitle, d.previousSheet, d.transactions]).toEqual(["Second", "First", []]);
});

test("E28: the sheet before is named, also in a copy that never kept its name", async () => {
  const x: Any = await makeHarness(appDir);
  await x.run("createWorkbook", { name: "First" });
  x.sqlite.run("delete from app_state where key = 'connected_title'");
  await x.run("createWorkbook", { name: "Second", replaceExisting: true });
  expect((await x.run("getData")).previousSheet).toBe("First");
});

test("U38: while a change can't be saved the app stays with its sheet and says why", async () => {
  const x: Any = await makeHarness(appDir);
  await x.run("createWorkbook", { name: "First" });
  await expect(x.run("goBackToSheet")).rejects.toThrow("no sheet from before");
  await x.run("saveSetting", { key: "large_purchase", value: "300" });
  const call = x.sheets.call.bind(x.sheets);
  x.sheets.call = async (name: string, a: unknown) => {
    if (/update|append/i.test(name)) throw new Error("The sheet can't be reached.");
    return call(name, a);
  };
  await expect(x.run("createWorkbook", { name: "Second", replaceExisting: true })).rejects.toThrow("reached the sheet you use now");
  expect((await x.run("getData")).workbookTitle).toBe("First");
  await expect(x.run("goBackToSheet", {}, null)).rejects.toThrow(/private/i);
  // Once it can, the switch goes through.
  x.sheets.call = call;
  x.sqlite.run("update pending_writes set next_retry_at = 0");
  await x.run("createWorkbook", { name: "Second", replaceExisting: true });
  expect((await x.run("getData")).workbookTitle).toBe("Second");
});
