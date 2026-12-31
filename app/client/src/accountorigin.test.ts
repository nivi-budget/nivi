import { describe, expect, test } from "bun:test";
import { accountDays, balanceFrom, type FoundAccount, type HandAccount, handAccounts, likelySame, originText } from "./accountorigin";
import { fullDate, momentText } from "./say";

const found = (over: Partial<FoundAccount> = {}): FoundAccount => ({
  name: "Premier Plus Checking",
  mask: "1111",
  kind: "bank",
  currency: "USD",
  currentCents: 420_000,
  ...over,
});
const hand = (accountId: string, over: Partial<HandAccount> = {}): HandAccount => ({
  accountId,
  name: "Everyday",
  last4: "",
  group: "cash",
  currency: "USD",
  balanceCents: 100,
  ...over,
});

describe("which account kept by hand a bank account is", () => {
  test("the last 4 digits decide, typed in their field or standing in the name", () => {
    expect(likelySame(found(), [hand("a"), hand("b", { last4: "1111" })])).toEqual({ accountId: "b", why: "the same last 4 digits" });
    expect(likelySame(found(), [hand("a"), hand("b", { name: "Big bank 1111" })])?.accountId).toBe("b");
    expect(likelySame(found(), [hand("b", { name: "Big bank 21111" })])).toBeNull();
  });
  test("other digits are another account, also with the same name and balance", () => {
    expect(likelySame(found(), [hand("a", { name: "Premier Plus Checking", last4: "9999", balanceCents: 420_000 })])).toBeNull();
  });
  test("then the balance, for the same kind only; a debt counts without its minus", () => {
    expect(likelySame(found(), [hand("a", { balanceCents: 420_000 }), hand("b")])).toEqual({ accountId: "a", why: "the same balance" });
    expect(likelySame(found(), [hand("a", { balanceCents: 420_000, group: "cards" })])).toBeNull();
    expect(likelySame(found({ kind: "card" }), [hand("a", { balanceCents: -420_000, group: "cards" })])?.accountId).toBe("a");
    expect(likelySame(found({ currentCents: 0 }), [hand("a", { balanceCents: 0 })])).toBeNull();
  });
  test("then a word of the name, but not one that every account has", () => {
    expect(likelySame(found(), [hand("a", { name: "Premier account" })])).toEqual({ accountId: "a", why: "a similar name" });
    expect(likelySame(found(), [hand("a", { name: "My checking plus" })])).toBeNull();
  });
  test("two that fit equally well: nothing is suggested", () => {
    expect(likelySame(found(), [hand("a", { last4: "1111" }), hand("b", { last4: "1111" })])).toBeNull();
  });
  test("a bank account without digits is not joined to an account without digits", () => {
    expect(likelySame(found({ mask: "", currentCents: null }), [hand("a")])).toBeNull();
  });
});

test("only accounts by hand, still held and in the same currency are offered, the same kind first", () => {
  const acct = (accountId: string, over = {}) => ({
    accountId,
    name: accountId,
    last4: "",
    active: true,
    endedOn: "",
    ingestionMode: "manual",
    acctType: "bank",
    kind: "bank",
    currency: "",
    currentBalance: 12.34,
    ...over,
  });
  const groups: Record<string, string> = { house: "property", card: "cards" };
  const list = handAccounts(
    found(),
    [
      acct("card"),
      acct("zebra"),
      acct("linked", { ingestionMode: "plaid" }),
      acct("closed", { endedOn: "2026-01-01" }),
      acct("off", { active: false }),
      acct("wallet", { acctType: "cash" }),
      acct("house"),
      acct("rupees", { currency: "INR" }),
    ],
    (id) => groups[id] ?? "cash",
    "USD",
  );
  expect(list.map((h) => h.accountId)).toEqual(["zebra", "card"]);
  expect(list[0]!.balanceCents).toBe(1234);
});

test("where an account and one of its balances come from, in words", () => {
  expect(originText({ ingestionMode: "plaid", sentBy: "" })).toBe("From your bank");
  expect(originText({ ingestionMode: "manual", sentBy: "by hand" })).toBe("By hand");
  expect(originText({ ingestionMode: "", sentBy: "Muse" })).toBe("Sent by Muse");
  expect(["plaid", "statement", "manual", "older"].map(balanceFrom)).toEqual(["From your bank", "From a statement", "By hand", ""]);
});

test("the day an account was added and joined, from new and older entries of the list of changes", () => {
  const log = (action: string, summary: string, at: string, payload = "{}") => ({ action, summary, at, payload });
  const days = accountDays(
    [
      log("createManualAccount", "Added Card", "2026-10-01T10:00:00Z", '{"accountId":"c"}'),
      log("answerBankAccount", "Card now updates from the bank", "2026-12-01T10:00:00Z", '{"accountId":"c"}'),
      log("createManualAccount", "Added Old one", "2026-09-01T10:00:00Z"),
      log("answerBankAccount", "Old one now updates from the bank", "2026-11-01T10:00:00Z", "not json"),
      log("answerBankAccount", "Added Savings from the bank", "2026-08-01T10:00:00Z"),
      log("createManualAccount", "Added Twin", "2026-07-01T10:00:00Z"),
      log("createManualAccount", "Added Twin", "2026-07-02T10:00:00Z"),
      log("setPlan", "Added Elsewhere", "2026-07-02T10:00:00Z"),
      log("createManualAccount", "Added No date", ""),
    ],
    [
      { accountId: "c", name: "Renamed" },
      { accountId: "o", name: "Old one" },
      { accountId: "s", name: "Savings" },
      { accountId: "t", name: "Twin" },
      { accountId: "e", name: "Elsewhere" },
      { accountId: "x", name: "No date" },
    ],
    (at) => at.slice(0, 10),
  );
  expect(days.get("c")).toEqual({ addedOn: "2026-10-01", joinedOn: "2026-12-01" });
  expect(days.get("o")).toEqual({ addedOn: "2026-09-01", joinedOn: "2026-11-01" });
  expect(days.get("s")?.addedOn).toBe("2026-08-01");
  expect(days.has("t") || days.has("e") || days.has("x")).toBe(false);
});

test("a moment and a full day, as people say them", () => {
  const at = new Date(2026, 11, 30, 20, 12).getTime();
  expect(momentText(at, "2026-12-30").replace(/\s/g, " ")).toBe("today at 8:12 PM");
  expect(momentText(at, "2026-12-31").replace(/\s/g, " ")).toBe("yesterday at 8:12 PM");
  expect(fullDate("2026-12-14")).toBe("Dec 14, 2026");
});
