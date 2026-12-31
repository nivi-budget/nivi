// Where an account comes from, and which account kept by hand a bank account
// probably is. Pure: the server and the screens use the same answers.
import { isCash } from "./cash";

export type Origin = "bank" | "hand";
export const originOf = (a: { ingestionMode: string }): Origin => (a.ingestionMode === "plaid" ? "bank" : "hand");
export const originText = (a: { ingestionMode: string; sentBy: string }): string =>
  originOf(a) === "bank" ? "From your bank" : a.sentBy === "Muse" ? "Sent by Muse" : "By hand";

/** Who gave one balance of the history. */
export const balanceFrom = (source: string): string =>
  source === "plaid" ? "From your bank" : source === "statement" ? "From a statement" : source === "manual" ? "By hand" : "";

export type BankKind = "bank" | "card" | "investment" | "retirement" | "loan" | "other";
export interface FoundAccount {
  name: string;
  mask: string;
  kind: BankKind;
  currency: string;
  currentCents: number | null;
}
export interface HandAccount {
  accountId: string;
  name: string;
  last4: string;
  /** Of accountGroupOf: cash, cards, investments, retirement, loans … */
  group: string;
  currency: string;
  balanceCents: number | null;
}

const GROUP_OF: Record<BankKind, string> = {
  bank: "cash",
  card: "cards",
  investment: "investments",
  retirement: "retirement",
  loan: "loans",
  other: "",
};
const THINGS = ["property", "vehicles", "gold", "valuables"];
const digits = (s: string): string => s.replace(/\D/g, "").slice(-4);
const sameKind = (f: FoundAccount, h: HandAccount): boolean => GROUP_OF[f.kind] === h.group;

/** Accounts a bank account may be joined to: kept by hand, still held, in the
 *  same currency. A wallet or a house is never a bank account. The same kind first. */
export function handAccounts(
  found: FoundAccount,
  accounts: {
    accountId: string;
    name: string;
    last4: string;
    active: boolean;
    endedOn: string;
    ingestionMode: string;
    acctType: string;
    kind: string;
    currency: string;
    currentBalance: number | null;
  }[],
  groupOf: (id: string) => string,
  main: string,
): HandAccount[] {
  return accounts
    .filter((a) => a.active && !a.endedOn && originOf(a) === "hand" && !isCash(a) && !THINGS.includes(groupOf(a.accountId)))
    .map((a) => ({
      accountId: a.accountId,
      name: a.name,
      last4: a.last4,
      group: groupOf(a.accountId),
      currency: (a.currency || main).toUpperCase(),
      balanceCents: a.currentBalance === null ? null : Math.round(a.currentBalance * 100),
    }))
    .filter((h) => h.currency === (found.currency || main).toUpperCase())
    .sort((a, b) => Number(sameKind(found, b)) - Number(sameKind(found, a)) || a.name.localeCompare(b.name));
}

/** Words that half of all accounts have in their name. */
const COMMON = new Set("account accounts bank card credit debit checking savings saving loan the and plus total my our joint".split(" "));
const words = (s: string): string[] =>
  s
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length >= 3 && !COMMON.has(w) && !/^\d+$/.test(w));

/** The one account it probably is, and why. Null when nothing fits or two fit
 *  equally well: a wrong suggestion is worse than none. */
export function likelySame(found: FoundAccount, hands: HandAccount[]): { accountId: string; why: string } | null {
  // Two different numbers are two different accounts, whatever the names say.
  const open = hands.filter((h) => !found.mask || !digits(h.last4) || digits(h.last4) === found.mask);
  const inName = found.mask ? new RegExp(`(^|\\D)${digits(found.mask)}(\\D|$)`) : null;
  const theirs = new Set(words(found.name));
  const tests: [string, (h: HandAccount) => boolean][] = [
    ["the same last 4 digits", (h) => found.mask !== "" && (digits(h.last4) === found.mask || !!inName?.test(h.name))],
    [
      "the same balance",
      (h) =>
        sameKind(found, h) && !!found.currentCents && h.balanceCents !== null && Math.abs(h.balanceCents) === Math.abs(found.currentCents),
    ],
    ["a similar name", (h) => sameKind(found, h) && words(h.name).some((w) => theirs.has(w))],
  ];
  for (const [why, fits] of tests) {
    const hit = open.filter(fits);
    if (hit.length === 1) return { accountId: hit[0]!.accountId, why };
    if (hit.length > 1) return null;
  }
  return null;
}

/** When each account was added, and when it was joined to a bank, from the list of
 *  changes. Older entries name the account and not its id: those count only when
 *  one entry and one account have that name. */
export function accountDays(
  log: { action: string; at: string; summary: string; payload: string }[],
  accounts: { accountId: string; name: string }[],
  /** The household's calendar day of a moment. */
  dayOf: (at: string) => string,
): Map<string, { addedOn: string; joinedOn: string }> {
  const out = new Map<string, { addedOn: string; joinedOn: string }>();
  const put = (id: string, key: "addedOn" | "joinedOn", at: string): void => {
    const now = out.get(id) ?? { addedOn: "", joinedOn: "" };
    out.set(id, { ...now, [key]: at });
  };
  const named = (name: string): string => {
    const hit = accounts.filter((a) => a.name === name);
    return hit.length === 1 ? hit[0]!.accountId : "";
  };
  const adds = log.filter((l) => l.action === "createManualAccount" || l.action === "answerBankAccount");
  for (const l of adds) {
    let id = "";
    try {
      id = String((JSON.parse(l.payload) as { accountId?: string }).accountId ?? "");
    } catch {
      /* an entry that can't be read names nothing */
    }
    const joined = l.action === "answerBankAccount" && l.summary.endsWith(" now updates from the bank");
    if (!id && adds.filter((x) => x.summary === l.summary).length === 1) {
      id = named(
        joined ? l.summary.slice(0, -" now updates from the bank".length) : l.summary.replace(/^Added /, "").replace(/ from the bank$/, ""),
      );
    }
    if (id && !Number.isNaN(Date.parse(l.at))) put(id, joined ? "joinedOn" : "addedOn", dayOf(l.at));
  }
  return out;
}
