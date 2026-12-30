import { describe, expect, test } from "bun:test";
import { type ServerAccount, usualAccount } from "./adapter";

const acc = (name: string, kind: string, acctType: string): ServerAccount =>
  ({ accountId: name, name, kind, acctType, active: true, owner: "", currency: "USD" }) as unknown as ServerAccount;
// In the order of the alphabet, as the app lists them.
const all = [
  acc("401(k)", "investment", "retirement"),
  acc("Brokerage", "investment", "brokerage"),
  acc("Checking account", "bank", "checking"),
  acc("Everyday card", "card", "credit card"),
  acc("Purse", "cash", "cash"),
  acc("Savings account", "bank", "savings"),
];
const name = (...a: Parameters<typeof usualAccount>) => usualAccount(...a)?.name;
const without = (...names: string[]) => all.filter((a) => !names.includes(a.name));

describe("T10. The account a form starts with", () => {
  test("a purchase: checking, else a card, never the 401(k) while there is another", () => {
    expect(name(all, "pay")).toBe("Checking account");
    expect(name(without("Checking account", "Savings account"), "pay")).toBe("Everyday card");
    expect(name(without("Checking account", "Savings account", "Everyday card"), "pay")).toBe("Brokerage");
  });
  test("where most was bought lately goes first; what is long ago doesn't count", () => {
    const bought = [
      { accountId: "Everyday card", date: "2026-12-20" },
      { accountId: "Everyday card", date: "2026-12-21" },
      { accountId: "Savings account", date: "2026-12-22" },
      ...Array.from({ length: 9 }, () => ({ accountId: "Brokerage", date: "2026-01-05" })),
    ];
    expect(name(all, "pay", bought, "2026-12-29")).toBe("Everyday card");
  });
  test("a goal: savings, else checking", () => {
    expect(name(all, "save")).toBe("Savings account");
    expect(name(without("Savings account"), "save")).toBe("Checking account");
  });
  test("only a wallet, or nothing at all", () => {
    expect(name([all[4]!], "pay")).toBe("Purse");
    expect(name([], "pay")).toBeUndefined();
  });
});
