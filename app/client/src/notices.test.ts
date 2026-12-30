import { expect, test } from "bun:test";
import { accountGroupOf, hasSampleData, hasStopped, openGoals, type ServerAccount, tailOf } from "./adapter";
import { emergencyTarget } from "./emergency";
import { detectRepeatingCharges } from "./groupa";
import { DEFAULT_GROUPS, resolveGroupId } from "./groups";
import { goalPlan } from "./money";
import { MAX_NOTES, type Note, type ProblemInput, problemsOf, sheetSilent, staleLine, whyNotOpened, withNote } from "./notices";

const now = 1_800_000_000_000;
const fine: ProblemInput = { failed: 0, stale: false, openLink: false, bank: null, newAccounts: 0, unpriced: 0, sample: false, now };
const ids = (p: Partial<ProblemInput>) => problemsOf({ ...fine, ...p }).map((x) => x.id);

test("nothing wrong, nothing shown", () => {
  expect(ids({})).toEqual([]);
});
test("a bank that wants a sign-in shows at once and names its accounts; a slow one only after a day", () => {
  const signIn = "a bank wants you to sign in again";
  const [p] = problemsOf({ ...fine, bank: { why: signIn, accounts: ["Checking", "Card", "Savings", "Joint"], since: now } });
  expect(p!.text).toBe("A bank wants you to sign in again. Not up to date: Checking, Card and 2 more.");
  expect(ids({ bank: { why: "it took too long", accounts: [], since: now - 3_600_000 } })).toEqual([]);
  expect(ids({ bank: { why: "it took too long", accounts: [], since: now - 25 * 3_600_000 } })).toEqual(["bank"]);
});
test("lost changes come first, and one problem never hides another", () => {
  const bank = { why: "sign in again", accounts: [], since: now };
  expect(ids({ failed: 2, stale: true, openLink: true, bank, newAccounts: 1, unpriced: 3 })).toEqual([
    "save",
    "sheet",
    "bank",
    "accounts",
    "rate",
    "open-link",
  ]);
});
test("notes: the same text is one note, old ones go, and there are never more than five", () => {
  const note = (id: string, text: string, until = "2026-12-31"): Note => ({ id, text, until, page: "none" });
  let all = [note("1", "Insurance renews"), note("2", "Old", "2026-12-01")];
  all = withNote(all, note("3", "Insurance renews", "2027-01-05"), "2026-12-27");
  expect(all).toEqual([note("3", "Insurance renews", "2027-01-05")]);
  for (let i = 0; i < 9; i++) all = withNote(all, note(`n${i}`, `Note ${i}`), "2026-12-27");
  expect(all.length).toBe(MAX_NOTES);
  expect(all.at(-1)!.text).toBe("Note 8");
});

test("sample data is named until it is taken out, after everything that is wrong", () => {
  expect(ids({ sample: true })).toEqual(["sample"]);
  expect(ids({ sample: true, failed: 1 })).toEqual(["save", "sample"]);
  expect(hasSampleData({ accounts: [{ accountId: "sample_checking", active: true }] })).toBe(true);
  expect(hasSampleData({ accounts: [{ accountId: "sample_checking", active: false }] })).toBe(false);
});

test("a link that can't be opened says what to check, also when Muse says nothing useful", () => {
  for (const said of [
    "Something went wrong. Please try again.",
    "Google Sheets call failed: Requested entity was not found.",
    "403 The caller does not have permission",
  ])
    expect(whyNotOpened(said)).toContain("shared with you as an editor");
  expect(whyNotOpened("That sheet is missing 3 tabs this app needs")).toBe("That sheet is missing 3 tabs this app needs");
  expect(whyNotOpened("")).toContain("Check your connection");
});

test("a goal that was taken out is not open any more, whatever its status says", () => {
  const g = (name: string, active: boolean, status: string) => ({ name, active, status });
  const goals = [g("Trip", true, "active"), g("Sample", false, "active"), g("Car", true, "complete"), g("Old", true, "archived")];
  expect(openGoals({ goals } as never).map((x) => x.name)).toEqual(["Trip"]);
});

test("an account shows its last digits once, however the sheet writes them", () => {
  expect(tailOf({ name: "Everyday card (...1234)", last4: "...1234" })).toBe("");
  expect(tailOf({ name: "Everyday card", last4: "...1234" })).toBe("1234");
  expect(tailOf({ name: "Cash", last4: "" })).toBe("");
});

test("names from another app find their group; a type nobody filled in goes by the name", () => {
  const g = (name: string, kind = "everyday") => resolveGroupId(DEFAULT_GROUPS, null, { name, kind });
  expect([g("Restaurants & Bars"), g("Auto Insurance", "bill"), g("Gas"), g("Child Care"), g("Gas & Electric", "bill")]).toEqual([
    "food",
    "car",
    "car",
    "kids",
    "bills",
  ]);
  expect(g("Something else")).toBe("other");
  expect(g("Car fund", "saving")).toBe("saving");
  const account = (name: string, acctType: string) => accountGroupOf({ name, acctType, kind: "" } as ServerAccount);
  expect([account("CD (...1111)", "other"), account("HSA Brokerage", "hsa"), account("Painting", "valuables")]).toEqual([
    "cash",
    "retirement",
    "valuables",
  ]);
});

test("a few visits long ago are not a charge that repeats", () => {
  const visit = (date: string, merchant: string) => ({ txnId: merchant + date, date, merchant, amount: 20, categoryId: "", deletedAt: "" });
  const find = (dates: string[]) =>
    detectRepeatingCharges({
      transactions: dates.map((d) => visit(d, "Clinic")),
      recurring: [],
      categories: [],
      budgetItems: [],
      today: "2026-12-27",
    } as never).map((c) => c.cadence);
  expect(find(["2026-10-20", "2026-11-20", "2026-12-20"])).toEqual(["monthly"]);
  expect(find(["2026-05-03", "2026-05-12", "2026-05-21"])).toEqual([]);
  expect(find(["2026-01-20", "2026-01-27", "2026-02-03"])).toEqual([]);
});

test("the emergency fund's suggestion is three months of bills and everyday costs, and nothing without costs", () => {
  const l = (kind: string, planned: number, spent: number) => ({ kind, planned, spent }) as never;
  expect(emergencyTarget([l("bill", 200_000, 0), l("everyday", 50_000, 90_000), l("everyday", 0, 1_100), l("irregular", 70_000, 0)])).toBe(
    760_000,
  );
  expect(emergencyTarget([l("bill", 0, 0)])).toBe(0);
  const goal = { target: 0, targetDate: "2027-01-01" } as never;
  expect(goalPlan(goal, 0, 0, "2026-12-27").status).toBeNull();
});

test("a charge that didn't come for long is out of the plan; one that is a little late is not", () => {
  const b = (due: string, more = {}) => ({ due, paid: false, cadence: "monthly", ...more });
  expect(hasStopped(b("2026-04-18"), "2026-12-27")).toBe(true);
  expect(hasStopped(b("2026-12-01"), "2026-12-27")).toBe(false);
  expect(hasStopped(b("2026-12-01", { cadence: "weekly" }), "2026-12-27")).toBe(true);
  expect(hasStopped(b("2026-04-18", { paid: true }), "2026-12-27")).toBe(false);
});

test("old balances take one line of the daily message, however many there are", () => {
  const a = (...names: string[]) => staleLine(names.map((name) => ({ name, since: "Jun 15" })));
  expect(a()).toBe("");
  expect(a("House")).toBe("House has not updated since Jun 15.");
  expect(a("House", "Car")).toBe("House and Car have not updated for over a week.");
  expect(a("House", "Car", "Gold", "Flat", "Boat")).toBe("House, Car, Gold and 2 more have not updated for over a week.");
});

test("the sheet is only called silent after it was asked and an hour has passed", () => {
  const at = (minutesAgo: number) => new Date(now - minutesAgo * 60_000).toISOString();
  expect(sheetSilent(at(120), now - 5_000, now)).toBe(false); // just opened, the check is under way
  expect(sheetSilent(at(120), now - 120_000, now)).toBe(true);
  expect(sheetSilent(at(1), now - 7_200_000, now)).toBe(false);
  expect(sheetSilent("", now - 7_200_000, now)).toBe(false);
});
