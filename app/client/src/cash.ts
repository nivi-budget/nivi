// Cash (SPEC 4.5, K1 to K8). A Cash account has no bank behind it, so its balance is
// worked out: what was counted last, less what was bought with it since, plus
// what came out of a cash machine since. Nothing is written when a purchase is
// added, changed, deleted or taken back, so the balance can't drift from the list.
// Used by the server and the screens alike.

export const CASH_TYPE = "cash";
/** The category for money that moves from a bank account into the Cash account. */
export const ATM_CATEGORY = "atm_withdrawal";
export const ATM_NAME = "ATM withdrawal";
/** Without a Cash account, money taken out counts as spent, under one of these. */
const SPENT_NAMES = ["cash withdrawn", "cash & atm"];
/** The mark on balance lines worked out here: they are not in the sheet. */
export const WORKED_OUT = "worked out";

interface Acct {
  accountId: string;
  acctType: string;
  owner: string;
  currency: string;
  active: boolean | number;
  endedOn: string;
  currentBalance: number | null;
  balanceAsOf: string;
  ingestionMode: string;
  sentBy: string;
}
interface Txn {
  txnId: string;
  date: string;
  accountId: string;
  amount: number;
  categoryId: string;
  splitParentId: string;
  deletedAt: string;
}
interface Cat {
  categoryId: string;
  name: string;
  type: string;
}
export interface CashMove {
  date: string;
  /** Into the wallet is positive. */
  cents: number;
}

const c = (n: number): number => Math.round(n * 100);
const ccy = (a: { currency: string }): string => (a.currency || "USD").trim().toUpperCase();

/** By its type. Where nobody filled that in, the kind says it. */
export const isCash = (a: { acctType: string; kind?: string; acctKind?: string }): boolean =>
  (a.acctType.trim() || a.kind || a.acctKind || "").trim().toLowerCase() === CASH_TYPE;
export const isAtmCategory = (k: Cat): boolean => k.type === "transfer" && k.categoryId.startsWith(ATM_CATEGORY);
export const isCashSpentCategory = (k: Cat): boolean => k.type === "expense" && SPENT_NAMES.includes(k.name.trim().toLowerCase());

/** Does the balance of this account follow the list? Cash does. So does an account
 *  without a bank feed, but only for cash taken out of it: else the same money
 *  would be in the wallet and still in the bank. */
const byHand = (a: { ingestionMode: string; sentBy: string }): boolean => a.ingestionMode !== "plaid" && a.sentBy !== "Muse";

/** The Cash account that money taken out of this account goes to: the same
 *  currency, and the same person's when there are several. One that is gone since
 *  still has what went in before that day. */
export function cashFor<A extends Omit<Acct, "currentBalance" | "balanceAsOf">>(accounts: A[], accountId: string, date = "9999"): A | null {
  const from = accounts.find((a) => a.accountId === accountId);
  if (!from || isCash(from)) return null;
  const fits = accounts
    .filter((a) => a.active && (!a.endedOn || date < a.endedOn) && isCash(a) && ccy(a) === ccy(from))
    .sort((a, b) => a.accountId.localeCompare(b.accountId));
  return fits.find((a) => a.owner !== "" && a.owner === from.owner) ?? fits[0] ?? null;
}

/** Everything that went into or out of one account, as far as its balance follows it. */
export function cashMoves(
  accountId: string,
  accounts: Omit<Acct, "currentBalance" | "balanceAsOf">[],
  txns: Txn[],
  cats: Cat[],
): CashMove[] {
  const me = accounts.find((a) => a.accountId === accountId);
  if (!me || !accounts.some(isCash) || !(isCash(me) || byHand(me))) return [];
  const atm = new Set(cats.filter(isAtmCategory).map((k) => k.categoryId));
  const split = new Set(txns.filter((t) => t.splitParentId && !t.deletedAt).map((t) => t.splitParentId));
  const out: CashMove[] = [];
  for (const t of txns) {
    if (t.deletedAt) continue;
    const mine = t.accountId === accountId;
    // A split purchase left the wallet once, as a whole.
    if (isCash(me) && mine) {
      if (!t.splitParentId) out.push({ date: t.date, cents: -c(t.amount) });
      continue;
    }
    // One part of a purchase can be cash back, so here the parts count.
    if (!atm.has(t.categoryId) || split.has(t.txnId) || !(mine || isCash(me))) continue;
    const wallet = cashFor(accounts, t.accountId, t.date)?.accountId;
    if (mine ? wallet !== undefined : wallet === accountId) out.push({ date: t.date, cents: mine ? -c(t.amount) : c(t.amount) });
  }
  return out;
}

/** What to keep for "I counted this much on that day": the wallet before that
 *  day's entries, so that the ones already in the list are not taken off twice
 *  and the ones added later that day still are. */
export const startFor = (countedCents: number, date: string, moves: CashMove[]): number =>
  countedCents - moves.filter((m) => m.date === date).reduce((s, m) => s + m.cents, 0);

const since = (startCents: number, from: string, moves: CashMove[], to = "9999"): number =>
  moves.filter((m) => m.date >= from && m.date <= to).reduce((s, m) => s + m.cents, startCents);

/** The accounts with every balance that follows the list worked out. What was kept stays in
 *  `cashStart`, so running this again gives the same answer. */
export function withCashBalances<A extends Acct & { cashStart?: number | null }>(accounts: A[], txns: Txn[], cats: Cat[]): A[] {
  if (!accounts.some(isCash)) return accounts;
  return accounts.map((a) => {
    const moves = isCash(a) || a.balanceAsOf ? cashMoves(a.accountId, accounts, txns, cats) : [];
    if (!isCash(a) && a.cashStart === undefined && moves.length === 0) return a;
    const start = a.cashStart === undefined ? a.currentBalance : a.cashStart;
    if (start === null) return { ...a, cashStart: null, currentBalance: null };
    return { ...a, cashStart: start, currentBalance: since(c(start), a.balanceAsOf, moves) / 100 };
  });
}

interface Snap {
  date: string;
  accountId: string;
  balance: number;
  source: string;
  note: string;
}
const monthEnd = (day: string): string => {
  const [y = 1970, m = 1] = day.split("-").map(Number);
  return `${day.slice(0, 7)}-${String(new Date(y, m, 0).getDate()).padStart(2, "0")}`;
};

/** What the screens show: worked-out balances, and a line for each month end
 *  since the first count, so that past net worth has the right cash in it. */
export function withCash<
  D extends {
    today: string;
    accounts: (Acct & { cashStart?: number | null })[];
    transactions: Txn[];
    categories: Cat[];
    balanceSnapshots: Snap[];
  },
>(data: D): D {
  if (!data.accounts.some(isCash)) return data;
  const kept = data.balanceSnapshots.filter((s) => s.source !== WORKED_OUT);
  const more: Snap[] = [];
  const accounts = withCashBalances(data.accounts, data.transactions, data.categories);
  for (const a of accounts.filter((x) => x.cashStart !== undefined)) {
    const counts = kept.filter((s) => s.accountId === a.accountId).sort((x, y) => x.date.localeCompare(y.date));
    if (counts.length === 0) continue;
    const moves = cashMoves(a.accountId, accounts, data.transactions, data.categories);
    counts.forEach((s, i) => {
      const until = counts[i + 1]?.date ?? data.today;
      const start = startFor(c(s.balance), s.date, moves);
      for (let end = monthEnd(s.date); end < until; ) {
        if (end > s.date)
          more.push({ date: end, accountId: a.accountId, balance: since(start, s.date, moves, end) / 100, source: WORKED_OUT, note: "" });
        const [y = 1970, m = 1] = end.split("-").map(Number);
        end = monthEnd(m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`);
      }
    });
  }
  return { ...data, accounts, balanceSnapshots: more.length > 0 ? [...kept, ...more] : kept };
}

/** Does the bank's line say that somebody took cash out? A machine's fee is a
 *  fee. European banks each have a word of their own for it. */
export function saysCashOut(text: string): boolean {
  const t = text
    .normalize("NFD")
    .replace(/[\u0300-\u036F]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  if (/\b(fee|fees|charge|charges|surcharge|gebuhr|entgelt|frais|commission|comision|commissione|kosten|rebate|refund|deposit)\b/.test(t))
    return false;
  return /\b(atm|cash withdrawal|cash wdl|withdrawal cash|cash machine|cashpoint|geldautomat|bargeldauszahlung|bargeldabhebung|barabhebung|bancomat|bankomat|retrait (dab|especes|distributeur)|cajero|retirada de efectivo|prelievo|geldopname|geldautomaat|levantamento)\b/.test(
    t,
  );
}
