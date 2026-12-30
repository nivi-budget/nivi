// What the app makes of the bank tool's answer. The tool itself is made up here.
import { afterEach, expect, test } from "bun:test";
import { privilegedHandlers } from "../../server/src/privileged";

const real = Bun.spawn;
afterEach(() => {
  Bun.spawn = real;
});
const says = (stdout: string, exitCode = 0, stderr = "") => {
  Bun.spawn = (() => ({
    stdout: new Response(stdout).body,
    stderr: new Response(stderr).body,
    exited: Promise.resolve(exitCode),
  })) as unknown as typeof Bun.spawn;
  return privilegedHandlers.readBankFeed({ from: "2026-12-01", to: "2026-12-27" });
};
const part = (n: number) => ({
  accounts: [{ account_id: `a${n}`, name: `Account ${n}`, mask: `000${n}`, balances: { current: 10.5 } }],
  transactions: [{ transaction_id: `t${n}`, account_id: `a${n}`, date: "2026-12-20", amount: 12.34, name: "SHOP" }],
});
const failed = { error: { error_code: "ITEM_LOGIN_REQUIRED", error_message: "private words about account 12345" } };

test("one answer for all banks, with or without a body around it", async () => {
  for (const shape of [part(1), { body: part(1) }]) {
    const r = await says(JSON.stringify(shape));
    expect(r.accounts.map((a) => a.currentCents)).toEqual([1050]);
    expect(r.transactions.map((t) => t.amountCents)).toEqual([1234]);
    expect(r.trouble).toBe("");
  }
});
test("one bank of three fails: the other two count, and only the kind of trouble gets out", async () => {
  for (const said of [
    JSON.stringify({ results: [{ body: part(1) }, failed, { body: part(2) }] }),
    [part(1), failed, part(2)].map((x) => JSON.stringify(x)).join("\n"),
  ]) {
    const r = await says(said, 1);
    expect(r.accounts.map((a) => a.id)).toEqual(["a1", "a2"]);
    expect(r.transactions).toHaveLength(2);
    expect(r.trouble).toBe("a bank wants you to sign in again");
    expect(JSON.stringify(r)).not.toContain("private words");
  }
});
test("no bank answers: an error with the kind of trouble, without the bank's words", async () => {
  const error = await says(JSON.stringify(failed), 1).catch((e: Error) => e.message);
  expect(error).toContain("sign in again");
  expect(error).not.toContain("12345");
});
