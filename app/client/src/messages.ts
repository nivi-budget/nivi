// Messages from the makers of the app (SPEC U54). They stand in `messages.json`
// on the branch `notices`, so one can be put up or taken down without a release.
// The file comes from outside: only plain text and a few known buttons are read
// out of it, everything else is left out. docs/MESSAGES.md says how to write one.

import { countryNamed } from "./countries/list";
import { compareVersions, parseVersion } from "./release";

export const MESSAGE_KINDS = ["info", "news", "warning", "offer"] as const;
export type MessageKind = (typeof MESSAGE_KINDS)[number];
/** Places in the app a button may open, besides a web address. */
export const MESSAGE_PLACES = ["update", "feedback", "invite", "refer"] as const;

export interface Message {
  id: string;
  kind: MessageKind;
  title: string;
  text: string;
  /** What the button says, and one of the places or an https address. */
  button: { label: string; open: string } | null;
  /** First and last day, or "" for no end. */
  from: string;
  until: string;
  eligibility: Eligibility;
}
/** Who sees a message. Each copy decides that for itself: nothing is asked or told. */
export interface Eligibility {
  /** Ids as the app has them, or none for all countries. */
  countries: string[];
  /** So many of a hundred copies, always the same ones for one message. */
  rollout: number;
  /** Messages of one group reach the same copies first; "" for a draw of its own. */
  group: string;
  /** Only for versions from this one, and up to that one. */
  minVersion: string;
  maxVersion: string;
}
/** The Google Form that takes feedback, and the names of its fields. */
export interface FeedbackForm {
  url: string;
  kind: string;
  text: string;
  contact: string;
  version: string;
  page: string;
}
export interface MessageFile {
  messages: Message[];
  feedback: FeedbackForm | null;
}

export const FORM_URL = /^https:\/\/docs\.google\.com\/forms\/d\/e\/[\w-]{20,120}\/formResponse$/;
const str = (v: unknown, max: number): string => (typeof v === "string" ? v.trim().slice(0, max) : "");
const day = (v: unknown): string => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : "");

/** Who it is for, or null when that can't be read in full. A message that was
 *  meant for a few must not reach everybody because of a slip, or because this
 *  copy is too old to know one of the conditions. */
function readEligibility(raw: unknown): Eligibility | null {
  const all: Eligibility = { countries: [], rollout: 100, group: "", minVersion: "", maxVersion: "" };
  if (raw === undefined) return all;
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return null;
  for (const [key, v] of Object.entries(raw)) {
    if (key === "countries" && Array.isArray(v) && v.length <= 100) {
      all.countries = v.map((c) => (typeof c === "string" && countryNamed(c)?.id) || "").filter(Boolean);
      // Names nobody knows must not leave an empty list, which means everybody.
      if (v.length > 0 && all.countries.length === 0) return null;
    } else if (key === "group" && typeof v === "string" && v.trim() !== "") all.group = v.trim().slice(0, 60);
    else if (key === "rollout" && Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 100) all.rollout = v as number;
    else if ((key === "minVersion" || key === "maxVersion") && typeof v === "string" && parseVersion(v)) all[key] = v;
    else return null;
  }
  return all;
}

/** A number from 0 to 99 for this copy and this draw. The draw is the id of the
 *  message, so that it isn't always the same households that come first, or the
 *  name of a group when the same ones are wanted again. */
export function rolloutPlace(draw: string, copyId: string): number {
  let h = 0x811c9dc5;
  for (const ch of `${draw}|${copyId}`) h = Math.imul(h ^ ch.codePointAt(0)!, 0x01000193);
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  return ((h ^ (h >>> 16)) >>> 0) % 100;
}

function readButton(raw: unknown): Message["button"] {
  const b = (raw ?? {}) as Record<string, unknown>;
  const label = str(b.label, 30);
  const open = str(b.open, 300);
  let good = (MESSAGE_PLACES as readonly string[]).includes(open);
  if (!good) {
    try {
      const u = new URL(open);
      good = u.protocol === "https:" && u.username === "" && u.password === "";
    } catch {
      good = false;
    }
  }
  return label !== "" && good ? { label, open } : null;
}

function readForm(raw: unknown): FeedbackForm | null {
  const f = (raw ?? {}) as Record<string, unknown>;
  const url = str(f.url, 300);
  const entry = (v: unknown): string => (typeof v === "string" && /^entry\.\d{1,15}$/.test(v) ? v : "");
  const form = { url, kind: entry(f.kind), text: entry(f.text), contact: entry(f.contact), version: entry(f.version), page: entry(f.page) };
  return FORM_URL.test(url) && form.text !== "" ? form : null;
}

/** What can be used of the file. A message that doesn't read is left out. */
export function readMessages(raw: unknown): MessageFile {
  const file = (raw ?? {}) as Record<string, unknown>;
  if (!Array.isArray(file.messages)) throw new Error("That isn't a file of messages.");
  const seen = new Set<string>();
  const messages: Message[] = [];
  for (const item of file.messages.slice(0, 50)) {
    const m = (item ?? {}) as Record<string, unknown>;
    const id = str(m.id, 60);
    const kind = MESSAGE_KINDS.find((k) => k === m.kind);
    const title = str(m.title, 80);
    const eligibility = readEligibility(m.eligibility);
    const daysRead = [m.from, m.until].every((d) => d === undefined || day(d) !== "");
    if (id === "" || seen.has(id) || !kind || title === "" || !eligibility || !daysRead) continue;
    seen.add(id);
    messages.push({
      id,
      kind,
      title,
      text: str(m.text, 300),
      button: readButton(m.button),
      from: day(m.from),
      until: day(m.until),
      eligibility,
    });
  }
  return { messages, feedback: readForm(file.feedback) };
}

interface Copy {
  today: string;
  version: string;
  country: string;
  copyId: string;
}

/** The conditions of a message, all of them. A copy of `main` has no version,
 *  so one that is meant for some versions isn't for it. */
function isFor({ id, eligibility }: Message, copy: Copy): boolean {
  const { countries, rollout, group, minVersion, maxVersion } = eligibility;
  if (countries.length > 0 && !countries.includes(copy.country)) return false;
  if (rolloutPlace(group ? `group ${group}` : id, copy.copyId) >= rollout) return false;
  if (!minVersion && !maxVersion) return true;
  if (parseVersion(copy.version) === null) return false;
  return !(minVersion && compareVersions(copy.version, minVersion) < 0) && !(maxVersion && compareVersions(copy.version, maxVersion) > 0);
}
const ended = (m: Message, today: string): boolean => m.until !== "" && today > m.until;

/** Today's messages for this copy, warnings first, three at most. */
export function messagesFor(all: Message[], copy: Copy, gone: string[]): Message[] {
  const order: MessageKind[] = ["warning", "news", "info", "offer"];
  return all
    .filter((m) => isFor(m, copy) && !gone.includes(m.id) && !(m.from && copy.today < m.from) && !ended(m, copy.today))
    .sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind))
    .slice(0, 3);
}

/** All that was ever meant for this copy and still stands in the file, newest
 *  first: also what was put away and what is over. */
export function messageHistory(all: Message[], copy: Copy, known: string[]): (Message & { ended: boolean; isNew: boolean })[] {
  return all
    .filter((m) => isFor(m, copy) && !(m.from && copy.today < m.from))
    .map((m) => ({ ...m, ended: ended(m, copy.today), isNew: !ended(m, copy.today) && !known.includes(m.id) }))
    .sort((a, b) => b.from.localeCompare(a.from))
    .slice(0, 30);
}

/** Where in the app feedback is about, in the order of the menu. */
export const FEEDBACK_PAGES = [
  "The whole app",
  "Home",
  "Budget",
  "Transactions",
  "Accounts",
  "Goals",
  "Recurring",
  "Reports",
  "Income",
  "Review",
  "Weekly check-in",
  "Owed to you",
  "Payslips and statements",
  "Settings",
] as const;
export type FeedbackPage = (typeof FEEDBACK_PAGES)[number];

/** The page somebody is on, as the list calls it. */
export function feedbackPageOf(route: string): FeedbackPage {
  const at: Record<string, FeedbackPage> = {
    home: "Home",
    budget: "Budget",
    planner: "Budget",
    annual: "Budget",
    category: "Budget",
    "close-month": "Budget",
    transactions: "Transactions",
    transaction: "Transactions",
    merchant: "Transactions",
    accounts: "Accounts",
    account: "Accounts",
    goals: "Goals",
    goal: "Goals",
    "how-goals-work": "Goals",
    bills: "Recurring",
    reports: "Reports",
    income: "Income",
    review: "Review",
    checkin: "Weekly check-in",
    owed: "Owed to you",
    import: "Payslips and statements",
    settings: "Settings",
    sheet: "Settings",
    "country-setup": "Settings",
  };
  return at[route] ?? "The whole app";
}
