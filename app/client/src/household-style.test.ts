import { afterEach, describe, expect, test } from "bun:test";
import { COUNTRIES } from "./countries";
import { formatCcy } from "./currency";
import {
  dateLocaleOf,
  dateStyleFor,
  numberStyleFor,
  PAY_SCHEDULES,
  payScheduleFor,
  payScheduleLabel,
  sampleDate,
  sampleNumber,
  setHouseholdStyle,
} from "./household-style";
import { startSchedule } from "./paychecks";
import { shortDate } from "./say";

afterEach(() => setHouseholdStyle({}));

describe("how a household writes numbers and dates (U1)", () => {
  test("without an answer, numbers follow the currency and dates and pay the country", () => {
    expect(numberStyleFor("", "INR")).toBe("lakhs");
    expect(numberStyleFor(undefined, "USD")).toBe("thousands");
    expect(dateStyleFor("", "united-states")).toBe("month-first");
    expect(dateStyleFor("", "india")).toBe("day-first");
    expect(dateStyleFor(undefined, undefined)).toBe("month-first");
    expect(payScheduleFor("", "united-states")).toBe("biweekly");
    expect(payScheduleFor("", undefined)).toBe("varies");
  });
  test("an answer wins, and a word that is none of the choices does nothing", () => {
    expect(numberStyleFor("thousands", "INR")).toBe("thousands");
    expect(dateStyleFor("day-first", "united-states")).toBe("day-first");
    expect(payScheduleFor("weekly", "india")).toBe("weekly");
    expect(payScheduleFor("sometimes", "india")).toBe("monthly");
    expect(numberStyleFor("xx", "USD")).toBe("thousands");
  });
  test("the screen shows what the app then writes", () => {
    expect(sampleNumber("lakhs", "USD")).toBe("$12,34,567");
    expect(sampleNumber("thousands", "INR")).toBe("₹1,234,567");
    expect(sampleDate("month-first")).toBe("Dec 25, 2026");
    expect(sampleDate("day-first")).toBe("25 Dec 2026");
    expect(formatCcy(123456700, "USD")).toBe("$1,234,567");
    expect(shortDate("2026-12-14")).toBe("Dec 14");
    setHouseholdStyle({ number_style: "lakhs", date_style: "day-first" });
    expect(formatCcy(123456700, "USD")).toBe("$12,34,567");
    expect(shortDate("2026-12-14")).toBe("14 Dec");
    expect(formatCcy(123456700, "CAD")).toStartWith("CA$");
    expect(dateLocaleOf({ country: "india" })).toBe("en-IN");
  });
  test("every pay schedule has a name and a start", () => {
    for (const p of PAY_SCHEDULES) expect(startSchedule(p.kind, "2026-12-27").kind).toBe(p.kind);
    for (const c of COUNTRIES) expect(payScheduleLabel(c.payScheduleKind)).toBe(c.payScheduleLabel);
  });
});
