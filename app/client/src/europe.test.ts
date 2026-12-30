// What people in Europe bring: their numbers, statements and payslips. All made up.
import { afterEach, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pdfWords } from "../../server/src/pdf";
import { COUNTRIES, countryById, countryForCurrency } from "./countries";
import { guessCountry } from "./countries/guess";
import { formatCcy } from "./currency";
import { englishMonth, euPayLine, WORDS } from "./euwords";
import { setHouseholdStyle } from "./household-style";
import { plainNumber } from "./numbers";
import { PAYSLIP_TYPES, payslipTypeOf } from "./paychecks";
import { fillPayslip, parseIncomeImport, parsePlannerCell, payslipTarget } from "./planner";
import { payslipText, type ReadOptions, readStatementFile } from "./statement";
import { parseAmountInput, parseBudgetInput } from "./ui";

afterEach(() => setHouseholdStyle({}));
const file = (name: string) => new Uint8Array(readFileSync(join(import.meta.dir, "fixtures", name)));
const bytes = (s: string) => new TextEncoder().encode(s);
const bank: ReadOptions = { today: "2026-12-26", isCard: false, dayFirst: false };
const read = async (s: string) =>
  (await readStatementFile(bytes(s), bank, pdfWords)).rows.map((x) => [x.date, x.description, x.amountCents]);

describe("numbers written either way", () => {
  test("a decimal comma, points between thousands, and the way of the United States", () => {
    const seen = ["24,50", "1.234,56", "1.234", "12.345.678", "1,234.50", "1,234", "24.5", "0.125", "€ 9,90", "9,90 €", "-3,5", "1 234,56"];
    expect(seen.map(plainNumber)).toEqual([24.5, 1234.56, 1234, 12345678, 1234.5, 1234, 24.5, 0.125, 9.9, 9.9, -3.5, 1234.56]);
    expect(["", "€", "abc", "1,2,3x"].map(plainNumber)).toEqual([null, null, null, null]);
  });
  test("a person may type an amount, a sum or a percent with a comma", () => {
    expect([parseAmountInput("24,50"), parseAmountInput("1.234,56"), parseAmountInput("45+12,50"), parseAmountInput("$1,234")]).toEqual([
      2450, 123456, 5750, 123400,
    ]);
    expect(parseBudgetInput("5,5%", 100_000)).toEqual({ cents: 5500, pct: 5.5 });
    expect([parsePlannerCell("24,50", 0).cents, parsePlannerCell("(1.200,00)", 0).cents, parsePlannerCell("450+25", 0).cents]).toEqual([
      2450, -120000, 47500,
    ]);
  });
  test("the household sees numbers its own way, and can choose another", () => {
    setHouseholdStyle({ country: "germany" });
    expect(formatCcy(123456789, "EUR").replace(/\s/g, " ")).toBe("1.234.568 €");
    expect(formatCcy(-2450, "EUR", { cents: true }).replace(/\s/g, " ")).toBe("−24,50 €");
    setHouseholdStyle({ country: "germany", number_style: "thousands" });
    expect(formatCcy(123456789, "EUR")).toBe("€1,234,568");
  });
});

describe("one template for Europe, never shown as a country", () => {
  test("the time zone chooses it, with the currency of that place", () => {
    const at = (z: string) => guessCountry(z, "en-US");
    expect([at("Europe/Berlin"), at("Europe/Warsaw"), at("Europe/Zurich")].map((x) => `${x?.countryId} ${x?.currency}`)).toEqual([
      "germany EUR",
      "poland PLN",
      "switzerland CHF",
    ]);
    expect(at("Europe/London")).toEqual({ countryId: "united-kingdom", currency: "GBP" });
    expect(guessCountry("Custom/Nowhere", "fr-FR")).toEqual({ countryId: "france", currency: "EUR" });
  });
  test("euros alone don't say it is Europe's form, since the choice is the person's", () => {
    expect(countryForCurrency("EUR")).toBeNull();
    expect(COUNTRIES.some((c) => c.name === "Europe")).toBe(false);
    expect(COUNTRIES.filter((c) => c.payslipType === "europe").length).toBeGreaterThan(25);
    expect(countryById("ireland")?.numberStyle).toBe("thousands");
    expect(countryById("norway")?.numberStyle).toBe("points");
  });
  test("every word for a payslip line points at a line that exists", () => {
    const ids = new Set(PAYSLIP_TYPES.find((t) => t.id === "europe")!.lines.map((l) => l.id));
    for (const w of WORDS) for (const id of Object.keys(w.lines)) expect([w.language, ids.has(id)]).toEqual([w.language, true]);
    for (const w of WORDS) expect([w.language, w.months.length]).toEqual([w.language, 12]);
  });
});

describe("bank statements in six languages", () => {
  test("German, the two columns Soll and Haben, as a PDF whose balances agree", async () => {
    const r = await readStatementFile(file("europe-statement.pdf"), bank, pdfWords);
    expect(r.rows.map((x) => [x.date, x.description, x.amountCents])).toEqual([
      ["2026-11-02", "Miete Ahornweg", 98000],
      ["2026-11-04", "Marktkauf Linden", 6438],
      ["2026-11-09", "Stadtwerke Strom", 7100],
      ["2026-11-13", "Backhaus Klein", 895],
      ["2026-11-20", "Bahn Fahrkarte", 4900],
      ["2026-11-24", "Marktkauf Linden", 5712],
      ["2026-11-27", "Gehalt November", -241560],
    ]);
    expect([r.openingCents, r.closingCents, r.signsOpen, r.periodEnd]).toEqual([248015, 366530, false, "2026-11-30"]);
    expect([r.about.kind, r.about.currency, r.about.last4]).toEqual(["bank", "EUR", "4217"]);
  });
  test("German CSV: the shop, or the purpose where there is none, and a value date left alone", async () => {
    const csv =
      'Konto;Beispiel\n"Buchungstag";"Wertstellung";"Begünstigter/Zahlungspflichtiger";"Verwendungszweck";"Betrag";"Währung"\n"03.11.2026";"05.11.2026";"Marktkauf";"Karte";"-1.064,38";"EUR"\n"27.11.26";"27.11.26";"";"Gehalt";"2.415,60";"EUR"\n';
    expect(await read(csv)).toEqual([
      ["2026-11-03", "Marktkauf", 106438],
      ["2026-11-27", "Gehalt", -241560],
    ]);
  });
  test("one amount and a column that says S or H", async () => {
    expect(await read("Datum;Buchungstext;Umsatz;Soll/Haben\n03.11.2026;Miete;980,00;S\n04.11.2026;Gutschrift;50,00;H\n")).toEqual([
      ["2026-11-03", "Miete", 98000],
      ["2026-11-04", "Gutschrift", -5000],
    ]);
  });
  const two: [string, string][] = [
    ["French", "Date;Date valeur;Libellé;Débit;Crédit\n03/11/2026;04/11/2026;Loyer;980,00;\n13/11/2026;13/11/2026;Virement;;50,00\n"],
    [
      "Italian",
      "Data operazione;Data valuta;Descrizione;Addebiti;Accrediti\n03/11/2026;04/11/2026;Loyer;980,00;\n13/11/2026;13/11/2026;Virement;;50,00\n",
    ],
    [
      "Portuguese",
      "Data mov.;Data valor;Descrição;Débito;Crédito;Saldo\n03-11-2026;03-11-2026;Loyer;980,00;;20,00\n13-11-2026;13-11-2026;Virement;;50,00;70,00\n",
    ],
    [
      "Spanish",
      "Fecha;Fecha valor;Concepto;Importe;Saldo\n03/11/2026;03/11/2026;Loyer;-980,00;20,00\n13/11/2026;13/11/2026;Virement;50,00;70,00\n",
    ],
    [
      "Dutch",
      '"Datum";"Naam / Omschrijving";"Af Bij";"Bedrag (EUR)"\n"20261103";"Loyer";"Af";"980,00"\n"20261113";"Virement";"Bij";"50,00"\n',
    ],
  ];
  for (const [language, csv] of two)
    test(language, async () => {
      expect(await read(csv)).toEqual([
        ["2026-11-03", "Loyer", 98000],
        ["2026-11-13", "Virement", -5000],
      ]);
    });
  test("month names, and other words left as they are", () => {
    expect(
      ["3. Dezember 2026", "1 août 2026", "14 de marzo de 2026", "2 gennaio 2026", "5 mei 2026", "3 Dec 2026", "12 Eggs"].map(englishMonth),
    ).toEqual(["3 Dec 2026", "1 Aug 2026", "14 Mar 2026", "2 Jan 2026", "5 May 2026", "3 Dec 2026", "12 Eggs"]);
  });
});

describe("payslips", () => {
  test("a German one fills the form: this month's amounts, two insurances on one line, no personal number", async () => {
    const { text } = await payslipText(file("europe-payslip.pdf"), pdfWords);
    const { lines } = parseIncomeImport(text);
    const form = { grossCents: 0, lines: payslipTypeOf("europe").lines };
    const filled = fillPayslip(
      lines,
      lines.map((l) => payslipTarget(l, form.lines)),
      form,
    );
    expect(filled.grossCents).toBe(390000);
    expect(Object.fromEntries(filled.lines.map((l) => [l.name, l.amountCents]))).toEqual({
      "Income tax": 56050,
      "Other taxes": 4484,
      "State pension insurance": 36270,
      "Unemployment insurance": 5070,
      "Health and care insurance": 40560,
      "Company pension": 6006,
      Other: 0,
      "Company pension (employer)": 0,
    });
    // What the payslip itself says is paid out.
    expect(filled.grossCents - filled.lines.reduce((n, l) => n + l.amountCents, 0)).toBe(241560);
    expect(text).not.toContain("0000000");
  });
  test("pasted lines, and the word for income tax in each language", () => {
    expect(parseIncomeImport("Lohnsteuer 1.560,50 €\nKirchensteuer;44,84\nPersonalnummer 12").lines).toEqual([
      { label: "Lohnsteuer", cents: 156050, unsure: false },
      { label: "Kirchensteuer", cents: 4484, unsure: false },
    ]);
    expect(["Lohnsteuer", "Impôt sur le revenu", "Retención IRPF", "Ritenute IRPEF", "Loonheffing", "Retenção IRS"].map(euPayLine)).toEqual(
      Array(6).fill("eu_tax"),
    );
    expect(euPayLine("Bonus")).toBe("");
  });
});
