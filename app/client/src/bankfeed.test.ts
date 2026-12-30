// The bank feed with a made-up bank: every way a purchase can arrive, change or
// disappear, and nothing counted twice.
import { describe, expect, test } from "bun:test";
import {
  bankGuess,
  type Feed,
  type FeedTxn,
  type HomeAccount,
  type HomeCategory,
  type HomeTxn,
  learnShops,
  planFeed,
  statementGuess,
} from "./bankfeed";

const cat = (name: string, type = "expense"): HomeCategory => ({
  categoryId: name.toLowerCase().replace(/ /g, "_"),
  name,
  grp: "",
  type,
  excluded: type === "transfer",
  active: true,
});
const cats = [
  cat("Groceries"),
  cat("Restaurants"),
  cat("General shopping"),
  cat("Bakery"),
  cat("Transfer between accounts", "transfer"),
  cat("Credit card payment", "transfer"),
];
const acct = (id: string, acctType: string, last4: string, bankId = ""): HomeAccount => ({
  accountId: id,
  name: id,
  last4,
  acctType,
  bankId,
  fromBank: true,
  active: true,
});
const accounts = [
  acct("checking", "bank", "1111", "b-check"),
  acct("card", "credit card", "2222", "b-card"),
  acct("ira", "retirement", "3333", "b-ira"),
];
const fa = (id: string, mask: string) => ({
  id,
  name: id,
  mask,
  type: "",
  subtype: "",
  currentCents: 10_000,
  limitCents: null,
  currency: "USD",
});
const banks = [fa("b-check", "1111"), fa("b-card", "2222"), fa("b-ira", "3333")];
const tx = (id: string, p: Partial<FeedTxn> = {}): FeedTxn => ({
  id,
  pendingId: "",
  accountId: "b-card",
  date: "2026-12-10",
  name: "SHOP",
  merchant: "",
  amountCents: 1000,
  pending: false,
  primary: "",
  detailed: "",
  ...p,
});
const row = (txnId: string, p: Partial<HomeTxn> = {}): HomeTxn => ({
  txnId,
  ref: "",
  source: "plaid",
  date: "2026-12-10",
  accountId: "card",
  amountCents: 1000,
  text: "Shop",
  pending: false,
  deleted: false,
  split: false,
  paired: false,
  transferLike: false,
  ...p,
});
const run = (transactions: FeedTxn[], txns: HomeTxn[] = [], more: Partial<Parameters<typeof planFeed>[0]> = {}) =>
  planFeed({
    feed: { accounts: banks, transactions } as Feed,
    accounts,
    txns,
    categories: cats,
    learned: [],
    from: "2026-12-01",
    ignored: [],
    ...more,
  });

describe("arriving", () => {
  test("a new purchase once; asked about again, nothing changes", () => {
    const p = run([tx("t1", { merchant: "Corner Grocer", primary: "FOOD_AND_DRINK", detailed: "FOOD_AND_DRINK_GROCERIES" })]);
    expect(p.add.map((a) => [a.txnId, a.category?.name, a.source, a.review])).toEqual([["pl_t1", "Groceries", "bank", ""]]);
    const again = run([tx("t1")], [row("pl_t1", { ref: "t1" })]);
    expect([again.add.length, again.settle.length, again.gone.length]).toEqual([0, 0, 0]);
  });
  test("one a person took out does not come back", () => {
    expect(run([tx("t1")], [row("pl_t1", { ref: "t1", deleted: true })]).add).toEqual([]);
  });
  test("unknown shop, or pay: a question, never a guess", () => {
    const p = run([
      tx("a", { merchant: "Zyx" }),
      tx("b", { accountId: "b-check", amountCents: -200_000, primary: "INCOME", name: "PAPER CO PAYROLL" }),
    ]);
    expect(p.add.map((a) => [a.category, a.review])).toEqual([
      [null, "uncategorized"],
      [null, "uncategorized"],
    ]);
  });
  test("what the household learned beats the bank's guess; a mixed shop is marked for a split", () => {
    const p = run(
      [
        tx("a", { merchant: "Bread House", primary: "FOOD_AND_DRINK", detailed: "FOOD_AND_DRINK_GROCERIES" }),
        tx("b", { merchant: "Amazon", primary: "GENERAL_MERCHANDISE" }),
      ],
      [],
      { learned: [{ merchant: "Bread House", category: "Bakery" }] },
    );
    expect(p.add.map((a) => [a.category?.name, a.source, a.review])).toEqual([
      ["Bakery", "learned", ""],
      ["General shopping", "bank", "split_candidate"],
    ]);
  });
  test("a category that is switched off is not used", () => {
    expect(
      bankGuess(tx("a", { merchant: "Corner Grocer", detailed: "FOOD_AND_DRINK_GROCERIES" }), [{ ...cats[0]!, active: false }]),
    ).toBeNull();
  });
});

describe("a line of a statement", () => {
  const all = [
    ...cats,
    cat("Coffee"),
    cat("Travel"),
    cat("Rent or mortgage"),
    cat("Taxi and rideshare"),
    cat("Pharmacy"),
    cat("Electricity and gas"),
    cat("Fitness"),
  ];
  const guess = (text: string, cents = 1200, from = all) => statementGuess(text, cents, from)?.name ?? null;
  test("everyday words say what kind of shop it is", () => {
    const seen = [
      "Harbor Market",
      "Noodle House",
      "Lighthouse Cafe",
      "Seaside Inn",
      "Bay Taxi",
      "Pine Pharmacy",
      "City Power",
      "Power Yoga",
      "Oak Street Rent",
    ];
    expect(seen.map((s) => guess(s))).toEqual([
      "Groceries",
      "Restaurants",
      "Coffee",
      "Travel",
      "Taxi and rideshare",
      "Pharmacy",
      "Electricity and gas",
      "Fitness",
      "Rent or mortgage",
    ]);
  });
  test("what could be anything stays a question: unknown shops, big shops, money in, a rented car", () => {
    expect(["Zyx Studio", "Costco Wholesale", "Amazon Marketplace", "Rent a Car Bay", "Marketing Weekly"].map((s) => guess(s))).toEqual(
      Array(5).fill(null),
    );
    expect(guess("Harbor Market refund", -1200)).toBeNull();
  });
  test("no fitting category, no guess", () => {
    expect(guess("Seaside Inn", 1200, cats)).toBeNull();
  });
  test("the bank's own group goes before these words", () => {
    expect(bankGuess(tx("a", { merchant: "City Market", detailed: "FOOD_AND_DRINK_RESTAURANT" }), all)?.name).toBe("Restaurants");
  });
});

describe("pending purchases", () => {
  test("the final version takes the place of the pending one, with a tip added", () => {
    const p = run(
      [tx("final", { pendingId: "wait", amountCents: 1200, date: "2026-12-11" })],
      [row("pl_wait", { ref: "wait", pending: true })],
    );
    expect(p.add).toEqual([]);
    expect(p.settle).toEqual([
      { txnId: "pl_wait", ref: "final", date: "2026-12-11", amountCents: 1200, bankText: "SHOP", pending: false, askSplit: false },
    ]);
    expect(p.gone).toEqual([]);
  });
  test("both versions in one answer are one purchase", () => {
    expect(run([tx("wait", { pending: true }), tx("final", { pendingId: "wait" })]).add.map((a) => a.txnId)).toEqual(["pl_final"]);
  });
  test("a bank that doesn't say which one it was", () => {
    const p = run([tx("final", { date: "2026-12-12" })], [row("pl_wait", { ref: "wait", pending: true })]);
    expect([p.add.length, p.settle[0]?.txnId, p.gone.length]).toEqual([0, "pl_wait", 0]);
  });
  test("taken back by the bank: it goes. Not asked about, or the account didn't answer: it stays", () => {
    const wait = row("pl_wait", { ref: "wait", pending: true });
    expect(run([], [wait]).gone).toEqual(["pl_wait"]);
    expect(run([], [wait], { from: "2026-12-11" }).gone).toEqual([]);
    expect(run([], [wait], { feed: { accounts: [banks[0]!], transactions: [] } }).gone).toEqual([]);
  });
  test("a split purchase whose amount changed is asked about", () => {
    expect(
      run([tx("final", { pendingId: "wait", amountCents: 1200 })], [row("pl_wait", { ref: "wait", pending: true, split: true })]).settle[0]!
        .askSplit,
    ).toBe(true);
  });
});

describe("already here another way", () => {
  test("from a statement or typed in: the row gets the bank's id, no second one", () => {
    const p = run(
      [tx("t1", { merchant: "Garden Center", date: "2026-12-11" }), tx("t2", { merchant: "Garden Center", date: "2026-12-11" })],
      [row("st_1", { source: "statement", ref: "x", text: "GARDEN CENTER 44" })],
    );
    expect([p.settle.map((s) => s.txnId), p.add.length]).toEqual([["st_1"], 1]);
  });
});

describe("transfers", () => {
  test("a card payment: both sides are paired and neither is spending", () => {
    const p = run([
      tx("a", { accountId: "b-check", amountCents: 50_000, name: "ONLINE PAYMENT CARD" }),
      tx("b", { amountCents: -50_000, name: "PAYMENT THANK YOU", date: "2026-12-12" }),
    ]);
    expect(p.add.map((a) => [a.category?.name, a.excluded, a.review, a.pairId])).toEqual([
      ["Credit card payment", true, "", "TP_pl_a"],
      ["Credit card payment", true, "", "TP_pl_a"],
    ]);
  });
  test("the other side came days ago", () => {
    const p = run(
      [tx("b", { amountCents: -50_000, name: "PAYMENT THANK YOU" })],
      [row("pl_a", { ref: "a", accountId: "checking", amountCents: 50_000, date: "2026-12-07", transferLike: true })],
    );
    expect([p.pair.map((x) => x.txnId), p.add[0]!.pairId]).toEqual([["pl_a"], "TP_pl_a"]);
  });
  test("a refund with the same amount as a purchase on another account is not a transfer", () => {
    expect(
      run([tx("a", { accountId: "b-check", merchant: "Bookshop" }), tx("b", { amountCents: -1000, merchant: "Toy Store" })]).add.some(
        (a) => a.pairId !== "",
      ),
    ).toBe(false);
  });
  test("one side only: normal inside an investment account, a question elsewhere", () => {
    const p = run([
      tx("a", { accountId: "b-ira", primary: "TRANSFER_IN", amountCents: -500 }),
      tx("b", { accountId: "b-check", primary: "TRANSFER_OUT", amountCents: 700 }),
    ]);
    expect(p.add.map((a) => a.review)).toEqual(["", "unpaired_transfer"]);
  });
});

describe("accounts", () => {
  test("a new account waits for an answer, with its purchases; one that was refused is left alone", () => {
    const feed: Feed = { accounts: [...banks, fa("b-new", "9999")], transactions: [tx("n", { accountId: "b-new" })] };
    const p = run([], [], { feed });
    expect([p.unknown.map((u) => u.id), p.add.length]).toEqual([["b-new"], 0]);
    expect(run([], [], { feed, ignored: ["b-new"] }).unknown).toEqual([]);
  });
  test("after a new sign-in the last four digits find the account, unless two fit", () => {
    const again: Feed = { accounts: [fa("other-id", "2222")], transactions: [tx("t", { accountId: "other-id" })] };
    const p = run([], [], { feed: again });
    expect([p.link, p.add.length]).toEqual([[{ accountId: "card", bankId: "other-id" }], 1]);
    expect(run([], [], { feed: again, accounts: [...accounts, acct("card2", "credit card", "2222")] }).unknown.length).toBe(1);
  });
});

test("a shop filed the same way twice is learned; an even split is not", () => {
  const r = (merchant: string, category: string) => ({ merchant, category });
  expect(
    learnShops([r("Tea Bar", "Coffee"), r("Tea Bar", "Coffee"), r("Mix", "A"), r("Mix", "B"), r("Known", "A"), r("Known", "A")], ["known"]),
  ).toEqual([{ merchant: "Tea Bar", category: "Coffee", total: 2, share: 1 }]);
});

describe("cash from a machine", () => {
  const spent = cat("Cash withdrawn");
  const into = cat("ATM withdrawal", "transfer");
  const out = tx("t1", {
    accountId: "b-check",
    name: "ATM WITHDRAWAL 0042",
    amountCents: 20_000,
    primary: "TRANSFER_OUT",
    detailed: "TRANSFER_OUT_WITHDRAWAL",
  });
  const wallet = accounts.map((a) => ({ ...a, toCash: true }));
  test("without a Cash account it counts as spent, and nobody is asked", () => {
    const [r] = run([out], [], { categories: [...cats, spent, into] }).add;
    expect(r).toMatchObject({ category: { name: "Cash withdrawn" }, excluded: false, review: "" });
  });
  test("with one it moves there, whatever was learned before, and is never paired", () => {
    const other = row("h1", { accountId: "card", amountCents: -20_000, transferLike: true });
    const plan = run([out], [other], {
      accounts: wallet,
      categories: [...cats, spent, into],
      learned: [{ merchant: "ATM WITHDRAWAL 0042", category: "Cash withdrawn" }],
    });
    expect(plan.add[0]).toMatchObject({ category: { name: "ATM withdrawal" }, excluded: true, review: "", pairId: "" });
    expect(plan.pair).toEqual([]);
  });
  test("neither category there: it is a question, as before", () => {
    expect(run([out]).add[0]!.review).toBe("unpaired_transfer");
  });
});
