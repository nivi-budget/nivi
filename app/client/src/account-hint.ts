// Whose statement is it? The bank, the last four digits, the kind and the
// currency, as far as the file says. Only ever the last four digits: a whole
// account number is never returned, kept or shown. It is a suggestion; the
// person says yes. Pure, so every layout can have a test.

export interface AccountHint {
  /** "Chase", or "" when no bank we know is named. */
  bank: string;
  /** "" when the file shows none, or several. */
  last4: string;
  kind: "bank" | "card" | "investment" | "retirement" | "";
  /** A currency code, or "" for a plain dollar sign or none. */
  currency: string;
  /** Printed with a dollar sign: the household's own dollar, or US dollars. */
  dollars: boolean;
}
export const NO_HINT: AccountHint = { bank: "", last4: "", kind: "", currency: "", dollars: false };

/** Narrow names first. Names that are also words need more than the word. */
const BANKS: [RegExp, string, string?][] = [
  [/\b(jp ?morgan )?chase\b/i, "Chase"],
  [/\bbank of america\b/i, "Bank of America"],
  [/\bwells fargo\b/i, "Wells Fargo"],
  [/\bciti(bank)?\b/i, "Citi"],
  [/\bcapital one\b/i, "Capital One"],
  [/\bamerican express\b/i, "American Express"],
  [/\bdiscover (bank|card|it|financial)\b/i, "Discover"],
  [/\bu\.?s\.? bank\b/i, "U.S. Bank"],
  [/\bpnc\b/i, "PNC"],
  [/\btd bank\b/i, "TD Bank"],
  [/\bally bank\b/i, "Ally Bank"],
  [/\bcharles schwab\b/i, "Charles Schwab"],
  [/\bfidelity\b/i, "Fidelity"],
  [/\bvanguard\b/i, "Vanguard"],
  [/\bsofi\b/i, "SoFi"],
  [/\bmarcus by goldman\b/i, "Marcus"],
  [/\bapple card\b/i, "Apple Card"],
  [/\bhdfc\b/i, "HDFC Bank", "INR"],
  [/\bicici\b/i, "ICICI Bank", "INR"],
  [/\bstate bank of india\b/i, "State Bank of India", "INR"],
  [/\baxis bank\b/i, "Axis Bank", "INR"],
  [/\bkotak\b/i, "Kotak Mahindra Bank", "INR"],
  [/\bidfc\b/i, "IDFC First Bank", "INR"],
  [/\bindusind\b/i, "IndusInd Bank", "INR"],
  [/\bbank of baroda\b/i, "Bank of Baroda", "INR"],
  [/\bpunjab national bank\b/i, "Punjab National Bank", "INR"],
  [/\bcanara bank\b/i, "Canara Bank", "INR"],
  [/\bhsbc\b/i, "HSBC"],
  [/\bbarclays\b/i, "Barclays"],
  [/\blloyds\b/i, "Lloyds Bank", "GBP"],
  [/\bnatwest\b/i, "NatWest", "GBP"],
  [/\bmonzo\b/i, "Monzo", "GBP"],
  [/\brevolut\b/i, "Revolut"],
  [/\bscotiabank\b/i, "Scotiabank", "CAD"],
  [/\bcibc\b/i, "CIBC", "CAD"],
  [/\bdeutsche bank\b/i, "Deutsche Bank", "EUR"],
  [/\bcommerzbank\b/i, "Commerzbank", "EUR"],
  [/\bsparkasse\b/i, "Sparkasse", "EUR"],
  [/\b(volksbank|raiffeisenbank)\b/i, "Volksbank", "EUR"],
  [/\bpostbank\b/i, "Postbank", "EUR"],
  [/\bing-diba\b|\bingddeff/i, "ING", "EUR"],
  [/\bdeutsche kreditbank\b|\bdkb\b/i, "DKB", "EUR"],
  [/\bn26\b/i, "N26", "EUR"],
  [/\bbnp paribas\b/i, "BNP Paribas", "EUR"],
  [/\bcaixabank\b/i, "CaixaBank", "EUR"],
  [/\bintesa sanpaolo\b/i, "Intesa Sanpaolo", "EUR"],
  [/\babn amro\b/i, "ABN AMRO", "EUR"],
  [/\brabobank\b/i, "Rabobank", "EUR"],
  [/\bcommonwealth bank\b/i, "Commonwealth Bank", "AUD"],
  [/\bwestpac\b/i, "Westpac", "AUD"],
];

const NUMBER = /^[\dXx*\u2022]+(?:[ -][\dXx*\u2022]+)*/;
/** The last four of "XXXX XXXX 4321" or "0001 2345 4321"; "" for a date or a short number. */
function lastFour(text: string): string {
  const m = NUMBER.exec(text.trim());
  if (!m || /^[/.,]\d/.test(text.trim().slice(m[0].length))) return "";
  return /(\d{4})$/.exec(m[0].replace(/[ -]/g, ""))?.[1] ?? "";
}

const LABEL =
  /\b(?:(?:giro|extra|spar)?konto[- ]?(?:nummer|nr\b\.?)|(?:account|acct|card|a\/c)\s*(?:number|no\b\.?|num\b\.?|#|ending(?:\s+(?:in|with))?))\s*[:#.-]*\s*/gi;
const LABEL_ONLY = /^(?:primary |your )?(?:account|acct\.?|card|a\/c)\s*(?:number|no\.?|#)\s*:?$/i;

/** `lines` are the printed lines, with two spaces or more between columns. */
export function accountHint(lines: string[]): AccountHint {
  const found = new Set<string>();
  lines.forEach((line, i) => {
    const cells = line.split(/\s{2,}|\t/);
    cells.forEach((cell, c) => {
      if (LABEL_ONLY.test(cell.trim())) {
        // The number stands in the next column, or under its label.
        const beside = lastFour(cells[c + 1] ?? "");
        const under = beside ? "" : lastFour((lines[i + 1] ?? "").split(/\s{2,}|\t/)[c] ?? "");
        if (beside || under) found.add(beside || under);
        return;
      }
      for (const m of cell.matchAll(LABEL)) {
        const n = lastFour(cell.slice(m.index + m[0].length));
        if (n) found.add(n);
      }
      if (/^iban:?$/i.test(cell.trim())) {
        const below = (lines[i + 1] ?? "").split(/\s{2,}|\t/)[c] ?? "";
        if (/^[A-Z]{2}\d{2} ?[A-Z0-9 ]{10,30}$/.test(below.trim())) found.add(below.replace(/\s/g, "").slice(-4));
      }
      // An IBAN: only its last four are ever taken.
      const iban = /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){2,7}(?: ?[A-Z0-9]{1,4})?\b/.exec(cell);
      if (iban && /iban|konto|compte|cuenta|conto|rekening/i.test(cell)) found.add(iban[0].replace(/\s/g, "").slice(-4));
      // "Everyday Checking (...4321)", "xxxx4321"
      const masked = /(?:\.{3}|[Xx*\u2022]{3,}[ -]?)(\d{4})\b/.exec(cell);
      if (masked) found.add(masked[1]!);
    });
  });
  const all = lines.join("\n");
  const bank = BANKS.filter(([re]) => re.test(all)).sort((a, b) => all.search(a[0]) - all.search(b[0]))[0];
  const kind: AccountHint["kind"] =
    /minimum (payment|amount)|credit limit|credit access line|total amount due|payment due date|credit card statement/i.test(all)
      ? "card"
      : /401\s?\(?k\)?|\b(roth|traditional|rollover) ira\b|provident fund|\bpension\b/i.test(all)
        ? "retirement"
        : /brokerage|portfolio value|\bholdings\b|demat/i.test(all)
          ? "investment"
          : /\b(checking|chequing|savings|current) (account|summary|a\/c)|\b(checking|chequing|savings)\b|\ba\/c no|girokonto|kontoauszug|sparkonto|compte (courant|bancaire|de depot)|releve de compte|relev\u00E9 de compte|extracto (de cuenta|bancario)|cuenta corriente|estratto conto|conto corrente|rekeningoverzicht|betaalrekening|extrato/i.test(
                all,
              )
            ? "bank"
            : "";
  const currency = /\u20B9|\bINR\b|\bRs\.? ?\d/.test(all)
    ? "INR"
    : /\u20AC|\bEUR\b/.test(all)
      ? "EUR"
      : /\u00A3|\bGBP\b/.test(all)
        ? "GBP"
        : (bank?.[2] ?? "");
  return { bank: bank?.[1] ?? "", last4: found.size === 1 ? [...found][0]! : "", kind, currency, dollars: !currency && all.includes("$") };
}

/** What a bank's own file (OFX, QFX) says about its account. */
export function ofxHint(text: string): AccountHint {
  const tag = (name: string): string => (new RegExp(`<${name}>([^<\\r\\n]*)`, "i").exec(text)?.[1] ?? "").trim();
  const ids = new Set([...text.matchAll(/<ACCTID>([^<\r\n]*)/gi)].map((m) => m[1]!.trim()));
  const id = ids.size === 1 ? [...ids][0]! : "";
  const org = tag("ORG");
  const known = BANKS.find(([re]) => re.test(org));
  const type = tag("ACCTTYPE").toUpperCase();
  return {
    bank: known?.[1] ?? "",
    last4: /(\d{4})$/.exec(id)?.[1] ?? "",
    kind: /<CCSTMTRS>|<CREDITCARDMSGSRSV1>/i.test(text) ? "card" : /<INVSTMTRS>/i.test(text) ? "investment" : type ? "bank" : "",
    currency: /^[A-Z]{3}$/.test(tag("CURDEF").toUpperCase()) ? tag("CURDEF").toUpperCase() : "",
    dollars: false,
  };
}

export interface KnownAccount {
  accountId: string;
  active: boolean;
  last4: string;
  institution: string;
  name: string;
}
/** The one account these digits belong to. A bank named on both sides must agree;
 *  two accounts with the same digits are left to the person. */
export function accountFor(hint: AccountHint, accounts: KnownAccount[]): string {
  if (!hint.last4) return "";
  const word = hint.bank.toLowerCase().split(" ")[0]!;
  const fits = accounts.filter((a) => {
    if (!a.active || a.last4 !== hint.last4) return false;
    const other = BANKS.find(([re]) => re.test(`${a.institution} ${a.name}`));
    return !word || !other || other[1] === hint.bank;
  });
  return fits.length === 1 ? fits[0]!.accountId : "";
}

const KIND_NAME: Record<AccountHint["kind"], string> = {
  bank: "account",
  card: "card",
  investment: "investments",
  retirement: "retirement",
  "": "account",
};
/** "Chase card 4321" */
export const hintName = (h: AccountHint): string => [h.bank || "New", KIND_NAME[h.kind], h.last4].filter(Boolean).join(" ");
