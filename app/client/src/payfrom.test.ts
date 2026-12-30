import { expect, test } from "bun:test";
import { DEMO_INCOME_SOURCES, matchDeposits, type Paycheck, payFrom } from "./paychecks";

const [one, two] = DEMO_INCOME_SOURCES;
const alex = { ...one!, name: "Alex", employer: "Harbor Foods", grossCents: 268_000, lines: [] };
const sam = { ...two!, name: "Sam", employer: "", grossCents: 210_000, lines: [] };
const pay = (shop: string, amountCents: number, category = "") =>
  payFrom({ shop, category, amountCents, filedAsPay: category === "Paychecks" }, [alex, sam])?.name ?? null;

test("a deposit is found by the person, the employer, or the amount when it is filed as pay", () => {
  expect(pay("Alex", 1)).toBe("Alex");
  expect(pay("HARBOR FOODS, INC PAYROLL", 300_000)).toBe("Alex");
  expect(pay("ACH CREDIT 0042", 205_000, "Paychecks")).toBe("Sam");
  expect(pay("ACH CREDIT 0042", 262_000, "Paychecks")).toBe("Alex");
});
test("anything else stays out", () => {
  expect(pay("ACH CREDIT 0042", 205_000)).toBeNull();
  expect(pay("ACH CREDIT 0042", 40_000, "Paychecks")).toBeNull();
  expect(pay("Harborside Grill", 268_000, "Refunds")).toBeNull();
});

test("pay that comes early or late belongs to the nearest payday", () => {
  const on = (...dates: string[]) => dates.map((date) => ({ sourceId: "a", date, takeHomeCents: 268_000 }) as Paycheck);
  const got = (days: Paycheck[], date: string) =>
    matchDeposits(days, [{ id: "d", date, amountCents: 268_000, sourceId: "a" }]).find((m) => m.depositId)?.paycheck.date ?? null;
  expect(got(on("2026-12-08", "2026-12-22"), "2026-12-27")).toBe("2026-12-22");
  expect(got(on("2026-12-08", "2026-12-22"), "2026-12-17")).toBe("2026-12-22");
  expect(got(on("2026-12-08", "2026-12-22"), "2026-12-30")).toBeNull();
  expect(got(on("2026-11-30", "2026-12-31"), "2026-12-23")).toBe("2026-12-31");
});
