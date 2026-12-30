// What makes the numbers on the screens wrong or old, and where to fix it. Kept
// apart from budget tips ("Groceries is over"): those are about the household's
// money, these about whether the app can be trusted. Each one goes away by
// itself when it is solved, so there is nothing to dismiss.
//
// The same panel shows notes: short plain information that Muse, or a part of
// the app, puts there for a while. Those can be dismissed.

export interface Problem {
  id: "save" | "sheet" | "bank" | "accounts" | "rate" | "open-link" | "sample";
  text: string;
  action: string;
  open: { page: "sheet" } | { page: "accounts" } | { page: "settings" };
}

/** Pages a note's button may open. */
export const NOTE_PAGES = [
  "none",
  "budget",
  "transactions",
  "accounts",
  "goals",
  "bills",
  "income",
  "reports",
  "review",
  "sheet",
  "settings",
] as const;
export interface Note {
  id: string;
  text: string;
  page: (typeof NOTE_PAGES)[number];
  /** The last day it shows. */
  until: string;
}
/** More than this is a feed, and nobody reads it. The oldest makes room. */
export const MAX_NOTES = 5;

/** The notes with one more. The same text twice is one note, with the new date. */
export function withNote(notes: Note[], add: Note, today: string): Note[] {
  return [...notes.filter((n) => n.until >= today && n.text !== add.text), add].slice(-MAX_NOTES);
}

export interface ProblemInput {
  /** Changes the sheet refused. */
  failed: number;
  /** The sheet hasn't answered for over an hour. */
  stale: boolean;
  /** Anyone with the link can open the sheet. */
  openLink: boolean;
  bank: { why: string; accounts: string[]; since: number } | null;
  /** Accounts a bank reports that nobody has answered. */
  newAccounts: number;
  /** Purchases no total includes, because their currency has no rate. */
  unpriced: number;
  /** The made-up account and purchases of the first setup are in the budget. */
  sample: boolean;
  now: number;
}

const DAY = 86_400_000;
const list = (names: string[]): string =>
  names.length <= 2 ? names.join(" and ") : `${names[0]}, ${names[1]} and ${names.length - 2} more`;

export const wantsSignIn = (why: string): boolean => why.includes("sign in again");

/** A bank that is only slow for a moment is no news; one that wants a sign-in is. */
export const bankNeedsHelp = (b: { why: string; since: number }, now: number): boolean => wantsSignIn(b.why) || now - b.since >= DAY;

/** Why a link to a budget sheet didn't open. Google's own answer reaches only the
 *  server; inside Muse the app gets one sentence for everything that went wrong. */
export function whyNotOpened(said: string): string {
  const closed = /not found|permission|40[034]|^Something went wrong\. Please try again\.$/i.test(said);
  if (!closed) return said || "That didn't go through. Check your connection and try again.";
  return "That sheet can't be opened. Check that the link is complete, and that the sheet is shared with you as an editor. If both are right, try again in a minute.";
}

/** The most serious first: lost changes, old numbers, then what is missing. */
/** Said after the sample data was taken out, on Home and in Settings. */
export const SAMPLE_GONE = "The sample data is gone. Your own data stays.";

export function problemsOf(p: ProblemInput): Problem[] {
  const out: Problem[] = [];
  if (p.failed > 0)
    out.push({
      id: "save",
      text: `${p.failed === 1 ? "One change" : `${p.failed} changes`} didn't reach your sheet.`,
      action: "Try again",
      open: { page: "sheet" },
    });
  if (p.stale)
    out.push({
      id: "sheet",
      text: "Your sheet hasn't answered for over an hour. This is the last copy; your changes are kept and will follow.",
      action: "See what's waiting",
      open: { page: "sheet" },
    });
  if (p.bank && bankNeedsHelp(p.bank, p.now)) {
    const which = p.bank.accounts.length > 0 ? ` Not up to date: ${list(p.bank.accounts)}.` : "";
    out.push({
      id: "bank",
      text: wantsSignIn(p.bank.why) ? `A bank wants you to sign in again.${which}` : `A bank hasn't answered for a day.${which}`,
      action: "How to fix it",
      open: { page: "accounts" },
    });
  }
  if (p.newAccounts > 0)
    out.push({
      id: "accounts",
      text: `${p.newAccounts === 1 ? "A new bank account is" : `${p.newAccounts} new bank accounts are`} waiting. Nothing in ${p.newAccounts === 1 ? "it" : "them"} counts yet.`,
      action: "Say what to do",
      open: { page: "accounts" },
    });
  if (p.unpriced > 0)
    out.push({
      id: "rate",
      text: `${p.unpriced === 1 ? "One purchase has" : `${p.unpriced} purchases have`} no exchange rate and ${p.unpriced === 1 ? "isn't" : "aren't"} in the totals.`,
      action: "Add a rate",
      open: { page: "settings" },
    });
  if (p.openLink)
    out.push({
      id: "open-link",
      text: "Anyone with the link can open your sheet and everything in it. Change that in the sheet's Share settings.",
      action: "Open the sheet page",
      open: { page: "sheet" },
    });
  if (p.sample)
    out.push({
      id: "sample",
      text: "Some of this is sample data: a made-up account, purchases and a goal.",
      action: "Take it out",
      open: { page: "settings" },
    });
  return out;
}

/** The sheet is only called silent when it was asked: not in the first minute
 *  after the app opens, while the first check is still under way. */
export const sheetSilent = (lastCheckAt: string, openedAt: number, now: number): boolean =>
  lastCheckAt !== "" && now - openedAt > 60_000 && now - Date.parse(lastCheckAt) > 3_600_000;

/** Accounts that a bank or a file should have updated, in one line however many
 *  there are: the first three by name, the rest counted. */
export function staleLine(accounts: { name: string; since: string }[]): string {
  if (accounts.length === 0) return "";
  if (accounts.length === 1) return `${accounts[0]!.name} has not updated since ${accounts[0]!.since}.`;
  const names = accounts.slice(0, 3).map((a) => a.name);
  const rest = accounts.length - names.length;
  const list = rest > 0 ? `${names.join(", ")} and ${rest} more` : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
  return `${list} have not updated for over a week.`;
}
