import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pdfWords } from "../../server/src/pdf";
import { accountFor, accountHint, hintName } from "./account-hint";
import { readStatementFile } from "./statement";

// A whole number, put together here so that no file holds one.
const LONG = `${"0".repeat(11)}4321`;
const last4 = (...lines: string[]) => accountHint(lines).last4;
const open = { today: "2027-01-20", isCard: false, dayFirst: false, open: true };
const bytes = (s: string) => new TextEncoder().encode(s);
const acct = (accountId: string, digits: string, institution = "", active = true) => ({
  accountId,
  active,
  last4: digits,
  institution,
  name: accountId,
});

describe("the last four digits", () => {
  test("every way they are printed", () => {
    expect(last4("Account Number: XXXX XXXX XXXX 4321")).toBe("4321");
    expect(last4(`Account number: ${LONG}`)).toBe("4321");
    expect(last4("Card ending in 4321")).toBe("4321");
    expect(last4("A/C No : 5010 0123 4321")).toBe("4321");
    expect(last4("Everyday Checking (...4321)")).toBe("4321");
    expect(last4("Account Number  Statement Date", "xxxx4321  12/26/2026")).toBe("4321");
    expect(last4("Primary Account Number:  000123 4321  Page 1 of 4")).toBe("4321");
  });
  test("a date, a year and a phone number are not an account", () => {
    expect(last4("Statement date 12/26/2026", "Account summary 2026", "Call 1-800-555-4321")).toBe("");
    expect(last4("Account number 12/26")).toBe("");
  });
  test("two accounts on one statement are left to the person", () => {
    expect(last4("Checking account number: xxxx1111", "Savings account number: xxxx2222")).toBe("");
  });
  test("a long line of digits is read at once", () => {
    const t = performance.now();
    accountHint([`Account number ${"1 ".repeat(20000)}x/`]);
    expect(performance.now() - t).toBeLessThan(500);
  });
});

test("the bank, the kind and the currency", () => {
  expect(accountHint(["HDFC BANK", `Savings Account  A/C No: ${LONG}`])).toMatchObject({
    bank: "HDFC Bank",
    kind: "bank",
    currency: "INR",
    last4: "4321",
  });
  expect(accountHint(["Chase", "Minimum Payment Due $35.00"])).toMatchObject({ bank: "Chase", kind: "card", currency: "", dollars: true });
  expect(accountHint(["Discover our new app today"]).bank).toBe("");
  expect(hintName(accountHint(["Chase", "Credit limit $5,000", "Card ending in 4321"]))).toBe("Chase card 4321");
});

test("a PDF of a card nobody has added says so itself", async () => {
  const r = await readStatementFile(
    new Uint8Array(readFileSync(join(import.meta.dir, "fixtures", "card-with-number.pdf"))),
    open,
    pdfWords,
  );
  expect(r.about).toMatchObject({ last4: "4321", kind: "card" });
  expect([r.rows.length, r.closingCents]).toEqual([4, 16755]);
});

test("OFX names its account; a purchase that names another card doesn't count", async () => {
  const ofx = `<OFX><SIGNONMSGSRSV1><FI><ORG>Chase</FI><CCSTMTRS><CURDEF>USD<ACCTID>${LONG}<BANKTRANLIST><STMTTRN><DTPOSTED>20261205<TRNAMT>-12.00<NAME>Shop</STMTTRN></BANKTRANLIST></OFX>`;
  expect((await readStatementFile(bytes(ofx), open, pdfWords)).about).toMatchObject({
    bank: "Chase",
    last4: "4321",
    kind: "card",
    currency: "USD",
  });
  const csv = "Date,Description,Amount\n12/05/2026,Payment to Chase card ending in 9999,-12.00\n";
  expect((await readStatementFile(bytes(csv), open, pdfWords)).about).toMatchObject({ bank: "", last4: "" });
});

test("the account is found by its digits only when there is one it can be", () => {
  const h = { ...accountHint(["Chase", "Card ending in 4321"]) };
  expect(accountFor(h, [acct("a", "1111"), acct("b", "4321", "Chase")])).toBe("b");
  expect(accountFor(h, [acct("b", "4321", "Citi")])).toBe("");
  expect(accountFor(h, [acct("a", "4321"), acct("b", "4321", "Chase")])).toBe("");
  expect(accountFor(h, [acct("b", "4321", "Chase", false)])).toBe("");
  expect(accountFor({ ...h, last4: "" }, [acct("b", "", "Chase")])).toBe("");
});
