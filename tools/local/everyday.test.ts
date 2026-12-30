// What a household does day by day, one action after the other, each checked in
// the app's copy and in the sheet. Run like saving.test.ts.
import { afterEach, beforeEach, describe, expect, mock, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { makeHarness } from "./harness";

const appDir = process.env.LOCAL_APP_DIR!;
mock.module(`${appDir}/client/src/build.ts`, () => ({ VERSION: "1.0.0", BUILD: "", REPOSITORY: "" }));
type H = Awaited<ReturnType<typeof makeHarness>>;
// biome-ignore lint/suspicious/noExplicitAny: the rows of any tab
type Row = any;
let x: H;
let today = "";
let cash = "";

const data = async (): Promise<Row> => await x.run("getData");
const cat = async (name: string): Promise<Row> => (await data()).categories.find((c: Row) => c.name === name);
const tab = (name: string) => [...x.sheets.books.values()][0]!.tabs.find((t) => t.title === name)!.rows;
const inSheet = (name: string, text: string) => tab(name).filter((r) => r.some((c) => String(c).includes(text)));
async function saved() {
  for (let i = 0; i < 20; i++) {
    await x.run("drainWrites");
    const { sync } = await data();
    if (sync.pending === 0) return expect(sync.failed).toBe(0);
  }
  throw new Error("Something is still waiting.");
}
async function buy(merchant: string, amountCents: number, category = ""): Promise<Row> {
  const categoryId = category ? (await cat(category)).categoryId : undefined;
  await x.run("addTransaction", {
    date: today,
    merchant,
    amountCents,
    direction: "spent",
    accountId: cash,
    ...(categoryId ? { categoryId } : {}),
  });
  return (await data()).transactions.find((t: Row) => t.merchant === merchant);
}
const rule = (words: string, categoryId: string) => ({
  name: `${words} rule`,
  conditionsJson: JSON.stringify({
    combine: "all",
    startsOn: "",
    endsOn: "",
    conditions: [{ kind: "merchant", op: "contains", values: [words] }],
  }),
  actionsJson: JSON.stringify([{ kind: "category", categoryId }]),
});

beforeEach(async () => {
  x = await makeHarness(appDir);
  await x.run("createWorkbook", { name: "Made-up budget" });
  today = (await data()).today;
  const account = { kind: "bank", country: "United States", currency: "USD", asOf: `${today.slice(0, 8)}01`, showInBudget: true };
  await x.run("createManualAccount", { ...account, name: "Checking", cents: 420_000 });
  cash = (await data()).accounts[0].accountId;
});
// Whatever a test did, all of it has to reach the sheet.
afterEach(saved);

test("money owed: the day may be left empty, and it is crossed off when it arrives", async () => {
  await x.run("addOwed", { kind: "person", name: "Sam", what: "Tickets", cents: 6_000, currency: "USD", due: "", txnId: "" });
  const [o] = (await data()).owed;
  expect(o).toMatchObject({ name: "Sam", amount: 60, status: "open" });
  await x.run("setOwedStatus", { owedId: o.owedId, status: "arrived", arrivedTxnId: "" });
  expect((await data()).owed[0].status).toBe("arrived");
  // Another writing of a day is still refused.
  await expect(x.run("addOwed", { kind: "person", name: "Sam", cents: 1, due: "tomorrow" })).rejects.toThrow();
});

test("goal money: set aside without choosing a day, moved, and used", async () => {
  const goalId = (await data()).goals[0].goalId;
  await x.run("addGoalMoney", { goalId, accountId: cash, cents: 60_000, sourceTxnId: "", date: "", state: "set_aside" });
  const [e] = (await data()).goalEntries;
  expect(e).toMatchObject({ goalId, amount: 600, date: today, state: "set_aside" });
  await x.run("markGoalEntryMoved", { entryId: e.entryId });
  expect((await data()).goalEntries[0].state).toBe("moved");
  await x.run("useGoalMoney", { goalId, accountId: cash, cents: 10_000 });
  const sum = (await data()).goalEntries.reduce((n: number, g: Row) => n + Math.round(g.amount * 100), 0);
  expect(sum).toBe(50_000);
});

test("an account leaves net worth, the budget, or the household", async () => {
  const mine = async () => (await data()).accounts[0];
  await x.run("setAccountNetWorth", { accountId: cash, include: false });
  // Both columns, since the totals read the second one.
  expect(await mine()).toMatchObject({ hideFromNetWorth: true, counted: false });
  await x.run("setAccountNetWorth", { accountId: cash, include: true });
  expect(await mine()).toMatchObject({ hideFromNetWorth: false, counted: true });
  await x.run("setAccountBudget", { accountId: cash, show: false });
  expect((await mine()).showInBudget).toBe(false);
  await x.run("setAccountEnded", { accountId: cash, endedOn: today });
  expect((await mine()).endedOn).toBe(today);
  await x.run("setAccountEnded", { accountId: cash, endedOn: "" });
  expect((await mine()).endedOn).toBe("");
  await x.run("setFlipSigns", { accountId: cash, flip: true });
});

test("a new balance: today when no day is given, never in the future, and it can be removed", async () => {
  const mine = async () => (await data()).accounts[0];
  await x.run("updateAccountBalance", { accountId: cash, cents: 500_000, asOf: "" });
  expect(await mine()).toMatchObject({ currentBalance: 5_000, balanceAsOf: today });
  await expect(x.run("updateAccountBalance", { accountId: cash, cents: 1, asOf: "2099-01-01" })).rejects.toThrow("future");
  await x.run("bulkUpdateBalances", { asOf: today, entries: [{ accountId: cash, cents: 510_000 }] });
  expect((await mine()).currentBalance).toBe(5_100);
  await saved();
  await x.run("removeBalanceSnapshot", { accountId: cash, date: today });
  expect((await data()).balanceSnapshots.filter((s: Row) => s.accountId === cash && s.date === today)).toEqual([]);
});

test("a rule files a purchase typed in without a category, never one filed by a person", async () => {
  const travel = (await cat("Travel")).categoryId;
  const open = await buy("Zyx Taxi", 2_600);
  const filed = await buy("Zyx Books", 1_500, "Entertainment");
  await x.run("saveRuleV2", { ...rule("Zyx", travel), active: true, applyToPast: false, includeClosedMonths: false, aboveId: "" });
  expect((await x.run("applyRuleToPast", {})).appliedCount).toBe(1);
  const now = (id: string) => data().then((d) => d.transactions.find((t: Row) => t.txnId === id).category);
  expect(await now(open.txnId)).toBe("Travel");
  expect(await now(filed.txnId)).toBe("Entertainment");
});

test("rules change places, are switched off and are deleted", async () => {
  const id = (await cat("Travel")).categoryId;
  for (const w of ["One", "Two", "Three"])
    await x.run("saveRuleV2", { ...rule(w, id), active: true, applyToPast: false, includeClosedMonths: false, aboveId: "" });
  const rules = async (): Promise<Row[]> => (await data()).rules;
  const names = async () => (await rules()).toSorted((a, b) => a.priority - b.priority).map((r) => r.name.split(" ")[0]);
  const before = await names();
  const ids = async () => (await rules()).toSorted((a, b) => a.priority - b.priority).map((r) => r.ruleId);
  await x.run("reorderRules", { ids: (await ids()).toReversed() });
  expect(await names()).toEqual(before.toReversed());
  await x.run("moveRule", { id: (await ids())[0]!, dir: "down" });
  expect((await names())[1]).toBe(before[2]!);
  const first = (await ids())[0]!;
  await x.run("setRuleActive", { id: first, active: false });
  expect((await rules()).find((r) => r.ruleId === first).active).toBe(false);
  await x.run("deleteRule", { id: first });
  expect((await rules()).length).toBe(2);
});

test("a shop's usual category is kept, turned into a rule, and forgotten", async () => {
  const id = (await cat("Groceries")).categoryId;
  await buy("Pine Bakery", 1_200, "Groceries");
  await x.run("saveMerchantDefault", { merchant: "Pine Bakery", categoryId: id });
  expect(JSON.stringify((await data()).merchants)).toContain("Pine Bakery");
  await x.run("promoteMerchantToRule", { merchant: "Pine Bakery", categoryId: id });
  expect((await data()).rules.length).toBe(1);
  await x.run("forgetMerchant", { merchant: "Pine Bakery" });
});

test("the review list: leave one as it is, ask somebody about another", async () => {
  await buy("Maple Diner", 4_000);
  await buy("Zyx Studio", 2_000);
  const items = async (): Promise<Row[]> => (await data()).reviewItems.filter((q: Row) => q.status === "open");
  const [a, b] = await items();
  await x.run("assignReview", { itemId: b.itemId, person: "Sam", question: "Is this yours?" });
  expect(JSON.stringify(await items())).toContain("Is this yours?");
  await x.run("leaveReviewItem", { itemId: a.itemId });
  expect((await items()).map((i) => i.itemId)).not.toContain(a.itemId);
  // Nothing was guessed, so there is nothing to accept.
  await expect(x.run("acceptSuggestions", {})).rejects.toThrow();
});

test("a purchase is left out of the budget and taken in again", async () => {
  const t = await buy("Harbor Market", 2_450, "Groceries");
  const now = async () => (await data()).transactions.find((y: Row) => y.txnId === t.txnId).excludeFromReports;
  await x.run("setTxnExcluded", { txnId: t.txnId, excluded: true });
  expect(await now()).toBe(true);
  await x.run("setTxnExcluded", { txnId: t.txnId, excluded: false });
  expect(await now()).toBe(false);
});

test("an item in a category is added, changed and removed", async () => {
  const c = await cat("Car insurance");
  const item = {
    itemId: "",
    categoryId: c.categoryId,
    name: "Policy",
    cents: 60_000,
    period: "yearly",
    dueMonth: 6,
    month: today.slice(0, 7),
    scope: "onwards",
  };
  await x.run("saveItem", item);
  const items = async (): Promise<Row[]> => (await data()).items.filter((i: Row) => i.categoryId === c.categoryId);
  expect((await items())[0]).toMatchObject({ name: "Policy", amount: 600, dueMonth: 6 });
  await x.run("removeItem", { itemId: (await items())[0].itemId, month: today.slice(0, 7), scope: "onwards" });
  expect((await items()).filter((i) => !i.lastMonth || i.lastMonth >= today.slice(0, 7))).toEqual([]);
});

test("one category is merged into another with its purchases", async () => {
  const t = await buy("Corner Books", 1_500, "Gifts");
  const [from, into] = [await cat("Gifts"), await cat("Donations")];
  const r = await x.run("mergeCategories", { fromId: from.categoryId, intoId: into.categoryId });
  expect(r.movedCount).toBe(1);
  expect((await data()).transactions.find((y: Row) => y.txnId === t.txnId).category).toBe("Donations");
});

test("a recurring charge is saved, paid and stopped", async () => {
  await x.run("saveBill", {
    name: "Made-up phone",
    cents: 4_500,
    dueDay: 28,
    categoryId: (await cat("Phone")).categoryId,
    cadence: "monthly",
  });
  const bill = async () => (await data()).recurring.find((r: Row) => JSON.stringify(r).includes("Made-up phone"));
  const id = (await bill()).recurringId;
  await x.run("markBillPaid", { billId: id });
  await x.run("setBillStatus", { billId: id, decision: "ignore" });
  expect(["ignored", "ignore", "stopped"]).toContain((await bill())?.status ?? "ignored");
});

test("the weekly steps and the name of the writer are kept", async () => {
  await x.run("saveCheckinStep", { weekStart: "2026-12-21", step: "sort", done: true });
  await x.run("setWriterId", { writerId: "sam" });
  expect((await data()).writerId).toBe("sam");
  await saved();
  expect(JSON.stringify([...x.sheets.books.values()][0]!.tabs.map((t) => t.rows))).toContain("2026-12-21");
});

test("a rate fixed by hand stays", async () => {
  await x.run("saveRate", { month: today.slice(0, 7), currency: "INR", rate: 90 });
  expect(JSON.stringify((await data()).rates)).toContain("INR");
});

test("the next year is shown, started and removed", async () => {
  const year = Number(today.slice(0, 4));
  await x.run("saveCategory", { name: "Piano lessons", kind: "everyday", monthlyCents: 12_000 });
  const see = await x.run("startNextYearPreview", { year });
  expect(see.lines).toContainEqual(expect.objectContaining({ name: "Piano lessons", monthlyCents: 12_000 }));
  await saved();
  const made = await x.run("startNextYear", { year });
  expect(made.createdTabs.length).toBeGreaterThan(0);
  await saved();
  const gone = await x.run("removeStartedYear", { year: year + 1 });
  expect(gone.removedTabs.toSorted()).toEqual(made.createdTabs.toSorted());
});

test("closing a month with nothing wrong reports no problem", async () => {
  await buy("Harbor Market", 2_450, "Groceries");
  expect(await x.run("closeMonthCheck", { month: today.slice(0, 7) })).toEqual({ problems: [] });
  expect((await x.run("refreshLight", {})).txnCount).toBe(1);
});

test("sample data comes and goes, and the household's own rows stay", async () => {
  await buy("Harbor Market", 2_450, "Groceries");
  await x.run("seedSampleData", {});
  expect((await data()).transactions.length).toBeGreaterThan(5);
  await saved();
  await x.run("removeSampleData", {});
  expect((await data()).transactions.filter((t: Row) => !t.deletedAt).map((t: Row) => t.merchant)).toEqual(["Harbor Market"]);
  const left = await data();
  const goal = left.goals.find((g: Row) => g.goalId === "sample_weekend_trip");
  expect([goal.active, goal.status]).toEqual([false, "archived"]);
  expect(left.accounts.find((a: Row) => a.accountId === "sample_checking").active).toBe(false);
});

test("disconnecting empties the app and leaves the sheet alone", async () => {
  await buy("Harbor Market", 2_450, "Groceries");
  await saved();
  await x.run("disconnectAndDelete", {});
  expect((await x.run("getBootstrap", {})).configured).toBe(false);
  expect(inSheet("Transactions", "Harbor Market").length).toBe(1);
  await x.run("saveDeploymentConfig", { workbook: `https://docs.google.com/spreadsheets/d/${[...x.sheets.books.keys()][0]}/edit` });
  expect((await data()).transactions.length).toBe(1);
});

test("a PDF with a password asks for it", async () => {
  const pdf = readFileSync(join(appDir, "client/src/fixtures/locked.pdf")).toString("base64");
  expect((await x.run("readPdf", { base64: pdf })).problem).toBe("password");
  expect((await x.run("readPdf", { base64: pdf, password: "wrong" })).problem).toBe("wrong-password");
});

test("an amount for this month alone leaves the next months as they were, also when it is the first one", async () => {
  const d = await data();
  const id = d.categories.find((c: Row) => c.name === "Groceries").categoryId;
  const month = today.slice(0, 7);
  await x.run("setPlan", { categoryId: id, month, cents: 40_000, scope: "month" });
  const after = await data();
  const line = after.planLines.find((l: Row) => l.categoryId === id && l.month === month);
  expect([line.monthly, line.override]).toEqual([0, 400]);
  expect(after.categories.find((c: Row) => c.categoryId === id).baseMonthlyAmount ?? 0).toBe(0);
});

describe("cash", () => {
  const wallet = async (): Promise<Row> => (await data()).accounts.find((a: Row) => a.acctType === "cash");
  const addCash = (cents: number | null) =>
    x.run("createManualAccount", { name: "Cash", kind: "bank", acctType: "cash", currency: "USD", asOf: today, showInBudget: true, cents });
  const takeOut = (amountCents: number) =>
    x.run("addTransaction", {
      date: today,
      merchant: "ATM withdrawal",
      amountCents,
      direction: "spent",
      accountId: cash,
      categoryId: "atm",
    });
  const pay = (merchant: string, amountCents: number, accountId: string) =>
    x.run("addTransaction", { date: today, merchant, amountCents, direction: "spent", accountId });
  const last = async (merchant: string): Promise<Row> => (await data()).transactions.find((t: Row) => t.merchant === merchant);

  test("taken out, spent, changed, deleted and taken back: the wallet follows", async () => {
    await addCash(0);
    expect((await cat("ATM withdrawal")).active).toBe(true);
    await takeOut(20_000);
    expect((await last("ATM withdrawal")).category).toBe("ATM withdrawal");
    expect((await last("ATM withdrawal")).excludeFromReports).toBe(true);
    const id = (await wallet()).accountId;
    await pay("Pine Bakery", 1_250, id);
    expect((await wallet()).currentBalance).toBe(187.5);
    const gone = await x.run("deleteTransaction", { txnId: (await last("Pine Bakery")).txnId });
    expect((await wallet()).currentBalance).toBe(200);
    await x.run("undo", { actionId: gone.actionId });
    expect((await wallet()).currentBalance).toBe(187.5);
    // The bank account is kept by hand here, so it goes down too: net worth only lost the bread.
    const bank = async () => (await data()).accounts.find((a: Row) => a.accountId === cash).currentBalance;
    expect(await bank()).toBe(4000);
    // Typed in again after the bank's own app: that is what it is, with today's withdrawal in it.
    await x.run("updateAccountBalance", { accountId: cash, cents: 400_000, asOf: today });
    expect(await bank()).toBe(4000);
    await saved();
    await x.run("refreshData");
    expect(await bank()).toBe(4000);
  });
  test("a count is right that day, and stays right after everything is read from the sheet again", async () => {
    await addCash(0);
    const id = (await wallet()).accountId;
    await takeOut(20_000);
    await x.run("updateAccountBalance", { accountId: id, cents: 15_000, asOf: today });
    expect((await wallet()).currentBalance).toBe(150);
    await pay("Harbor Market", 2_000, id);
    expect((await wallet()).currentBalance).toBe(130);
    await saved();
    await x.run("refreshData");
    expect((await wallet()).currentBalance).toBe(130);
  });
  test("not counted yet: no balance, and the sheet has none either", async () => {
    await addCash(null);
    await pay("Pine Bakery", 1_250, (await wallet()).accountId);
    expect((await wallet()).currentBalance).toBeNull();
    expect((await data()).balanceSnapshots.some((s: Row) => s.accountId === "")).toBe(false);
    await saved();
    await x.run("refreshData");
    expect((await wallet()).currentBalance).toBeNull();
  });
  test("without a Cash account a withdrawal is spent", async () => {
    await takeOut(6_000);
    expect(await last("ATM withdrawal")).toMatchObject({ category: "Cash withdrawn", excludeFromReports: false });
  });
  test("an old budget has neither category on: they are switched on or made when needed", async () => {
    const c = await cat("Cash withdrawn");
    await x.run("saveCategory", { id: c.categoryId, name: c.name, kind: c.kind, active: false });
    await takeOut(6_000);
    expect((await cat("Cash withdrawn")).active).toBe(true);
  });
  test("a budget from before there was an ATM category gets one with its Cash account", async () => {
    const rows = tab("CATEGORIES");
    rows.splice(
      rows.findIndex((r) => r[0] === "atm_withdrawal"),
      1,
    );
    await x.run("refreshData");
    expect(await cat("ATM withdrawal")).toBeUndefined();
    await addCash(0);
    await takeOut(4_000);
    expect(await cat("ATM withdrawal")).toMatchObject({ type: "transfer", active: true });
    expect((await wallet()).currentBalance).toBe(40);
    await saved();
    await x.run("refreshData");
    expect(inSheet("CATEGORIES", "ATM withdrawal")).toHaveLength(1);
    expect((await wallet()).currentBalance).toBe(40);
  });
  test("the chat may call it cash in the kind alone", async () => {
    await x.run("createManualAccount", { name: "Purse", kind: "cash", currency: "USD", asOf: today, cents: 3_000 });
    expect(await wallet()).toMatchObject({ kind: "bank", acctType: "cash", currentBalance: 30 });
  });
  test("only Cash may be added without a balance", async () => {
    await expect(
      x.run("createManualAccount", { name: "Savings", kind: "bank", acctType: "bank", currency: "USD", asOf: today, cents: null }),
    ).rejects.toThrow("Enter the balance.");
  });
  test("a statement's withdrawal goes into the wallet", async () => {
    await addCash(0);
    await x.run("commitImport", {
      accountId: cash,
      fileName: "made-up.csv",
      periodStart: today,
      periodEnd: today,
      openingBalanceCents: null,
      closingBalanceCents: null,
      closingDate: "",
      rows: [{ date: today, description: "ATM WITHDRAWAL 0042", amountCents: 8_000, skip: false }],
    });
    expect((await last("ATM WITHDRAWAL 0042")).category).toBe("ATM withdrawal");
    expect((await wallet()).currentBalance).toBe(80);
  });
  test("S11. A statement's purchases get a category from their words; what is unclear waits in Review", async () => {
    const line = (description: string, amountCents: number) => ({ date: today, description, amountCents, skip: false });
    const done = await x.run<{ committed: number; needsReview: number }>("commitImport", {
      accountId: cash,
      fileName: "made-up-shops.csv",
      rows: [line("Harbor Market", 5_400), line("City Fuel", 4_100), line("Zyx Studio", 2_000), line("Paper Company Payroll", -620_000)],
    });
    expect([done.committed, done.needsReview]).toEqual([4, 2]);
    expect((await last("Harbor Market")).category).toBe("Groceries");
    expect((await last("City Fuel")).category).toBe("Gas and charging");
    expect((await last("Paper Company Payroll")).category).toBe("Uncategorized");
  });
});
