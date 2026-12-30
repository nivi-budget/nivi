// The words European banks and employers print, one row for each language. A new
// language is one more row here and a test. Everything is compared without
// capitals and accents (`fold`). English is read by statement.ts itself, first.

export const fold = (s: string): string =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036F]/g, "")
    .toLowerCase()
    .replace(/\u00DF/g, "ss")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

interface Words {
  language: string;
  /** Headings of a statement's columns. */
  date: string[];
  payee: string[];
  text: string[];
  amount: string[];
  out: string[];
  in: string[];
  /** One column that says which way the money went, and its two signs. */
  way: string[];
  outMark: string[];
  inMark: string[];
  balance: string[];
  opening: string[];
  closing: string[];
  /** January to December, as far as they are not like English. */
  months: string[];
  /** Payslips: this month's column, the year's column, and gross pay. */
  now: string[];
  year: string[];
  gross: string[];
  /** Payslips: what belongs on which line of the Europe form. */
  lines: Record<string, string[]>;
}

export const WORDS: Words[] = [
  {
    language: "German",
    date: ["buchungstag", "buchungsdatum", "datum", "buchung"],
    payee: ["begunstigter", "beguenstigter", "zahlungsempfanger", "empfanger", "auftraggeber", "name zahlungsbeteiligter"],
    text: ["verwendungszweck", "beschreibung", "umsatztext", "buchungstext", "vorgang"],
    amount: ["betrag", "umsatz"],
    out: ["soll", "belastung", "ausgang", "abbuchung"],
    in: ["haben", "gutschrift", "eingang"],
    way: ["soll haben", "s h"],
    outMark: ["s", "soll"],
    inMark: ["h", "haben"],
    balance: ["saldo", "kontostand"],
    opening: ["alter kontostand", "alter saldo", "anfangssaldo", "anfangsbestand"],
    closing: ["neuer kontostand", "neuer saldo", "endsaldo", "endbestand"],
    months: ["januar", "februar", "marz", "april", "mai", "juni", "juli", "august", "september", "oktober", "november", "dezember"],
    now: ["betrag", "aktueller monat", "monat"],
    year: ["jahressumme", "jahreswerte", "aufgelaufen", "kumuliert"],
    gross: ["bruttolohn", "bruttogehalt", "gesamtbrutto", "gesamt brutto", "brutto"],
    lines: {
      eu_tax: ["lohnsteuer"],
      eu_othertax: ["solidaritatszuschlag", "kirchensteuer"],
      eu_state: ["rentenversicherung"],
      eu_health: ["krankenversicherung", "pflegeversicherung"],
      eu_jobless: ["arbeitslosenversicherung"],
      eu_pension: ["betriebliche altersvorsorge", "entgeltumwandlung", "direktversicherung"],
    },
  },
  {
    language: "French",
    date: ["date operation", "date de l operation", "date de comptabilisation", "date"],
    payee: ["beneficiaire"],
    text: ["libelle", "nature de l operation", "designation", "description"],
    amount: ["montant"],
    out: ["debit"],
    in: ["credit"],
    way: ["sens"],
    outMark: ["d", "debit"],
    inMark: ["c", "credit"],
    balance: ["solde"],
    opening: ["ancien solde", "solde precedent", "solde initial"],
    closing: ["nouveau solde", "solde final"],
    months: ["janvier", "fevrier", "mars", "avril", "mai", "juin", "juillet", "aout", "septembre", "octobre", "novembre", "decembre"],
    now: ["montant", "part salariale"],
    year: ["cumul", "cumul annuel"],
    gross: ["salaire brut", "remuneration brute", "total brut"],
    lines: {
      eu_tax: ["impot sur le revenu", "prelevement a la source"],
      eu_othertax: ["csg", "crds"],
      eu_state: ["assurance vieillesse", "retraite"],
      eu_health: ["mutuelle", "complementaire sante", "assurance maladie"],
      eu_jobless: ["assurance chomage"],
      eu_pension: ["epargne retraite"],
    },
  },
  {
    language: "Spanish",
    date: ["fecha operacion", "fecha de operacion", "fecha"],
    payee: ["beneficiario", "ordenante"],
    text: ["concepto", "descripcion", "movimiento"],
    amount: ["importe"],
    out: ["cargo", "cargos", "debe"],
    in: ["abono", "abonos", "haber"],
    way: ["debe haber"],
    outMark: ["d", "debe"],
    inMark: ["h", "haber"],
    balance: ["saldo"],
    opening: ["saldo anterior", "saldo inicial"],
    closing: ["saldo final", "saldo actual"],
    months: ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"],
    now: ["importe", "deducciones"],
    year: ["acumulado"],
    gross: ["total devengado", "salario bruto"],
    lines: {
      eu_tax: ["irpf", "retencion irpf"],
      eu_state: ["contingencias comunes"],
      eu_jobless: ["desempleo"],
      eu_pension: ["plan de pensiones"],
      eu_health: ["seguro medico"],
    },
  },
  {
    language: "Italian",
    date: ["data operazione", "data contabile", "data"],
    payee: ["beneficiario", "ordinante"],
    text: ["descrizione", "causale"],
    amount: ["importo"],
    out: ["addebito", "addebiti", "uscite", "dare"],
    in: ["accredito", "accrediti", "entrate", "avere"],
    way: ["dare avere"],
    outMark: ["d", "dare"],
    inMark: ["a", "avere"],
    balance: ["saldo"],
    opening: ["saldo iniziale", "saldo precedente"],
    closing: ["saldo finale"],
    months: [
      "gennaio",
      "febbraio",
      "marzo",
      "aprile",
      "maggio",
      "giugno",
      "luglio",
      "agosto",
      "settembre",
      "ottobre",
      "novembre",
      "dicembre",
    ],
    now: ["trattenute", "importo"],
    year: ["progressivo"],
    gross: ["totale competenze", "retribuzione lorda"],
    lines: {
      eu_tax: ["irpef", "ritenute irpef"],
      eu_othertax: ["addizionale regionale", "addizionale comunale"],
      eu_state: ["contributo ivs", "contributi inps"],
      eu_pension: ["fondo pensione"],
      eu_health: ["fondo sanitario"],
    },
  },
  {
    language: "Dutch",
    date: ["boekdatum", "transactiedatum", "datum"],
    payee: ["naam tegenpartij", "naam omschrijving", "tegenpartij"],
    text: ["omschrijving", "mededelingen"],
    amount: ["bedrag", "bedrag eur"],
    out: ["af"],
    in: ["bij"],
    way: ["af bij"],
    outMark: ["af"],
    inMark: ["bij"],
    balance: ["saldo", "saldo na mutatie"],
    opening: ["beginsaldo", "vorig saldo"],
    closing: ["eindsaldo", "nieuw saldo"],
    months: ["januari", "februari", "maart", "april", "mei", "juni", "juli", "augustus", "september", "oktober", "november", "december"],
    now: ["inhouding", "bedrag"],
    year: ["cumulatief"],
    gross: ["brutoloon", "bruto salaris", "totaal bruto"],
    lines: {
      eu_tax: ["loonheffing", "loonbelasting"],
      eu_pension: ["pensioenpremie", "pensioen"],
      eu_jobless: ["ww premie"],
      eu_health: ["zorgverzekering"],
    },
  },
  {
    language: "Portuguese",
    date: ["data movimento", "data mov", "data"],
    payee: ["beneficiario"],
    text: ["descricao", "descritivo"],
    amount: ["montante", "importancia"],
    out: ["debito"],
    in: ["credito"],
    way: ["debito credito"],
    outMark: ["d"],
    inMark: ["c"],
    balance: ["saldo", "saldo contabilistico"],
    opening: ["saldo inicial", "saldo anterior"],
    closing: ["saldo final"],
    months: ["janeiro", "fevereiro", "marco", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"],
    now: ["descontos", "valor"],
    year: ["acumulado"],
    gross: ["vencimento bruto", "total iliquido"],
    lines: {
      eu_tax: ["irs", "retencao irs"],
      eu_state: ["seguranca social"],
      eu_health: ["seguro de saude"],
    },
  },
];

type Heading = "date" | "payee" | "text" | "amount" | "out" | "in" | "way" | "balance";
/** A date the money counts from, not the day of the purchase. */
const VALUE_DATE = /\b(valuta|wert|wertstellung|valeur|valor|valutadatum|rentedatum)\b/;

const says = (cell: string, words: string[]): boolean =>
  words.some((w) => cell === w || cell.startsWith(`${w} `) || cell.endsWith(` ${w}`));

/** What each heading means, in the one language that explains enough of them. */
export function euHeadings(cells: string[]): (Heading | null)[] | null {
  const c = cells.map(fold);
  let best: (Heading | null)[] | null = null;
  let most = 2;
  for (const w of WORDS) {
    const got = c.map((x): Heading | null => {
      if (!x || x.length > 60) return null;
      if (says(x, w.way)) return "way";
      if (says(x, w.date)) return VALUE_DATE.test(x) ? null : "date";
      if (VALUE_DATE.test(x)) return null;
      if (says(x, w.balance)) return "balance";
      if (says(x, w.payee)) return "payee";
      if (says(x, w.text)) return "text";
      if (says(x, w.amount)) return "amount";
      if (says(x, w.out)) return "out";
      return says(x, w.in) ? "in" : null;
    });
    const has = (h: Heading): boolean => got.includes(h);
    const n = got.filter(Boolean).length;
    if (n > most && has("date") && (has("amount") || (has("out") && has("in")))) {
      best = got;
      most = n;
    }
  }
  return best;
}

/** "S", "Haben", "Af": which way the money went, in the bank's own column. */
export function euWay(text: string): "DR" | "CR" | "" {
  const t = fold(text);
  // The one-letter signs mean different things: "d" is money out everywhere.
  if (WORDS.some((w) => w.outMark.includes(t))) return "DR";
  return WORDS.some((w) => w.inMark.includes(t)) ? "CR" : "";
}

const anywhere = (text: string, pick: (w: Words) => string[]): boolean => {
  const t = ` ${fold(text)} `;
  return WORDS.some((w) => pick(w).some((x) => t.includes(` ${x} `)));
};
export const euOpening = (text: string): boolean => anywhere(text, (w) => w.opening);
export const euClosing = (text: string): boolean => anywhere(text, (w) => w.closing);

const ENGLISH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "3. Dezember 2026" as "3 Dec 2026". Anything else stays as it is. */
export function englishMonth(text: string): string {
  const m = /^(\d{1,2})\.?\s*(?:de\s+)?([a-z\u00C0-\u017F]{3,10})\.?\s*(?:de\s+)?(?=\d{4}|\d{2}\b|$|\s)/i.exec(text);
  if (!m) return text;
  const name = fold(m[2]!);
  for (const w of WORDS) {
    const i = w.months.findIndex((x) => x === name || (name.length === 3 && x.startsWith(name)));
    if (i >= 0) return `${m[1]} ${ENGLISH[i]} ${text.slice(m[0].length)}`.trim();
  }
  return text;
}

const exactly = (text: string, pick: (w: Words) => string[]): boolean => WORDS.some((w) => pick(w).includes(fold(text)));
export const euNow = (text: string): boolean => exactly(text, (w) => w.now);
export const euYear = (text: string): boolean => exactly(text, (w) => w.year);
export const euGross = (label: string): boolean => exactly(label, (w) => w.gross);

/** The line of the Europe form a printed payslip line belongs on, or "". */
export function euPayLine(label: string): string {
  const t = fold(label);
  for (const w of WORDS)
    for (const [id, names] of Object.entries(w.lines))
      if (names.some((n) => t === n || t.startsWith(`${n} `) || t.endsWith(` ${n}`))) return id;
  return "";
}
