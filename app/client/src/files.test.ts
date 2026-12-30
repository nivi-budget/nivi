import { describe, expect, test } from "bun:test";
import { strFromU8, unzipSync } from "fflate";
import { buildDemoData } from "../../server/src/demo";
import { type AppData, monthFlow, netWorthForMonth } from "./adapter";
import { type Table, toCsv, toPaste, toPdf, toXlsx } from "./files";
import { toCents } from "./money";
import { accountsTable, cashFlowTable, monthsTable, spendingTable, transactionsTable, yearReport } from "./reporttables";

const t: Table = {
  title: "A / B",
  currency: "INR",
  total: true,
  columns: [
    { name: "Shop", kind: "text" },
    { name: "Date", kind: "date" },
    { name: "Paid", kind: "money" },
    { name: "Share", kind: "percent" },
  ],
  rows: [
    ['=HYPERLINK("x")', "2026-01-31", 123_456_78, 12.5],
    ['Café, "₹" & <b>', null, -5, null],
    ["Total", null, 123_456_73, 100],
  ],
};
const households = (["us", "india"] as const).map((h) => buildDemoData(h) as unknown as AppData);

describe("files", () => {
  test("a CSV has its currency, plain numbers and no formula", () => {
    const lines = toCsv(t).replace("\uFEFF", "").split("\r\n");
    expect(lines[0]).toBe("Shop,Date,Paid (INR),Share");
    expect(lines[1]).toBe(`"'=HYPERLINK(""x"")",2026-01-31,123456.78,12.5`);
    expect(lines[2]).toBe('"Café, ""₹"" & <b>",,-0.05,');
  });
  test("a copied table pastes into cells, and is never a formula", () => {
    const lines = toPaste([t]).split("\n");
    expect(lines[0]!.split("\t")).toEqual(["Shop", "Date", "Paid (INR)", "Share"]);
    expect(lines[1]!.split("\t")).toEqual([`'=HYPERLINK("x")`, "2026-01-31", "123456.78", "12.5"]);
    expect(lines[2]!.split("\t")).toEqual(['Café, "₹" & <b>', "", "-0.05", ""]);
    expect(
      toPaste([t, t])
        .split("\n")
        .filter((l) => l === "A / B").length,
    ).toBe(2);
  });
  test("an Excel file has real numbers and dates, and text is never a formula", async () => {
    const files = unzipSync(toXlsx([t, t]));
    const sheet = strFromU8(files["xl/worksheets/sheet1.xml"]!);
    expect(sheet).toContain("<v>123456.78</v>");
    expect(sheet).toContain('<c r="B2" s="4"><v>46053</v></c>');
    expect(sheet).toContain("&amp; &lt;b&gt;");
    expect(sheet).not.toContain("<f>");
    expect(strFromU8(files["xl/workbook.xml"]!)).toMatch(/name="A {3}B".*name="A {3}B 2"/);
  });
  test("a PDF points at each of its parts correctly", () => {
    const pdf = new TextDecoder("latin1").decode(
      toPdf("Budget (2026)", "", [{ ...t, rows: Array.from({ length: 200 }, () => t.rows[1]!) }]),
    );
    const at = Number(/startxref\n(\d+)/.exec(pdf)![1]);
    expect(pdf.slice(at, at + 4)).toBe("xref");
    [...pdf.slice(at).matchAll(/^(\d{10}) 00000 n/gm)].forEach((m, i) => {
      expect(pdf.slice(Number(m[1])).startsWith(`${i + 1} 0 obj`)).toBe(true);
    });
    expect(Number(/\/Count (\d+)/.exec(pdf)![1])).toBeGreaterThan(3);
  });
});

describe("report tables agree with the screens", () => {
  for (const data of households) {
    const month = data.today.slice(0, 7);
    const end = (x: Table, i: number) => x.rows[x.rows.length - 1]![i] as number;
    test(`${data.settings.currency ?? "USD"} household`, () => {
      const spent = [...monthFlow(data, month).byCategory.values()].reduce((a, b) => a + b, 0);
      expect(end(spendingTable(data, month), 2)).toBe(spent);
      expect(end(monthsTable(data, [month], "x"), 1)).toBe(spent);
      expect(end(cashFlowTable(data, [month]), 2)).toBe(monthFlow(data, month).wentOut);
      const accounts = accountsTable(data, month);
      expect(accounts.currency).toBe(data.settings.currency ?? "USD");
      expect(accounts.rows.length).toBeGreaterThan(3);
      expect(netWorthForMonth(data, month).total).toBeGreaterThan(0);
      for (const x of yearReport(data, Number(month.slice(0, 4)), true)) for (const r of x.rows) expect(r.length).toBe(x.columns.length);
    });
    test("a split purchase is listed by its parts only", () => {
      const all = transactionsTable(data, data.transactions);
      const parents = new Set(data.transactions.filter((q) => q.isSplitChild && !q.deletedAt).map((q) => q.splitParentId));
      expect(all.rows.length).toBe(data.transactions.filter((q) => !q.deletedAt && !parents.has(q.txnId)).length);
      expect(toCents(1)).toBe(100);
    });
  }
});
