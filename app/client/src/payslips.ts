// Reads payslips out of the printed words of a PDF (SPEC I10): one file may hold
// one payslip or a year of them, of one person or of two. Each page is told apart,
// each amount is found by the heading of its column, and a payslip is only called
// right when gross pay less what is taken off is the pay printed on it. Pure: no
// screen, nothing stored. All tax numbers, account numbers and addresses are left
// behind here.

import { type IncomeSource, type PaySchedule, type PayslipLine, payslipTypeOf } from "./paychecks";
import { type PdfLine, type PdfWord, pdfLines, readAmount } from "./statement";

export type SlipPart = "earning" | "tax" | "before" | "after" | "deduction" | "employer";
export interface SlipItem {
  part: SlipPart;
  name: string;
  cents: number;
}
export interface Payslip {
  page: number;
  /** As printed; "" when no name is found. */
  person: string;
  employer: string;
  payDate: string;
  from: string;
  to: string;
  grossCents: number;
  netCents: number;
  items: SlipItem[];
  /** Gross pay less what is taken off is the net pay, to the cent or two. */
  addsUp: boolean;
}

type Cell = PdfLine["cells"][number];
type ColKind = "now" | "year" | "other";
interface Col {
  x0: number;
  x1: number;
  kind: ColKind;
}
interface Block {
  /** Where its cells end; the next block begins there. */
  end: number;
  part: SlipPart | null;
  title: string;
  cols: Col[];
}

const NOW =
  /^(current|this (period|paycheck|pay|month)|current (amount|period|pay|month)|(current )?amount(\s*\(?(rs\.?|inr|usd|\$|₹)\)?)?|actual|earned|paid)$/i;
const YEAR = /^(ytd|year[- ]to[- ]date|ytd amount|cumulative|total ytd)$/i;
const OTHER = /^(hours|hrs|rate|units|dates?|days|fixed|full|standard|master|arrears?)$/i;
const LABELHEAD = /^(description|particulars|type|item|component|earnings?|deductions?|taxes|benefits?)$/i;
const NET =
  /^(total )?net( (pay|salary|amount|payable|pay amount|wages))?( \((rs\.?|inr|usd)\))?\s*:?$|^take.?home( pay)?\s*:?$|^net pay for the month/i;
const GROSS = /^(total |current )?gross( (pay|earnings?|salary|wages|amount))?( \([^)]*\))?\s*:?$|^total earnings\s*:?$/i;
const PAY_DATE = /\b(check|cheque|pay|payment|advice|deposit|paid|credit) ?date\b|\bdate of payment\b|\bpaid on\b/i;
const BEGINS = /\bperiod (begin(ning)?|start)\b|\bperiod from\b|\bfrom date\b/i;
const ENDS = /\bperiod end(ing)?\b|\bperiod to\b|\bto date\b(?<!year[- ]to date)/i;
const MONTH_OF =
  /\b(?:pay ?slip|salary slip|pay ?period|salary|pay|month|statement)\b.*?\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[\s,'-]+(\d{4})\b/i;
const NAME = /^(employee )?name( of (the )?employee)?\s*:?$/i;
const COMPANY = /^(company|employer)( name)?\s*:?$/i;

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const pad = (n: number): string => String(n).padStart(2, "0");
const mid = (c: { x0: number; x1: number }): number => (c.x0 + c.x1) / 2;
const isMoney = (t: string): boolean =>
  /\d[.,]\d{2}\)?-?$/.test(t.replace(/\s?(CR|DR|EUR|€)$/i, "")) &&
  !/[A-Za-z]{2}/.test(t.replace(/(CR|DR|EUR|USD|INR|Rs\.?)/gi, "")) &&
  readAmount(t) !== null;
const isFiller = (t: string): boolean => /^[-\d\s/.,:–—]*$/.test(t);

/** What a heading says about the lines below it; null for a table that is no pay. */
export function partOf(title: string): SlipPart | null | undefined {
  const t = title.toLowerCase();
  if (/taxable|absence|leave|accru|payment info|bank|allowances claimed|balance|summary|attendance/.test(t)) return null;
  if (/employer|company paid|company contribution/.test(t)) return "employer";
  if (/pre.?tax|before.?tax/.test(t)) return "before";
  if (/post.?tax|after.?tax/.test(t)) return "after";
  if (/\btax(es)?\b|withholding/.test(t)) return "tax";
  if (/deduction|recover/.test(t)) return "deduction";
  if (/earning|allowance|\bincome\b|^pay$|^wages$/.test(t)) return "earning";
  return undefined;
}

/** A date as printed. `dayFirst` settles 03/04/2026. */
function dateIn(text: string, dayFirst: boolean): string {
  let m = /\b(\d{4})-(\d{2})-(\d{2})\b/.exec(text);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = /\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})\b/.exec(text);
  if (m) {
    const y = m[3]!.length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    let [mo, d] = dayFirst ? [Number(m[2]), Number(m[1])] : [Number(m[1]), Number(m[2])];
    if (mo > 12) [mo, d] = [d, mo];
    return mo >= 1 && mo <= 12 && d >= 1 && d <= 31 ? `${y}-${pad(mo)}-${pad(d)}` : "";
  }
  m = /\b(\d{1,2})[\s-]([A-Za-z]{3,9})[\s,-]+(\d{4})\b/.exec(text);
  const n = m ? m : /\b([A-Za-z]{3,9})\.? (\d{1,2}),? (\d{4})\b/.exec(text);
  if (!n) return "";
  const [day, word] = m ? [n[1]!, n[2]!] : [n[2]!, n[1]!];
  const mo = MONTHS.indexOf(word.slice(0, 3).toLowerCase()) + 1;
  return mo > 0 ? `${n[3]}-${pad(mo)}-${pad(Number(day))}` : "";
}
const monthEnd = (y: number, m: number): string => `${y}-${pad(m)}-${pad(new Date(Date.UTC(y, m, 0)).getUTCDate())}`;

/** "YTD Description": two headings that stand too close to be two cells. */
function headCells(l: PdfLine): Cell[] {
  return l.cells.flatMap((c) => {
    const m = /^(ytd|year to date|current|amount)\s+(description|particulars|earnings?|deductions?|taxes)$/i.exec(c.text);
    if (!m) return [c];
    const cut = c.x0 + ((c.x1 - c.x0) * m[1]!.length) / c.text.length;
    return [
      { text: m[1]!, x0: c.x0, x1: cut },
      { text: m[2]!, x0: cut + 1, x1: c.x1 },
    ];
  });
}

/** The tables that begin on this line, or null when it is no line of headings. */
function blocksOf(l: PdfLine, above: PdfLine | undefined): Block[] | null {
  const cells = headCells(l);
  if (cells.some((c) => isMoney(c.text))) return null;
  const kinds = cells.map((c): ColKind | "label" => {
    const t = c.text.trim();
    return NOW.test(t) ? "now" : YEAR.test(t) ? "year" : OTHER.test(t) ? "other" : "label";
  });
  if (!kinds.includes("now") && !kinds.includes("year")) return null;
  const blocks: Block[] = [];
  let label = "";
  let start = -Infinity;
  let cols: Col[] = [];
  const close = (): void => {
    if (cols.some((c) => c.kind !== "other")) {
      const end = Math.max(...cols.map((c) => c.x1));
      const over = above?.cells.filter((c) => mid(c) > start && mid(c) < end + 4 && !isMoney(c.text)) ?? [];
      const title = [label, ...over.map((c) => c.text)].find((t) => partOf(t) !== undefined) ?? "";
      blocks.push({ end: end + 4, part: title ? (partOf(title) ?? null) : null, title, cols });
      start = end + 4;
    }
    cols = [];
    label = "";
  };
  cells.forEach((c, i) => {
    const kind = kinds[i]!;
    if (kind === "label") {
      if (cols.some((x) => x.kind !== "other")) close();
      if (!label || !LABELHEAD.test(label) || partOf(c.text) !== undefined) label = c.text;
    } else cols.push({ x0: c.x0, x1: c.x1, kind });
  });
  close();
  return blocks.length > 0 ? blocks : null;
}

const distance = (a: { x0: number; x1: number }, b: { x0: number; x1: number }): number =>
  Math.min(Math.abs(a.x1 - b.x1), Math.abs(mid(a) - mid(b)), Math.abs(a.x0 - b.x0) + 2);

/** This paycheck's amount among those of one line of one table. */
function nowAmount(cells: Cell[], cols: Col[]): number | null {
  const hasNow = cols.some((c) => c.kind === "now");
  let best: { d: number; cents: number } | null = null;
  for (const c of cells) {
    const near = cols.reduce((x, y) => (distance(c, y) < distance(c, x) ? y : x));
    if (hasNow ? near.kind !== "now" : near.kind !== "other" && near.kind === "year" && cells.length > 1) continue;
    const d = distance(c, near);
    if (!best || d < best.d) best = { d, cents: readAmount(c.text)!.cents };
  }
  return best ? best.cents : null;
}

function valueFor(label: Cell, i: number, line: PdfLine, below: PdfLine | undefined, fits: (t: string) => boolean): string {
  const rest = label.text.includes(":") ? label.text.slice(label.text.indexOf(":") + 1).trim() : "";
  if (rest && fits(rest)) return rest;
  // Beside it: "Pay date   01/03/2026". A row of headings has its values below.
  const next = line.cells[i + 1]?.text.replace(/^:\s*/, "").trim() ?? "";
  if (next && fits(next)) return next;
  const under = (below?.cells ?? []).filter((c) => c.x1 > label.x0 - 6 && c.x0 < label.x1 + 6);
  const best = under.sort((a, b) => distance(a, label) - distance(b, label)).find((c) => fits(c.text));
  return best ? best.text : "";
}

function readPage(lines: PdfLine[], dayFirst: boolean): Payslip {
  const slip: Payslip = {
    page: lines[0]!.page,
    person: "",
    employer: "",
    payDate: "",
    from: "",
    to: "",
    grossCents: 0,
    netCents: 0,
    items: [],
    addsUp: false,
  };
  let gross: number | null = null;
  let net: number | null = null;
  let blocks: Block[] = [];
  let totals: { gross?: Cell; net?: Cell } = {};
  let month = "";
  const isDate = (t: string): boolean => dateIn(t, dayFirst) !== "";
  const isWords = (t: string): boolean =>
    /[A-Za-z]{2}/.test(t) && !/\d{3}/.test(t) && !/^(company|employee|department|designation|bank)\b/i.test(t);

  lines.forEach((l, n) => {
    const below = lines[n + 1];
    l.cells.forEach((c, i) => {
      const t = c.text.trim();
      const key = t.split(":")[0]!.trim();
      if (!slip.payDate && PAY_DATE.test(key)) slip.payDate = dateIn(valueFor(c, i, l, below, isDate), dayFirst);
      else if (!slip.from && BEGINS.test(key)) slip.from = dateIn(valueFor(c, i, l, below, isDate), dayFirst);
      else if (!slip.to && ENDS.test(key)) slip.to = dateIn(valueFor(c, i, l, below, isDate), dayFirst);
      if (!slip.person && NAME.test(key)) slip.person = valueFor(c, i, l, below, isWords);
      if (!slip.employer && COMPANY.test(key)) slip.employer = valueFor(c, i, l, below, isWords);
    });
    if (!month) {
      const m = MONTH_OF.exec(l.cells.map((c) => c.text).join(" "));
      if (m) month = monthEnd(Number(m[2]), MONTHS.indexOf(m[1]!.toLowerCase()) + 1);
    }

    // A row of totals: "Gross Pay … Net Pay" with "Current …" below.
    const g = l.cells.find((c) => GROSS.test(c.text.trim()));
    const p = l.cells.find((c) => NET.test(c.text.trim()));
    if (g && p && !l.cells.some((c) => isMoney(c.text))) {
      totals = { gross: g, net: p };
      return;
    }
    if (totals.net && (/^(current|this (period|pay|month))/i.test(l.cells[0]?.text ?? "") || isMoney(l.cells[0]?.text ?? ""))) {
      const at = (h: Cell): number | null => {
        const c = l.cells.filter((x) => isMoney(x.text)).sort((a, b) => distance(a, h) - distance(b, h))[0];
        return c ? readAmount(c.text)!.cents : null;
      };
      gross ??= at(totals.gross!);
      net ??= at(totals.net);
      totals = {};
      return;
    }

    const heads = blocksOf(l, lines[n - 1]);
    if (heads) {
      blocks = heads;
      return;
    }
    // Each table reads its own part of the line.
    let from = -Infinity;
    const parts: { block: Block | null; cells: Cell[] }[] =
      blocks.length === 0
        ? [{ block: null, cells: l.cells }]
        : blocks.map((block, k) => {
            const end = k === blocks.length - 1 ? Infinity : block.end;
            const mine = l.cells.filter((c) => mid(c) > from && mid(c) <= end);
            from = end;
            return { block, cells: mine };
          });
    for (const { block, cells } of parts) {
      const money = cells.filter((c) => isMoney(c.text));
      const name = cells
        .filter((c) => !isMoney(c.text) && !isFiller(c.text))
        .map((c) => c.text)
        .join(" ")
        // The days a line is for: "Regular Pay 01/12/2026 - 01/25/2026".
        .replace(/\s*\d{1,2}\/\d{1,2}\/\d{2,4}(\s*-\s*\d{1,2}\/\d{1,2}\/\d{2,4})?/g, "")
        .replace(/\s*:$/, "")
        .trim();
      if (!name || money.length === 0) continue;
      const cents = block ? nowAmount(money, block.cols) : readAmount(money[0]!.text)!.cents;
      if (cents === null) continue;
      if (NET.test(name)) net ??= cents;
      else if (GROSS.test(name)) gross ??= cents;
      else if (block?.part && !/^total\b/i.test(name) && name.toLowerCase() !== block.title.toLowerCase())
        slip.items.push({ part: block.part, name, cents: Math.abs(cents) });
    }
  });

  const sum = (...parts: SlipPart[]): number => slip.items.filter((i) => parts.includes(i.part)).reduce((s, i) => s + i.cents, 0);
  const off = sum("tax", "before", "after", "deduction");
  slip.grossCents = gross ?? (net !== null && sum("earning") === 0 ? net + off : sum("earning"));
  slip.netCents = net ?? slip.grossCents - off;
  slip.addsUp = slip.grossCents > 0 && net !== null && Math.abs(slip.grossCents - off - slip.netCents) <= 2;
  if (!slip.payDate) slip.payDate = month || slip.to;
  return slip;
}

/** All payslips of a file, the oldest first. A page without a pay of its own is
 *  the second page of the one before it. */
export function readPayslips(words: PdfWord[], dayFirst = false): Payslip[] {
  const pages = new Map<number, PdfLine[]>();
  for (const l of pdfLines(words, true)) pages.set(l.page, [...(pages.get(l.page) ?? []), l]);
  const out: Payslip[] = [];
  let open: PdfLine[] = [];
  const add = (): void => {
    if (open.length > 0) out.push(readPage(open, dayFirst));
    open = [];
  };
  const hasPay = (ls: PdfLine[]): boolean => ls.some((l) => l.cells.some((c) => NET.test(c.text.split(":")[0]!.trim())));
  for (const ls of pages.values()) {
    if (hasPay(ls) || open.length === 0) add();
    open = [...open, ...ls];
  }
  add();
  return out.filter((s) => s.payDate !== "" && (s.grossCents > 0 || s.items.length > 0)).sort((a, b) => a.payDate.localeCompare(b.payDate));
}

// -------------------------------------------------- from payslips to the form

const RULES: Record<string, [RegExp, SlipPart[], string][]> = {
  us: [
    [/oasdi|social security|\bfica\b(?!.*med)|soc sec/i, ["tax", "deduction"], "us_ss"],
    [/medicare/i, ["tax", "deduction"], "us_med"],
    [/federal|\bfit\b|fed (w\/?h|tax|income)/i, ["tax", "deduction"], "us_fed"],
    [/state (tax|income|w\/?h)|\bsit\b|state withholding/i, ["tax", "deduction"], "us_state"],
    [/roth/i, ["before", "after", "deduction"], "us_roth401k"],
    [/401\s?\(?k\)?/i, ["before", "after", "deduction"], "us_401k"],
    [/\bhsa\b|health savings/i, ["before", "after", "deduction"], "us_hsa"],
    [/dental/i, ["before", "after", "deduction"], "us_dental"],
    [/vision/i, ["before", "after", "deduction"], "us_vision"],
    [/medical|health|\bppo\b|\bhmo\b/i, ["before", "after", "deduction"], "us_health"],
    [/\blife\b|disability|ad&d/i, ["before", "after", "deduction"], "us_life"],
    [/401\s?\(?k\)?|retirement/i, ["employer"], "us_match"],
    [/\bhsa\b|health savings/i, ["employer"], "us_emp_hsa"],
  ],
  india: [
    [/\btds\b|income tax/i, ["tax", "deduction"], "in_tds"],
    [/prof(essional)?\.? tax|\bp\.? ?tax\b/i, ["tax", "deduction"], "in_pt"],
    [/\bvpf\b|voluntary/i, ["deduction", "before", "after"], "in_vpf"],
    [/provident|\be?pf\b/i, ["deduction", "before", "after"], "in_epf"],
    [/\bnps\b|national pension/i, ["deduction", "before", "after"], "in_nps"],
    [/\besic?\b/i, ["deduction", "before", "after"], "in_esi"],
    [/insurance|mediclaim|medical/i, ["deduction", "before", "after"], "in_health"],
    [/pension scheme|\beps\b/i, ["employer"], "in_eps"],
    [/provident|\be?pf\b/i, ["employer"], "in_emp_epf"],
    [/\bnps\b/i, ["employer"], "in_emp_nps"],
    [/gratuity/i, ["employer"], "in_gratuity"],
  ],
};
/** Stock that runs through the payslip and is taken out again. */
const STOCK = /\b(rsu|stock|equity)\b.*\b(offset|tax paid|withheld|sold)\b/i;

/** The form of one paycheck: gross pay and every line printed on it. What the
 *  form has no line for keeps its printed name. */
export function formOf(slip: Payslip, type: IncomeSource["payslipType"]): { grossCents: number; lines: PayslipLine[] } {
  const lines = payslipTypeOf(type).lines.map((l) => ({ ...l }));
  for (const item of slip.items) {
    if (item.cents === 0 || item.part === "earning") continue;
    const id = (RULES[type] ?? []).find(([re, parts]) => parts.includes(item.part) && re.test(item.name))?.[2];
    const known = lines.find((l) => (id ? l.id === id : l.name.toLowerCase() === item.name.toLowerCase()));
    if (known) known.amountCents += item.cents;
    // What the employer pays besides is no part of the pay; only saving is shown.
    else if (item.part !== "employer")
      lines.push({
        id: `slip_${item.name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "_")
          .slice(0, 40)}`,
        name: item.name.slice(0, 60),
        amountCents: item.cents,
        payer: "you",
        counts: STOCK.test(item.name) ? "none" : item.part === "tax" ? "tax" : "cost",
        categoryId: null,
        ...(STOCK.test(item.name) ? { stockPassThrough: true } : {}),
      });
  }
  return { grossCents: slip.grossCents, lines };
}

/** The form that fits what is printed, or "" when nothing on it says. */
export function formTypeOf(slip: Payslip): "us" | "india" | "" {
  const all = slip.items.map((i) => i.name).join("|");
  if (/oasdi|medicare|social security|401\s?\(?k/i.test(all)) return "us";
  return /provident|\be?pf\b|\btds\b|prof(essional)?\.? tax/i.test(all) ? "india" : "";
}

const DAY = 86_400_000;
const gap = (a: string, b: string): number => Math.round((Date.parse(b) - Date.parse(a)) / DAY);

/** How often: from the days between paychecks. A payday moved by a holiday doesn't matter. */
export function rhythmOf(dates: string[]): PaySchedule {
  const gaps = dates
    .slice(1)
    .map((d, i) => gap(dates[i]!, d))
    .sort((a, b) => a - b);
  const usual = gaps[Math.floor(gaps.length / 2)] ?? 0;
  const last = dates[dates.length - 1] ?? "";
  const days = dates.map((d) => Number(d.slice(8)));
  const most = (list: number[]): number =>
    [...new Set(list)].sort((a, b) => list.filter((x) => x === b).length - list.filter((x) => x === a).length || b - a)[0] ?? 1;
  if (usual >= 6 && usual <= 8) return { kind: "weekly", anchorDate: last };
  // Twice a month is 13 to 18 days apart, every two weeks nearly always 14.
  if (usual >= 13 && usual <= 18) {
    // The payday most others line up with, not one that a holiday moved.
    const on = [...dates].reverse().find((d) => dates.filter((x) => gap(x, d) % 14 === 0).length >= dates.length * 0.8);
    if (on) return { kind: "biweekly", lastPayday: on };
    const late = most(days.filter((d) => d > 20));
    return { kind: "semimonthly", day1: most(days.filter((d) => d <= 20)), day2: late >= 28 ? "last" : late, weekendToFriday: true };
  }
  if (usual >= 27 && usual <= 32) {
    const day = most(days);
    return { kind: "monthly", day: day >= 28 ? "last" : day, weekendToFriday: true };
  }
  return { kind: "varies" };
}

export interface PayOf {
  person: string;
  employer: string;
  /** Paid out, the oldest first. */
  paychecks: Payslip[];
  /** Nothing paid out: stock, benefits. They change no budget. */
  unpaid: Payslip[];
  /** The one that stands for the others. */
  usual: Payslip;
  schedule: PaySchedule;
}

/** One entry for each person and employer in the file. The usual paycheck is the
 *  newest that has every line most of them have: late in the year some taxes and
 *  savings have reached their yearly limit, and January begins with them again. */
export function peopleOf(slips: Payslip[]): PayOf[] {
  const groups = new Map<string, Payslip[]>();
  for (const s of slips) {
    const key = `${s.person.toLowerCase()}|${s.employer.toLowerCase()}`;
    const list = groups.get(key) ?? [];
    // The same payslip twice, from two files.
    if (!list.some((x) => x.payDate === s.payDate && x.grossCents === s.grossCents && x.netCents === s.netCents)) list.push(s);
    groups.set(key, list);
  }
  return [...groups.values()].flatMap((list) => {
    const paychecks = list.filter((s) => s.netCents > 0).sort((a, b) => a.payDate.localeCompare(b.payDate));
    if (paychecks.length === 0) return [];
    const names = (s: Payslip): string[] => [...new Set(s.items.filter((i) => i.cents > 0 && i.part !== "earning").map((i) => i.name))];
    const often = [...new Set(paychecks.flatMap(names))].filter(
      (n) => paychecks.filter((s) => names(s).includes(n)).length * 2 > paychecks.length,
    );
    const nets = paychecks.map((s) => s.netCents).sort((a, b) => a - b);
    const middle = nets[Math.floor(nets.length / 2)]!;
    const usual =
      [...paychecks]
        .reverse()
        .find((s) => s.addsUp && often.every((n) => names(s).includes(n)) && Math.abs(s.netCents - middle) < middle * 0.35) ??
      paychecks[paychecks.length - 1]!;
    return [
      {
        person: list[0]!.person,
        employer: list[0]!.employer,
        paychecks,
        unpaid: list.filter((s) => s.netCents <= 0),
        usual,
        schedule: rhythmOf(paychecks.map((s) => s.payDate)),
      },
    ];
  });
}
