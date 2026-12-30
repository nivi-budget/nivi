// Cash: what is in the wallet, worked out from the last count and the list.
import { describe, expect, test } from "bun:test";
import { ATM_CATEGORY, cashFor, isCash, saysCashOut, startFor, WORKED_OUT, withCash } from "./cash";

const acct = (accountId: string, acctType: string, more = {}) => ({
  accountId,
  acctType,
  owner: "",
  currency: "USD",
  active: true,
  endedOn: "",
  currentBalance: 100 as number | null,
  balanceAsOf: "2026-12-10",
  ingestionMode: "plaid",
  sentBy: "",
  ...more,
});
const txn = (txnId: string, accountId: string, amount: number, more = {}) => ({
  txnId,
  accountId,
  amount,
  date: "2026-12-12",
  categoryId: "groceries",
  splitParentId: "",
  deletedAt: "",
  ...more,
});
const categories = [
  { categoryId: "groceries", name: "Groceries", type: "expense" },
  { categoryId: ATM_CATEGORY, name: "ATM withdrawal", type: "transfer" },
];
const atm = { categoryId: ATM_CATEGORY };
const world = (transactions: ReturnType<typeof txn>[], accounts = [acct("bank", "checking"), acct("cash", "cash")]) => ({
  today: "2026-12-28",
  accounts,
  transactions,
  categories,
  balanceSnapshots: [] as { date: string; accountId: string; balance: number; source: string; note: string }[],
});
const left = (d: ReturnType<typeof world>) => withCash(d).accounts.find((a) => a.accountId === "cash")!.currentBalance;

describe("the balance of a wallet", () => {
  test("purchases go off, money in and cash from a machine come in", () => {
    expect(left(world([txn("a", "cash", 12.5), txn("b", "cash", -5), txn("c", "bank", 200, atm)]))).toBe(292.5);
  });
  test("what was before the count, or was deleted, changes nothing", () => {
    expect(left(world([txn("a", "cash", 10, { date: "2026-12-09" }), txn("b", "cash", 10, { deletedAt: "x" })]))).toBe(100);
  });
  test("a split purchase leaves once; the part that was cash back comes in", () => {
    expect(
      left(world([txn("a", "cash", 30), txn("a1", "cash", 10, { splitParentId: "a" }), txn("a2", "cash", 20, { splitParentId: "a" })])),
    ).toBe(70);
    const shop = [
      txn("s", "bank", 60, atm),
      txn("s1", "bank", 40, { splitParentId: "s" }),
      txn("s2", "bank", 20, { splitParentId: "s", ...atm }),
    ];
    expect(left(world(shop))).toBe(120);
  });
  test("cash paid into the bank goes off", () => {
    expect(left(world([txn("a", "bank", -40, atm)]))).toBe(60);
  });
  test("an account kept by hand goes down by what was taken out, and by nothing else", () => {
    const accounts = [acct("bank", "checking", { ingestionMode: "manual", sentBy: "by hand" }), acct("cash", "cash")];
    const d = withCash(world([txn("a", "bank", 60, atm), txn("b", "bank", 25)], accounts));
    expect(d.accounts.map((a) => a.currentBalance)).toEqual([40, 160]);
    expect(withCash(d)).toEqual(d);
    // A balance from the bank has it in already.
    expect(withCash(world([txn("a", "bank", 60, atm)])).accounts[0]!.currentBalance).toBe(100);
  });
  test("a wallet that is gone keeps what went in before that day", () => {
    const accounts = [acct("bank", "checking"), acct("cash", "cash", { endedOn: "2026-12-20" })];
    expect(left(world([txn("a", "bank", 60, atm), txn("b", "bank", 60, { ...atm, date: "2026-12-21" })], accounts))).toBe(160);
  });
  test("an account that says cash in its kind only is cash", () => {
    expect([
      isCash({ acctType: "", kind: "cash" }),
      isCash({ acctType: "", acctKind: "cash" }),
      isCash({ acctType: "bank", kind: "cash" }),
    ]).toEqual([true, true, false]);
  });
  test("nobody has counted it: no balance", () => {
    expect(left(world([txn("a", "cash", 10)], [acct("cash", "cash", { currentBalance: null, balanceAsOf: "" })]))).toBeNull();
  });
  test("working it out twice gives the same", () => {
    const once = withCash(world([txn("a", "cash", 12)]));
    expect(withCash(once)).toEqual(once);
    expect(once.accounts[1]!.currentBalance).toBe(88);
  });
  test("other accounts are left alone", () => {
    const d = world([txn("a", "bank", 10)], [acct("bank", "checking")]);
    expect(withCash(d)).toBe(d);
  });
  test("a count takes in what is in the list that day, and not what comes later", () => {
    // 50 counted after 12 was spent today; then 8 more.
    const day = "2026-12-28";
    const start = startFor(5000, day, [{ date: day, cents: -1200 }]);
    const accounts = [acct("cash", "cash", { currentBalance: start / 100, balanceAsOf: day })];
    expect(left(world([txn("a", "cash", 12, { date: day })], accounts))).toBe(50);
    expect(left(world([txn("a", "cash", 12, { date: day }), txn("b", "cash", 8, { date: day })], accounts))).toBe(42);
  });
  test("past month ends have the cash of that day", () => {
    const d = world(
      [txn("a", "cash", 10, { date: "2026-10-20" }), txn("b", "cash", 5, { date: "2026-11-20" })],
      [acct("cash", "cash", { balanceAsOf: "2026-10-10" })],
    );
    d.balanceSnapshots = [{ date: "2026-10-10", accountId: "cash", balance: 100, source: "manual", note: "" }];
    const lines = withCash(d).balanceSnapshots.filter((s) => s.source === WORKED_OUT);
    expect(lines.map((s) => [s.date, s.balance])).toEqual([
      ["2026-10-31", 90],
      ["2026-11-30", 85],
    ]);
  });
});

test("cash goes to a wallet in the same currency, the same person's first", () => {
  const accounts = [
    acct("bank", "checking", { owner: "Sam" }),
    acct("rupees", "savings", { currency: "INR" }),
    acct("a", "cash", { owner: "Alex" }),
    acct("b", "cash", { owner: "Sam" }),
    acct("old", "cash", { active: false, currency: "INR" }),
  ];
  expect(cashFor(accounts, "bank")?.accountId).toBe("b");
  expect(cashFor(accounts, "rupees")).toBeNull();
  expect(cashFor(accounts, "a")).toBeNull();
});

test("the bank's words for cash from a machine, in seven languages", () => {
  for (const s of [
    "ATM WITHDRAWAL 0042",
    "Cash withdrawal",
    "ATM WDL",
    "Geldautomat Musterstadt",
    "BARGELDAUSZAHLUNG",
    "RETRAIT DAB PARIS",
    "Retrait espèces",
    "CAJERO 123",
    "PRELIEVO BANCOMAT",
    "Geldopname",
    "LEVANTAMENTO MB",
  ])
    expect([s, saysCashOut(s)]).toEqual([s, true]);
  for (const s of ["ATM FEE", "Non-network ATM surcharge", "Atmosphere Cafe", "Harbor Market", "ATM cash deposit", "Frais retrait DAB"])
    expect([s, saysCashOut(s)]).toEqual([s, false]);
});
