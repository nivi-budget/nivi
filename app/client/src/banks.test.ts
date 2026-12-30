import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pdfWords } from "../../server/src/pdf";
import { periodText } from "./say";
import { checkBalance, type PdfLine, pdfLines, readPdfLines, readStatementFile } from "./statement";

// Made-up statements over several months (tools/local/make_statements.py): the columns are
// those each bank prints, everything in them is invented.
const file = (name: string) => new Uint8Array(readFileSync(join(import.meta.dir, "fixtures", `bank-${name}.pdf`)));
const opt = { today: "2028-02-10", isCard: false, dayFirst: false, open: true };

const BANKS: [
  file: string,
  bank: string,
  last4: string,
  currency: string,
  rows: number,
  from: string,
  to: string,
  opening: number,
  closing: number,
][] = [
  ["hdfc", "HDFC Bank", "4417", "INR", 96, "2026-06", "2026-11", 145210.5, 366985.48],
  ["icici", "ICICI Bank", "2088", "INR", 42, "2026-09", "2026-11", 118750, 207513.32],
  ["sbi", "State Bank of India", "7730", "INR", 66, "2026-04", "2026-09", 262305, 401310.15],
  ["chase", "Chase", "5521", "", 84, "2026-10", "2026-12", 3250.4, 6378.26],
  ["of-america", "Bank of America", "3364", "", 60, "2026-09", "2026-11", 1482.1, 3308.88],
  ["wells-fargo", "Wells Fargo", "9087", "", 66, "2026-11", "2027-01", 905.55, 4021.83],
  ["deutsche", "Deutsche Bank", "0012", "EUR", 51, "2026-11", "2027-01", 1840.75, 6275.11],
  ["sparkasse", "Sparkasse", "1177", "EUR", 48, "2026-09", "2026-11", 2215.4, 5511],
  ["ing", "ING", "6655", "EUR", 54, "2026-09", "2026-11", 750, 3285.06],
];

describe("S8: a file of several months, as nine banks print it", () => {
  for (const [name, bank, last4, currency, rows, from, to, opening, closing] of BANKS)
    test(bank, async () => {
      const r = await readStatementFile(file(name), opt, pdfWords);
      expect([r.about.bank, r.about.last4, r.about.currency]).toEqual([bank, last4, currency]);
      expect([r.rows.length, r.skipped, r.rows.filter((x) => x.unsure).length]).toEqual([rows, 0, 0]);
      expect([r.openingCents, r.closingCents]).toEqual([Math.round(opening * 100), Math.round(closing * 100)]);
      // The sum that proves every sign and every amount.
      expect(checkBalance(r.rows, r.openingCents, r.closingCents, false).result).toBe("match");
      expect(r.gaps).toBeUndefined();
      // What it held at the end of every month but the last, for the net worth by year.
      expect(r.monthEnds).toHaveLength(new Set(r.rows.map((x) => x.date.slice(0, 7))).size - 1);
      const days = r.rows.map((x) => x.date).sort();
      expect([days[0]!.slice(0, 7), days[days.length - 1]!.slice(0, 7)]).toEqual([from, to]);
      // Money comes in once a month, and that is income: negative in the ledger.
      expect(r.rows.filter((x) => x.amountCents < 0)).toHaveLength(new Set(days.map((d) => d.slice(0, 7))).size);
      // No cheque number, second date or empty column in the text.
      for (const x of r.rows) expect(x.description).not.toMatch(/\d{2}[/.]\d{2}[/.]\d{2}|0{11}\d|^\d+ |TRANSFER (TO|FROM)$| 0\.0/);
    });
});

const pagesOf = async (name: string): Promise<PdfLine[]> => pdfLines((await pdfWords(file(name))).words);

test("a month left out is named, and the sum doesn't pass", async () => {
  const lines = await pagesOf("chase");
  const november = new Set(lines.filter((l) => /November 01/.test(l.cells.map((c) => c.text).join(" "))).map((l) => l.page));
  expect(november.size).toBeGreaterThan(0);
  const r = readPdfLines(
    lines.filter((l) => !november.has(l.page)),
    opt,
  );
  expect(r.gaps).toEqual([{ after: "2026-10-31", before: "2026-12-01" }]);
  expect(checkBalance(r.rows, r.openingCents, r.closingCents, false).result).toBe("off");
});

test("the newest month first is put in order", async () => {
  const lines = await pagesOf("sparkasse");
  const last = Math.max(...lines.map((l) => l.page));
  const r = readPdfLines(
    lines.map((l) => ({ ...l, page: last - l.page + 1 })).sort((a, b) => a.page - b.page),
    { ...opt, dayFirst: true },
  );
  expect([r.openingCents, r.closingCents, r.gaps]).toEqual([221540, 551100, undefined]);
});

test("every page of the made-up files says what it is", async () => {
  for (const [name] of BANKS) {
    const { words } = await pdfWords(file(name));
    const pages = new Set(words.map((w) => w.page));
    const marked = new Set(words.filter((w) => w.text.includes("MADE-UP TEST FILE")).map((w) => w.page));
    expect(marked).toEqual(pages);
  }
});

test("a period says its years when they are not this year", () => {
  expect(periodText("2026-11-01", "2026-12-31", "2026-12-31")).toBe("Nov 1 to Dec 31");
  expect(periodText("2024-01-01", "2026-12-31", "2026-12-31")).toBe("Jan 1, 2024 to Dec 31, 2026");
});
