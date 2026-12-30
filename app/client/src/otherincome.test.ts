// Income that is no paycheck: by month and year, once or onwards.
import { expect, test } from "bun:test";
import {
  copyOtherYear,
  goesOn,
  isOnce,
  OTHER_INCOME,
  otherCents,
  otherIncomeCents,
  otherNote,
  readOther,
  removeOther,
  renameOther,
  setOther,
} from "./otherincome";

const none = readOther({});
const rent = { ...none, rows: [...none.rows, { id: "rent", name: "Rental income" }] };
const settings = (o: object) => ({ [OTHER_INCOME]: JSON.stringify(o) });

test("one month, or that month and the later ones of the same year", () => {
  const once = setOther(rent, "rent", "2027-03", 500, false, "deposit");
  expect(["02", "03", "04"].map((m) => otherCents(once, "rent", `2027-${m}`))).toEqual([0, 500, 0]);
  expect(otherNote(once, "rent", "2027-03")).toBe("deposit");
  const on = setOther(once, "rent", "2027-03", 900, true);
  expect(["02", "03", "12"].map((m) => otherCents(on, "rent", `2027-${m}`))).toEqual([0, 900, 900]);
  expect(otherCents(on, "rent", "2028-03")).toBe(0);
});

test("the sum of a month; without anything typed it is nothing", () => {
  const o = setOther(setOther(rent, "rent", "2027-01", 1_000_000, true), "oi_stock", "2027-02", 50_000, false);
  expect(["2027-01", "2027-02", "2028-01"].map((m) => otherIncomeCents(settings(o), m))).toEqual([1_000_000, 1_050_000, 0]);
  expect(otherIncomeCents({}, "2027-01")).toBe(0);
  expect(otherIncomeCents({ [OTHER_INCOME]: "not readable" }, "2027-01")).toBe(0);
});

test("an amount from before had no year: it stays until that month is typed again, also as nothing", () => {
  const old = { ...rent, values: { "rent|0": 700 }, notes: { "rent|0": "old" } };
  expect([otherCents(old, "rent", "2026-01"), otherCents(old, "rent", "2027-01"), otherNote(old, "rent", "2027-01")]).toEqual([
    700,
    700,
    "old",
  ]);
  const now = setOther(old, "rent", "2027-01", 0, false);
  expect([otherCents(now, "rent", "2026-01"), otherCents(now, "rent", "2027-01")]).toEqual([700, 0]);
});

test("a row that is taken away takes its amounts along", () => {
  const o = removeOther(setOther(rent, "rent", "2027-01", 5, true), "rent");
  expect(o.rows.some((r) => r.id === "rent")).toBe(false);
  expect(o.values).toEqual({});
});

test("the next year gets what repeats, raised if asked, and not what came once", () => {
  const o = setOther(setOther(rent, "rent", "2027-06", 1_000, true), "oi_gift", "2027-06", 300, false);
  const next = copyOtherYear(o, 2027, 1.1);
  expect(["05", "06", "12"].map((m) => otherCents(next, "rent", `2028-${m}`))).toEqual([0, 1_100, 1_100]);
  expect(otherCents(next, "oi_gift", "2028-06")).toBe(0);
});

test("a change goes on by itself when the later months are the same or empty", () => {
  const same = Array(12).fill(200);
  expect(goesOn(same, 0)).toBe(true);
  expect(goesOn([200, ...Array(11).fill(0)], 0)).toBe(true);
  expect(goesOn([200, 200, 350, ...Array(9).fill(200)], 0)).toBe(false);
  expect(goesOn(same, 11)).toBe(false);
});

test("rent is there from the start; for a list from before it is added once, and stays away when removed", () => {
  expect(none.rows[0]).toEqual({ id: "oi_rent", name: "Rental income" });
  const old = { rows: [{ id: "oi_gift", name: "Gift" }], values: { "oi_gift|2027-01": 100 }, notes: {} };
  expect(readOther(settings(old)).rows.map((r) => r.name)).toEqual(["Rental income", "Gift"]);
  const without = removeOther(readOther(settings(old)), "oi_rent");
  expect(readOther(settings(without)).rows.map((r) => r.name)).toEqual(["Gift"]);
  const own = { ...old, rows: [{ id: "x", name: "Rent, Pune flat" }] };
  expect(readOther(settings(own)).rows.map((r) => r.name)).toEqual(["Rent, Pune flat"]);
});

test("a row can have another name; its amounts stay, and it may repeat then", () => {
  const o = renameOther(setOther(none, "oi_refund", "2027-04", 300, false), "oi_refund", "  Child benefit ");
  const row = o.rows.find((r) => r.id === "oi_refund")!;
  expect([row.name, otherCents(o, "oi_refund", "2027-04"), isOnce(row)]).toEqual(["Child benefit", 300, false]);
  expect(isOnce({ id: "oi_refund", name: "Refund" })).toBe(true);
  expect(renameOther(o, "oi_refund", "   ")).toBe(o);
});
