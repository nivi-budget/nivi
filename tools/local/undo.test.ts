// What the deep review of 2026-12-28 found in saving, Undo and two people at once
// (docs/REVIEW.md, E38 to E46). storm.test.ts finds such things by chance; here each has its test.
import { beforeEach, describe, expect, test } from "bun:test";
import type { FakeSheets } from "./fake-sheets";
import type { makeHarness } from "./harness";
import { drain, household } from "./storm";

const appDir = process.env.LOCAL_APP_DIR!;
// biome-ignore lint/suspicious/noExplicitAny: what the app answers, as a test reads it
type Any = any;
type H = Awaited<ReturnType<typeof makeHarness>>;
let me: H;
let partner: H;
let sheets: FakeSheets;
let today = "";
let month = "";

const data = (x = me): Promise<Any> => x.run("getData");
const cat = async (name: string, x = me) => (await data(x)).categories.find((c: Any) => c.name === name);
const account = async (name = "Checking", x = me) => (await data(x)).accounts.find((a: Any) => a.name === name);
const amount = async (id: string, m: string, x = me) => {
  const l = (await data(x)).planLines.find((p: Any) => p.categoryId === id && p.month === m);
  return l && (l.override ?? l.monthly);
};
const rows = (tab: string, ...with_: string[]) =>
  [...sheets.books.values()][0]!.tabs.find((t) => t.title === tab)!.rows.filter((r) => with_.every((w) => r.some((v) => String(v) === w)));
/** All of it has reached the sheet, and reading the sheet again changes nothing. */
async function landed(x = me) {
  const s = await drain(x);
  expect(s.items.map((w: Any) => [w.label, w.error])).toEqual([]);
  await x.run("refreshData");
}
/** Google writes the next change and its answer is lost on the way. */
function loseNextAnswer() {
  const real = sheets.call.bind(sheets);
  let armed = true;
  sheets.call = async (name: string, a: unknown) => {
    const out = await real(name, a);
    if (armed && /append|update/i.test(name)) {
      armed = false;
      throw new Error("Google Sheets call failed: timed out waiting for the answer.");
    }
    return out;
  };
}
const buy = async (merchant: string, extra = {}) => {
  await me.run("addTransaction", {
    date: today,
    merchant,
    amountCents: 1_200,
    direction: "spent",
    accountId: (await account()).accountId,
    ...extra,
  });
  return (await data()).transactions.find((t: Any) => t.merchant === merchant);
};

beforeEach(async () => {
  ({ me, partner, sheets } = await household(appDir));
  today = (await data()).today;
  month = today.slice(0, 7);
});

describe("many amounts at once", () => {
  test("a pasted block is one save with one Undo, and says so once", async () => {
    const [a, b] = [(await cat("Groceries")).categoryId, (await cat("Restaurants")).categoryId];
    await me.run("setPlan", { categoryId: a, month: `${month.slice(0, 4)}-01`, cents: 40_000, scope: "onwards" });
    await landed();
    const before = (await data()).actionLog.length;
    const months = ["03", "04", "05"].map((m) => `${month.slice(0, 5)}${m}`);
    const changes = [a, b].flatMap((categoryId) => months.map((m, i) => ({ categoryId, month: m, cents: 50_000 + i * 100 })));
    const { actionId } = await me.run("setPlans", { changes, label: "Filled 6 amounts" });
    expect((await data()).actionLog.length).toBe(before + 1);
    expect([await amount(a, months[0]!), await amount(b, months[2]!)]).toEqual([500, 502]);
    await landed();
    expect([await amount(a, months[0]!), await amount(b, months[2]!)]).toEqual([500, 502]);
    await me.run("undo", { actionId });
    expect([await amount(a, months[0]!), (await amount(b, months[2]!)) ?? 0]).toEqual([400, 0]);
    await landed();
    expect([await amount(a, months[0]!), (await amount(b, months[2]!)) ?? 0]).toEqual([400, 0]);
  });
  test("goes to Google in a few calls, however many amounts it is", async () => {
    const c = (await cat("Groceries")).categoryId;
    await landed();
    let calls = 0;
    const real = sheets.call.bind(sheets);
    sheets.call = (name: string, a: unknown) => {
      calls++;
      return real(name, a);
    };
    const changes = Array.from({ length: 12 }, (_, i) => ({
      categoryId: c,
      month: `${month.slice(0, 5)}${String(i + 1).padStart(2, "0")}`,
      cents: 10_000 + i * 100,
    }));
    await me.run("setPlans", { changes, label: "Groceries's year" });
    await drain(me);
    expect(calls).toBeLessThan(15);
    await landed();
    expect([await amount(c, changes[0]!.month), await amount(c, changes[11]!.month)]).toEqual([100, 111]);
  });
  test("Undo of an amount up to December takes back the usual amount too, which the next year starts from", async () => {
    const c = await cat("Groceries");
    const was = c.baseMonthlyAmount;
    const { actionId } = await me.run("setPlan", {
      categoryId: c.categoryId,
      month: `${month.slice(0, 4)}-01`,
      cents: 77_700,
      scope: "onwards",
    });
    expect((await cat("Groceries")).baseMonthlyAmount).toBe(777);
    await me.run("undo", { actionId });
    await landed();
    expect((await cat("Groceries")).baseMonthlyAmount ?? 0).toBe(was ?? 0);
  });
  test("an amount for a category that isn't there changes nothing at all", async () => {
    const a = (await cat("Groceries")).categoryId;
    await expect(
      me.run("setPlans", {
        changes: [
          { categoryId: a, month, cents: 7_700 },
          { categoryId: "CAT_gone", month, cents: 7_700 },
        ],
        label: "Pasted 2 amounts",
      }),
    ).rejects.toThrow();
    expect(await amount(a, month)).not.toBe(77);
  });
});

describe("one value for one day", () => {
  test("a balance corrected the same day replaces the first one in the sheet too, and Undo brings it back", async () => {
    const { accountId } = await account();
    await me.run("updateAccountBalance", { accountId, cents: 500_000, asOf: today });
    await landed();
    const { actionId } = await me.run("updateAccountBalance", { accountId, cents: 510_000, asOf: today });
    await landed();
    const on = async () => (await data()).balanceSnapshots.filter((s: Any) => s.accountId === accountId && s.date === today);
    expect((await on()).map((s: Any) => s.balance ?? s.amount)).toEqual([5100]);
    await me.run("undo", { actionId });
    await landed();
    expect((await on()).map((s: Any) => s.balance ?? s.amount)).toEqual([5000]);
    expect((await account()).currentBalance).toBe(5000);
  });
  test("a removed value stays removed, and Undo returns it", async () => {
    const { accountId } = await account();
    await me.run("updateAccountBalance", { accountId, cents: 500_000, asOf: today });
    await landed();
    const { actionId } = await me.run("removeBalanceSnapshot", { accountId, date: today });
    await landed();
    const on = async () => (await data()).balanceSnapshots.filter((s: Any) => s.accountId === accountId && s.date === today).length;
    expect(await on()).toBe(0);
    await me.run("undo", { actionId });
    await landed();
    expect(await on()).toBe(1);
  });
  test("an exchange rate typed again for the same month reaches the sheet, once", async () => {
    await me.run("saveRate", { month, currency: "INR", rate: 80 });
    await landed();
    await me.run("saveRate", { month, currency: "INR", rate: 84 });
    await landed();
    expect(rows("RATES", "INR", month)).toHaveLength(1);
    expect(rows("RATES", "INR", month)[0]!.map(String)).toContain("84");
  });
});

describe("Undo", () => {
  test("holds when Google wrote the change but its answer was lost", async () => {
    const t = await buy("Harbor Market");
    await landed();
    loseNextAnswer();
    const { actionId } = await me.run("setTxnNote", { txnId: t.txnId, note: "wrong" });
    await me.run("drainWrites");
    await me.run("undo", { actionId });
    expect((await data()).transactions.find((x: Any) => x.txnId === t.txnId).note).toBe("");
    await landed();
    expect((await data()).transactions.find((x: Any) => x.txnId === t.txnId).note).toBe("");
  });
  test("of “Always” takes back the rule as well as the category", async () => {
    const t = await buy("Zyx Books");
    const was = (await data()).rules.length;
    const { actionId } = await me.run("categorize", {
      txnIds: [t.txnId],
      categoryId: (await cat("Entertainment")).categoryId,
      always: true,
    });
    expect((await data()).rules.filter((r: Any) => r.active !== false).length).toBe(was + 1);
    await me.run("undo", { actionId });
    await landed();
    const d = await data();
    expect(d.rules.filter((r: Any) => r.active !== false).length).toBe(was);
    expect(d.transactions.find((x: Any) => x.txnId === t.txnId).category).toBe("Uncategorized");
  });
  test("is refused when the same thing was changed again since", async () => {
    const t = await buy("Pine Pharmacy");
    const first = await me.run("setTxnNote", { txnId: t.txnId, note: "one" });
    await me.run("setTxnNote", { txnId: t.txnId, note: "two" });
    await expect(me.run("undo", { actionId: first.actionId })).rejects.toThrow("changed again since");
    expect((await data()).transactions.find((x: Any) => x.txnId === t.txnId).note).toBe("two");
  });
  test("is offered only where it works", async () => {
    await me.run("saveRuleV2", {
      name: "Zyx",
      conditionsJson: JSON.stringify({
        combine: "all",
        startsOn: "",
        endsOn: "",
        conditions: [{ kind: "merchant", op: "contains", values: ["Zyx"] }],
      }),
      actionsJson: JSON.stringify([{ kind: "category", categoryId: (await cat("Travel")).categoryId }]),
      active: true,
      applyToPast: false,
      includeClosedMonths: false,
      aboveId: "",
    });
    await me.run("saveBill", {
      name: "Gym",
      cents: 4_000,
      dueDay: 5,
      categoryId: (await cat("Fitness")).categoryId,
      accountId: (await account()).accountId,
    });
    for (let left = 60; left > 0; left--) {
      const next = (await data()).actionLog.find((l: Any) => l.canUndo);
      if (!next) break;
      await me.run("undo", { actionId: next.actionId });
    }
    expect((await data()).actionLog.filter((l: Any) => l.canUndo)).toEqual([]);
    await landed();
  });
});

describe("a renamed category", () => {
  test("keeps its amounts, also when the answer to the renaming was lost", async () => {
    const c = await cat("Groceries");
    await me.run("setPlan", { categoryId: c.categoryId, month, cents: 40_000, scope: "month" });
    await landed();
    loseNextAnswer();
    await me.run("saveCategory", { id: c.categoryId, name: "Food at home", kind: c.kind });
    await landed();
    expect((await cat("Food at home")).categoryId).toBe(c.categoryId);
    expect(await amount(c.categoryId, month)).toBe(400);
    expect(rows(`Plan ${month.slice(0, 4)}`, "Groceries")).toHaveLength(0);
  });
});

describe("two people", () => {
  const balance = (x: H, cents: number, asOf: string) =>
    account("Checking", x).then((a) => x.run("updateAccountBalance", { accountId: a.accountId, cents, asOf }));
  test("both give the balance of one account: the newer day stays, and nobody is asked", async () => {
    await partner.run("refreshData");
    await balance(partner, 430_000, today);
    await landed(partner);
    await balance(me, 440_000, today);
    await landed();
    await partner.run("refreshData");
    expect([(await account()).currentBalance, (await account("Checking", partner)).currentBalance]).toEqual([4400, 4400]);
  });
  test("a question about one cell doesn't hold up the rest of the record", async () => {
    const { accountId } = await account();
    await partner.run("refreshData");
    await partner.run("setAccountNote", { accountId, note: "theirs" });
    await landed(partner);
    await me.run("setAccountNote", { accountId, note: "mine" });
    await balance(me, 450_000, today);
    await drain(me);
    const { sync } = await data();
    // Mine is kept and asked about; the balance is in the sheet already.
    expect(sync.items.map((w: Any) => w.error.slice(0, 35))).toEqual(["The sheet has a different value now"]);
    await partner.run("refreshData");
    expect(await account("Checking", partner)).toMatchObject({ note: "theirs", currentBalance: 4500 });
    await me.run("discardWrite", { writeId: sync.items[0].writeId });
    await landed();
    expect((await account()).note).toBe("theirs");
  });
});
