import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pdfWords } from "../../server/src/pdf";
import { takeHomeCents } from "./paychecks";
import { formOf, formTypeOf, partOf, peopleOf, readPayslips, rhythmOf } from "./payslips";

// All files are made up (tools/local/make_fixtures.py), in the layout of real payroll programs.
const slips = async (name: string, dayFirst = false) =>
  readPayslips((await pdfWords(new Uint8Array(readFileSync(join(import.meta.dir, "fixtures", name))))).words, dayFirst);
const amounts = (f: ReturnType<typeof formOf>) =>
  Object.fromEntries(f.lines.filter((l) => l.amountCents > 0).map((l) => [l.name, l.amountCents]));
const home = (f: ReturnType<typeof formOf>) => takeHomeCents({ ...f } as Parameters<typeof takeHomeCents>[0]);

describe("I10. A year of payslips in one file", () => {
  test("every page is a payslip of its own, and each adds up to the pay printed on it", async () => {
    const all = await slips("payslips-us-year.pdf");
    expect([all.length, all.filter((s) => s.addsUp).length]).toEqual([30, 30]);
    expect([all[0]!.person, all[0]!.employer, all[0]!.payDate, all[0]!.to]).toEqual([
      "Robin Example",
      "Paper Company",
      "2026-01-02",
      "2025-12-27",
    ]);
  });
  test("two tables that nearly touch stay two, and neither rate nor year so far is taken for this paycheck", async () => {
    const second = (await slips("payslips-us-year.pdf"))[1]!;
    expect(second.items).toContainEqual({ part: "earning", name: "Regular Pay", cents: 296_500 });
    expect(second.items).toContainEqual({ part: "tax", name: "OASDI", cents: 18_600 });
    expect(second.items).toContainEqual({ part: "after", name: "401k Roth", cents: 15_000 });
    expect(second.items.some((i) => /taxable/i.test(i.name))).toBe(false);
    expect([second.grossCents, second.netCents]).toEqual([300_000, 196_535]);
  });
  test("one person, paid every two weeks; stock pages pay nothing out", async () => {
    const [p, ...others] = peopleOf(await slips("payslips-us-year.pdf"));
    expect(others).toEqual([]);
    expect([p!.paychecks.length, p!.unpaid.length]).toEqual([26, 4]);
    expect(p!.schedule).toEqual({ kind: "biweekly", lastPayday: "2026-12-18" });
    // Social Security stops in October: the usual one is the newest that still has it.
    expect(p!.usual.payDate).toBe("2026-09-25");
  });
  test("the form holds every line, and its take-home is the printed one", async () => {
    const usual = peopleOf(await slips("payslips-us-year.pdf"))[0]!.usual;
    expect(formTypeOf(usual)).toBe("us");
    const f = formOf(usual, "us");
    expect(home(f)).toBe(usual.netCents);
    expect(amounts(f)).toEqual({
      "Federal income tax": 41_025,
      "State income tax": 15_230,
      "Social Security": 18_600,
      Medicare: 4_350,
      "Roth 401(k)": 15_000,
      "Health insurance": 4_210,
      "Life & disability insurance": 1_150,
      "401(k) match": 9_000,
      "VPDI - CAVDI": 3_900,
    });
  });
  test("stock that is taken out again is kept for the record and is no cost", async () => {
    const stock = peopleOf(await slips("payslips-us-year.pdf"))[0]!.unpaid[0]!;
    const f = formOf(stock, "us");
    expect(f.lines.find((l) => l.name === "RSU Offset")).toMatchObject({ stockPassThrough: true, counts: "none" });
    expect(home(f)).toBe(0);
  });
});

describe("I10. Other files", () => {
  test("two people in one file are told apart by their names", async () => {
    const people = peopleOf(await slips("payslips-couple.pdf"));
    expect(people.map((p) => [p.person, p.employer, p.paychecks.length, p.usual.netCents])).toEqual([
      ["Robin Example", "Paper Company", 3, 219_825],
      ["Kim Sample", "Garden Center", 3, 160_795],
    ]);
  });
  test("the same file twice changes nothing", async () => {
    const one = await slips("payslips-couple.pdf");
    expect(peopleOf([...one, ...one]).map((p) => p.paychecks.length)).toEqual([3, 3]);
  });
  test("India: a month a page, lakhs, and the lines of the Indian form", async () => {
    const all = await slips("payslips-india.pdf", true);
    expect(all.map((s) => [s.payDate, s.addsUp])).toEqual([
      ["2026-08-31", true],
      ["2026-09-30", true],
      ["2026-10-31", true],
      ["2026-11-30", true],
    ]);
    const [p] = peopleOf(all);
    expect([p!.person, p!.schedule, p!.usual.payDate]).toEqual([
      "Asha Example",
      { kind: "monthly", day: "last", weekendToFriday: true },
      "2026-11-30",
    ]);
    expect(formTypeOf(p!.usual)).toBe("india");
    const f = formOf(p!.usual, "india");
    expect([f.grossCents, home(f)]).toEqual([9_610_000, p!.usual.netCents]);
    expect(amounts(f)).toEqual({
      "Income tax (TDS)": 912_500,
      "Professional tax": 20_000,
      "Provident Fund (EPF)": 600_000,
      "Health insurance": 95_000,
    });
  });
  test("no number that belongs to a person is read", async () => {
    const all = JSON.stringify([await slips("payslips-us-year.pdf"), await slips("payslips-india.pdf", true)]);
    for (const secret of ["1000001", "0000A", "XXXX", "Street", "****"]) expect(all).not.toContain(secret);
  });
});

test("how often: from the days between paychecks", () => {
  expect(rhythmOf(["2026-01-02", "2026-01-09", "2026-01-16"]).kind).toBe("weekly");
  expect(rhythmOf(["2026-01-15", "2026-01-30", "2026-02-13", "2026-02-27", "2026-03-13", "2026-03-31"]).kind).toBe("semimonthly");
  expect(rhythmOf(["2026-01-05", "2026-02-05", "2026-03-05"])).toMatchObject({ kind: "monthly", day: 5 });
  expect(rhythmOf(["2026-01-05"]).kind).toBe("varies");
});
test("what a heading is about", () => {
  expect(
    ["Earnings", "Employee Taxes", "Pre Tax Deductions", "Post Tax Deductions", "Employer Paid Benefits", "Deductions"].map(partOf),
  ).toEqual(["earning", "tax", "before", "after", "employer", "deduction"]);
  expect([partOf("Taxable Wages"), partOf("Absence Plans"), partOf("Description")]).toEqual([null, null, undefined]);
});
