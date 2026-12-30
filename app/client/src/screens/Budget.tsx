import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "@space/server/actions";
import { ChevronDown, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { Fragment, type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  allTxns,
  annualInfoFor,
  annualPlanFor,
  basePlannedCents,
  billViews,
  itemsForTotals,
  kindOf,
  mainCurrencyOf,
  monthCategories,
  netMovesCents,
  plannedIncomeCents,
  type ServerCategory,
  spentByMonthCents,
} from "../adapter";
import { annualAutomaticSetAside, annualSetAsideWarning, annualYearStats, monthNameOf } from "../annual";
import { api } from "../api";
import { Bell } from "../bell";
import { CoverSheet, MovesList, useCover } from "../cover";
import { currencySymbol } from "../currency";
import { useAct, useData, useMonth } from "../data";
import { CatTile, GroupTile, OutlineButton, PeriodSwitch, Pill, PrimaryButton, ViewBySwitch } from "../design";
import { groupsOf, totalsByGroup } from "../groups";
import { itemsForMonth, itemsTotalCents, itemsYearlyTotalCents, toItem, totalGuardError } from "../items";
import { keepGet, keepSet } from "../keep";
import { type CategoryLine, formatMoney, formatMoneyCcy, hasNoBudget, isOver, type Kind, summarizeMonth } from "../money";
import { hasGivers, movesOf, netByCategory } from "../moves";
import { useNav } from "../nav";
import { patchAnnualCategory, patchMoves, patchNewCategory, patchSetPlan } from "../optimistic";
import { CategorySelect } from "../pickers";
import { PlanCurrencyNotice } from "../plan-currency";
import { addMonths, monthLabel, monthName, whenText } from "../say";
import { useSwipeDirty } from "../swipe";
import { AmountField, Button, Chips, parseAmountInput, parseBudgetInput, Sheet, SheetFoot, TextButton } from "../ui";
import { useViewBy } from "../viewby";
import { IncomeGroupCard } from "./Income";
import { ItemListPanel, ItemListRows } from "./ItemList";

const FIELDS = actionFields<typeof Actions>();

const GROUP_TITLE: Record<Kind, string> = {
  bill: "Monthly bills",
  everyday: "Everyday",
  annual: "Non-Monthly/Annual",
  irregular: "Non-Monthly/Annual",
  saving: "Saving",
  income: "Income",
  transfer: "Transfers",
};

/** C132: one small gray line under each group name saying what the
 *  group is for — the same lines the New category form shows under
 *  "What kind?" for the kind chosen. */
export const GROUP_SUBTITLE: Record<string, string> = {
  everyday: "What you choose to spend day to day",
  bill: "Recurring charges, every month",
  annual: "Yearly bills and now-and-then costs, saved for each month",
  irregular: "Yearly bills and now-and-then costs, saved for each month",
  saving: "Goals and retirement",
};

/** The design's group order on this screen: Everyday, Bills,
 *  Non-Monthly/Annual, Saving — then anything else in the shared order.
 *  Annual and Non-monthly are ONE group (C78): the "annual" entry below
 *  carries both kinds' lines (see the groups construction). */
const BUDGET_ORDER: Kind[] = ["everyday", "bill", "annual", "saving", "income", "transfer"];

/** The kinds whose lines belong to the merged Non-Monthly/Annual group. */
export const MERGED_KINDS: readonly string[] = ["annual", "irregular"];

/** The Left pill for one line. Left is always the shared calculation:
 *  this month's budget + any amount carried in − spent. "Over" applies
 *  only at a real dollar (isOver: left ≤ −$0.50) — a left of −$0.29 is
 *  the neutral paid/$0 state, never "$0 over" in red. A paid bill says
 *  Paid, anything else at $0 shows $0 in a muted pill. */
export function leftPill(
  line: CategoryLine,
  paid: boolean,
  withWords: boolean,
): { tone: "primary" | "warning" | "error" | "muted"; text: string } {
  if (hasNoBudget(line)) return { tone: "muted", text: "No budget" };
  if (isOver(line.left)) return { tone: "error", text: `${formatMoney(-line.left)} over` };
  if (line.left <= 0) {
    if (paid) return { tone: "primary", text: "Paid" };
    return { tone: "muted", text: withWords ? `${formatMoney(0)} left` : formatMoney(0) };
  }
  return { tone: "primary", text: withWords ? `${formatMoney(line.left)} left` : formatMoney(line.left) };
}

/** Nobody gave this one an amount, and nothing in it needs a look: it asks for one. */
const unset = (line: CategoryLine): boolean => hasNoBudget(line) || (line.planned === 0 && line.available === 0 && line.spent === 0);

/** A group nobody has planned an amount for, by category or as a whole. */
const unplannedGroup = (g: { lines: CategoryLine[]; totals: { planned: number } }): boolean =>
  g.totals.planned === 0 && g.lines.every(hasNoBudget);

/** Annual paid-once wording (the owner's correction, overriding the
 *  design): money set aside is NOT spent — Spent stays $0 until the bill
 *  is paid, the row reads "$500 of $1,000 saved", and the pill is the
 *  NEUTRAL "$500 to go". Never a "left"/"over" pill for set-aside. */
export function annualOncePill(toGo: number): { tone: "muted"; text: string } {
  return { tone: "muted", text: `${formatMoney(toGo)} to go` };
}

/** The design's progress bar: a rounded track, the spent share filled in
 *  evergreen (amber when the pace is fast, red when over), and a notch
 *  marking today in the current month. */
function ProgressBar({ line, todayPct, slim = false }: { line: CategoryLine; todayPct: number | null; slim?: boolean }) {
  // Without a budget there is nothing to be a part of: an empty track, no "over".
  const pct = hasNoBudget(line)
    ? 0
    : line.available > 0
      ? Math.min(100, Math.max(0, (line.spent / line.available) * 100))
      : line.spent > 0
        ? 100
        : 0;
  const fill = isOver(line.left) ? "bg-error" : line.status === "fast" ? "bg-warning" : "bg-primary";
  return (
    <div
      className={`relative w-full rounded-full bg-surface-muted ${slim ? "h-1.5" : "h-2"}`}
      role="img"
      aria-label={`${formatMoney(line.spent)} spent of ${formatMoney(line.available)}`}
    >
      <div className={`h-full rounded-full ${fill}`} style={{ width: `${pct}%` }} />
      {todayPct !== null && !unset(line) && (
        <span
          aria-hidden
          className="absolute -top-0.5 h-3 w-0.5 bg-on-surface-muted"
          style={{ left: `${todayPct * 100}%` }}
          title="Today"
        />
      )}
    </div>
  );
}

/** C127: the Budget layout is decided by the width of the app itself
 *  (this element), never by the screen or window — Muse's own bar and
 *  chat take space beside the app, so a viewport media query picks the
 *  wrong layout on a laptop. Measured with a ResizeObserver. */
function useElementWidth<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(el.clientWidth);
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return { ref, width };
}

/** The desktop table's fixed column widths (px, C127). The Category
 *  column is sized so the category NAME itself always gets at least
 *  160px: 272 − cell padding (32) − items arrow (32) − gap (4) − tile
 *  (28) − gap (10) = 166. The other fixed columns sum with it to 672;
 *  Progress takes whatever is left. When the table itself is too
 *  narrow, Progress is dropped first, then Spent — the name, Budget
 *  and Left columns never shrink and nothing is cut off. */
const TABLE_FIXED_COLS = 272 + 128 + 96 + 176; // Category + Budget + Spent + Left
const TABLE_SHOW_PROGRESS_FROM = TABLE_FIXED_COLS + 56; // progress bar needs a usable track
const TABLE_SHOW_SPENT_FROM = TABLE_FIXED_COLS + 8;

/** The scope switch's segment style, shared by the amount editor's
 *  "This month / This + future" choice wherever it appears. */
const scopeSegCls = (active: boolean) =>
  `t-label-sm rounded-sm px-2.5 py-1.5 transition-colors ${active ? "bg-surface font-bold text-on-surface shadow-[0_1px_2px_rgba(24,24,23,0.04)]" : "text-on-surface-muted hover:text-on-surface"}`;

/** A share of income: "27%", with one decimal below ten: "3.3%". */
export const pctOfIncome = (cents: number, incomeCents: number): string => {
  const p = (cents / incomeCents) * 100;
  if (p !== 0 && Math.abs(p) < 0.1) return p < 0 ? "0%" : "<0.1%";
  if (p > 100 && p < 100.5) return ">100%"; // "100%" would say that it fits
  return `${Math.abs(p) < 9.95 ? Math.round(p * 10) / 10 : Math.round(p)}%`;
};
/** How much of a line is used, as a whole percentage: "64%". */
export const pctUsedOf = (line: { spent: number; available: number }): number =>
  line.available > 0 ? Math.round((line.spent / line.available) * 100) : line.spent > 0 ? 100 : 0;

/** The small gray percentage under an amount. */
function Pct({ children }: { children: ReactNode }) {
  const empty = !children || (Array.isArray(children) && children.every((c) => !c));
  return empty ? null : <span className="t-label-sm num block font-normal text-on-surface-subtle">{children}</span>;
}

const FOLDS_KEY = "budget-folded-groups";

export function Budget() {
  const data = useData();
  const act = useAct();
  const { month, setMonth, today } = useMonth();
  const nav = useNav();
  const [editId, setEditId] = useState<string | null>(null);
  // The amount editor's state lives here (C49): the row itself stays on
  // screen while editing — only its Budget cell becomes the text box —
  // so the box and the Save/Cancel line below the row share this state.
  const [editText, setEditText] = useState("");
  const [editScope, setEditScope] = useState<"month" | "onwards">("month");
  const [editError, setEditError] = useState("");
  // C125: while the inline amount editor is open, a swipe asks first
  // instead of losing the typed amount.
  useSwipeDirty(editId !== null);
  const startEdit = (line: CategoryLine) => {
    // The "From paychecks" line (C98) is not a plan line — its amount
    // comes from the payslips, so it never opens this editor.
    if (line.id === "paycheck_saving") return;
    setEditId(line.id);
    setEditText(String(basePlannedCents(data, line.id, month) / 100));
    // A first amount is meant to stay; a change is mostly for this month.
    setEditScope(line.planned === 0 ? "onwards" : "month");
    setEditError("");
  };
  const saveEdit = async (line: CategoryLine) => {
    // C65: the box also takes a percentage of this month's planned
    // income ("5%") — it is worked out to dollars here, the dollars
    // were shown under the box while typing, and only dollars save.
    const parsedEdit = parseBudgetInput(editText, plannedIncomeCents(data, month));
    if (parsedEdit?.pct != null && plannedIncomeCents(data, month) <= 0) {
      setEditError("Add income first — a percentage needs this month's planned income.");
      return;
    }
    const cents = parsedEdit?.cents ?? null;
    // C138.8: a negative amount is allowed in a Non-Monthly/Annual
    // line — it means money coming back. Everywhere else the amount
    // stays at zero or above.
    const negativeOk = line.kind === "irregular" || line.kind === "annual";
    if (cents === null || (cents < 0 && !negativeOk)) {
      setEditError(
        cents !== null && cents < 0
          ? "A negative amount is only for a Non-Monthly/Annual line — it means money coming back."
          : "Enter an amount, like 450 or 450+25 — or a share of income, like 5%.",
      );
      return;
    }
    // C35: the typed total can never drop below the month's items —
    // "Everything else" takes the difference, and it can't go negative.
    // The editor edits the stored amount; the guard reads the shown
    // total (stored + this month's moves), as the server checks it.
    const itemsHere = itemsTotalCents(itemsForTotals(data, month, line.currency ?? mainCurrencyOf(data)), line.id, month);
    if (itemsHere > 0) {
      const guard = totalGuardError(cents + netMovesCents(data, line.id, month), itemsHere);
      if (guard) {
        setEditError(guard);
        return;
      }
    }
    const r = await act(() => api.setPlan({ categoryId: line.id, month, cents, scope: editScope }), {
      undoToast: `${line.name} is now ${formatMoney(cents)} ${editScope === "month" ? "this month" : "from now on"}.`,
      optimistic: (d) => patchSetPlan(d, { categoryId: line.id, month, cents, scope: editScope }),
      failText: `${line.name}'s amount`,
    });
    if (r) setEditId(null);
  };
  /** The text box that replaces the Budget cell while editing (C49).
   *  One focus outline only: the box's own border is the outline, and
   *  the input's global focus ring is switched off inline so the two
   *  never draw at once. Enter saves, Escape cancels. */
  const editInput = (line: CategoryLine) => (
    <label
      data-inline-editor="true"
      className="no-ring inline-flex w-20 items-center justify-end gap-1 rounded-control border border-primary bg-surface px-2 py-1"
    >
      <span className="sr-only">Amount for {line.name}</span>
      <span className="t-body-sm text-on-surface-subtle">{currencySymbol(line.currency || mainCurrencyOf(data))}</span>
      <input
        aria-label={`Amount for ${line.name}`}
        inputMode="decimal"
        autoFocus
        onFocus={(e) => e.target.select()}
        value={editText}
        onChange={(e) => {
          setEditText(e.target.value);
          setEditError("");
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            void saveEdit(line);
          }
          if (e.key === "Escape") {
            e.preventDefault();
            setEditId(null);
          }
        }}
        style={{ outline: "none" }}
        className="num no-ring t-body min-w-0 flex-1 bg-transparent px-0.5 text-right font-semibold text-on-surface"
      />
    </label>
  );
  /** The small line under an editing row: how long the change lasts,
   *  Save and Cancel (C49). */
  const editControls = (line: CategoryLine) => {
    const cat = data.categories.find((c) => c.categoryId === line.id);
    return (
      <div>
        <div className="flex flex-wrap items-center gap-2.5">
          <div
            className="inline-flex items-center rounded-control border border-outline-variant bg-surface-muted p-0.5"
            role="group"
            aria-label="How long the change lasts"
          >
            <button
              type="button"
              aria-pressed={editScope === "month"}
              onClick={() => setEditScope("month")}
              className={scopeSegCls(editScope === "month")}
            >
              This month
            </button>
            <button
              type="button"
              aria-pressed={editScope === "onwards"}
              onClick={() => setEditScope("onwards")}
              className={scopeSegCls(editScope === "onwards")}
            >
              This + future
            </button>
          </div>
          <PrimaryButton onClick={() => void saveEdit(line)}>Save</PrimaryButton>
          <OutlineButton onClick={() => setEditId(null)}>Cancel</OutlineButton>
          <span className="t-body-sm text-on-surface-subtle">
            Enter saves · Esc cancels · you can type a sum, like 450+25, or a share of income, like 5%
          </span>
        </div>
        {(() => {
          const income = plannedIncomeCents(data, month);
          const parsed = parseBudgetInput(editText, income);
          if (!parsed || parsed.pct === null) return null;
          return (
            <p className="t-body-sm num mt-1.5 font-semibold text-primary">
              {income > 0
                ? `${parsed.pct}% of ${formatMoney(income)} planned income = ${formatMoney(parsed.cents)}`
                : "Add income first — a percentage needs this month's planned income."}
            </p>
          );
        })()}
        {cat?.rollover && (
          <p className="t-body-sm mt-2 text-on-surface-muted">
            What&apos;s left rolls into next month. To start again instead, use Reset on the category page.
          </p>
        )}
        {editError && (
          <p role="alert" className="mt-1.5 text-error">
            {editError}
          </p>
        )}
      </div>
    );
  };
  const [annualEditLine, setAnnualEditLine] = useState<CategoryLine | null>(null);
  const [assignOpen, setAssignOpen] = useState(false);
  // Money moved between categories this month: covering what is over, a mark at each
  // amount it changed, and the list of it all.
  const cover = useCover(month);
  const [coverId, setCoverId] = useState("");
  const [movesOfId, setMovesOfId] = useState("");
  const moves = useMemo(() => movesOf(data, month), [data, month]);
  const moved = useMemo(() => netByCategory(moves), [moves]);
  const canCover = (l: CategoryLine): boolean =>
    isOver(l.left) && ["everyday", "bill", "irregular"].includes(l.kind) && hasGivers(summary.lines, l.id, freeCents());
  const freeCents = (): number => (incomeCents > 0 ? Math.max(0, summary.leftToAssign) : 0);
  const coverButton = (l: CategoryLine) =>
    canCover(l) && (
      <button
        type="button"
        onClick={() => setCoverId(l.id)}
        aria-label={`Cover ${l.name}`}
        className="t-label-sm min-h-8 font-semibold text-primary hover:underline"
      >
        Cover it
      </button>
    );
  const movedMark = (l: CategoryLine) => {
    const net = moved.get(l.id);
    return (
      net !== undefined && (
        <button
          type="button"
          onClick={() => setMovesOfId(l.id)}
          aria-label={`${formatMoney(Math.abs(net))} moved ${net > 0 ? "into" : "out of"} ${l.name}. Show it.`}
          className="t-label-sm num min-h-6 whitespace-nowrap text-primary hover:underline"
        >
          {formatMoney(net, { plus: true })} moved
        </button>
      )
    );
  };
  const [newCatOpen, setNewCatOpen] = useState(false);
  // On a phone the groups start folded, so the month fits on a screen or two; on
  // a wide window they start open. What somebody opened stays open here.
  const [folds, setFolds] = useState<Partial<Record<string, boolean>>>(() => {
    try {
      return JSON.parse(keepGet(FOLDS_KEY) || "{}") as Partial<Record<string, boolean>>;
    } catch {
      return {};
    }
  });
  // C141: the sections below are Types (as always) or Groups (what a
  // category is about) — one switch, remembered per surface.
  const [viewBy, setViewBy] = useViewBy("budget");
  // Item lists (C33): which categories are opened to their items. The
  // count under a category's name is the items in the viewed month.
  const [openItems, setOpenItems] = useState<ReadonlySet<string>>(new Set());
  // "Set amount" on a category's own page: its amount opens here to type in.
  const wanted = nav.route.page === "budget" ? nav.route.edit : undefined;
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, for the category that was asked for
  useEffect(() => {
    const line = wanted && summary.lines.find((l) => l.id === wanted);
    if (!line) return;
    startEdit(line);
    // The way back to this page doesn't open it again.
    history.replaceState({ ...history.state, route: { page: "budget" } }, "");
    requestAnimationFrame(() => document.querySelector("[data-inline-editor]:not(:empty)")?.scrollIntoView({ block: "center" }));
  }, [wanted]);
  const toggleItems = (id: string) =>
    setOpenItems((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const itemCounts = useMemo(() => {
    const all = (data.items ?? []).map(toItem);
    const map = new Map<string, number>();
    for (const c of data.categories) map.set(c.categoryId, itemsForMonth(all, c.categoryId, month).length);
    return map;
  }, [data, month]);

  const txns = useMemo(() => allTxns(data), [data]);
  const cats = useMemo(() => monthCategories(data, month, txns), [data, month, txns]);
  const summary = useMemo(
    () => summarizeMonth(cats, txns, plannedIncomeCents(data, month), month, today),
    [data, cats, txns, month, today],
  );
  const covering = summary.lines.find((l) => l.id === coverId);
  const bills = useMemo(
    () => billViews(data, today).filter((b) => b.due.slice(0, 7) === month || (b.due < today && !b.paid)),
    [data, today, month],
  );
  const paidByCategory = useMemo(() => {
    const map = new Map<string, boolean>();
    for (const b of bills) if (b.categoryId && b.paid) map.set(b.categoryId, true);
    return map;
  }, [bills]);
  // Annual standing for the viewed month, per category: saved and spent
  // are separate figures (never summed) — see annual.ts.
  const annualStatsById = useMemo(() => {
    const map = new Map<string, ReturnType<typeof annualYearStats>>();
    for (const c of data.categories) {
      const info = annualInfoFor(data, c, month.slice(0, 4));
      if (!info) continue;
      map.set(
        c.categoryId,
        annualYearStats(info, spentByMonthCents(data, c.categoryId, month.slice(0, 4), txns), Number(month.slice(5, 7))),
      );
    }
    return map;
  }, [data, txns, month]);
  // The year's total for each line of the merged group that is planned
  // by the month (C75): the 12 months added up — the small gray figure
  // beside a monthly amount. Year-entered Annual lines already carry
  // their yearly figure on the line itself.
  const yearlyByLineId = useMemo(() => {
    const map = new Map<string, number>();
    const year = month.slice(0, 4);
    for (const l of summary.lines) {
      if (l.kind !== "irregular" && !(l.kind === "annual" && l.entryBasis === "month")) continue;
      let sum = 0;
      for (let m = 1; m <= 12; m++) sum += basePlannedCents(data, l.id, `${year}-${String(m).padStart(2, "0")}`);
      map.set(l.id, sum);
    }
    return map;
  }, [data, summary, month]);
  // C127: layout by the app's own width. The summary cards sit beside
  // the table only when this container is wide enough that the table
  // keeps all its columns (content width ≈ app width − sidebar −
  // page padding, so this is the "below 1,200px of app width" rule
  // measured where it actually lands); below that the summary goes
  // under the table as a full-width row and the table takes the
  // whole width. Column dropping is decided by the TABLE's width.
  const { ref: layoutRef, width: layoutW } = useElementWidth<HTMLDivElement>();
  const wide = layoutW >= 1064;
  const tableW = wide ? ((layoutW - 20) * 8) / 12 : layoutW;
  const showProgress = tableW >= TABLE_SHOW_PROGRESS_FROM;
  const showSpent = tableW >= TABLE_SHOW_SPENT_FROM;
  const colCount = 3 + (showProgress ? 1 : 0) + (showSpent ? 1 : 0);

  const [y = 1970, m = 1] = month.split("-").map(Number);
  const daysInMonth = new Date(y, m, 0).getDate();
  const isCurrentMonth = month === today.slice(0, 7);
  const todayPct = isCurrentMonth ? Number(today.slice(8, 10)) / daysInMonth : null;

  const groups = BUDGET_ORDER.map((kind) => ({
    kind,
    // The merged group (C78): Annual and Non-monthly lines together,
    // under the one name. Totals are the same lines' totals either
    // way — the merge moves no money.
    lines: kind === "annual" ? summary.lines.filter((l) => MERGED_KINDS.includes(l.kind)) : summary.lines.filter((l) => l.kind === kind),
  })).filter((g) => g.lines.length > 0);
  const sectionTitle = (kind: Kind): string =>
    MERGED_KINDS.includes(kind)
      ? data.settings["section_nonmonthly"] || data.settings["section_annual"] || data.settings["section_irregular"] || GROUP_TITLE[kind]
      : data.settings[`section_${kind}`] || GROUP_TITLE[kind];
  const groupTotals = (lines: CategoryLine[]) => ({
    planned: lines.reduce((s, l) => s + l.planned, 0),
    spent: lines.reduce((s, l) => s + l.spent, 0),
    left: lines.reduce((s, l) => s + l.left, 0),
  });
  // Spending with no category yet counts against Everyday (Home's
  // everyday figure already nets it out), so the Everyday totals here
  // include it too — the two screens agree, and the group gets a
  // "Not sorted yet" row below showing where the money sits.
  const totalsFor = (kind: Kind, lines: CategoryLine[]) => {
    const t = groupTotals(lines);
    if (kind === "everyday" && summary.uncategorized > 0) {
      t.spent += summary.uncategorized;
      t.left -= summary.uncategorized;
    }
    return t;
  };
  // The merged group's totals are never one number: money still to
  // spend (spent-through Annual lines, plus what the month-planned
  // lines have left) and money still to save for paid-once bills are
  // different things and are shown separately, never added together.
  const annualTotals = (lines: CategoryLine[]) => {
    let leftToSpend = 0;
    let toSave = 0;
    for (const l of lines) {
      if (l.kind === "irregular") {
        leftToSpend += l.left;
        continue;
      }
      const st = annualStatsById.get(l.id);
      if (!st) continue;
      if (l.annualType === "once") toSave += st.toGo;
      else leftToSpend += Math.max(0, st.leftForYear);
    }
    return { leftToSpend, toSave };
  };
  const assigned = summary.lines.reduce((s, l) => s + l.planned, 0);
  const incomeCents = plannedIncomeCents(data, month);
  /** Percentages stand beside the money, never in its place: a budget as a share
   *  of this month's income, spending as a share of what there was to spend. */
  const shareOf = (cents: number): string => (incomeCents > 0 && cents !== 0 ? pctOfIncome(cents, incomeCents) : "");
  const usedOf = (spent: number, available: number): string => (available > 0 && spent !== 0 ? `${pctUsedOf({ spent, available })}%` : "");
  const monthIncomeLines = data.incomeLines.filter((l) => l.month === month);
  const incomeAddsUp = monthIncomeLines.reduce((s, l) => s + Math.round(l.planned * 100), 0) <= incomeCents + 100;
  const hasIncome = data.categories.some((c) => c.active && kindOf(c) === "income");

  // Categories with nothing planned, carried or spent this month sit behind one
  // line, so a long list starts with what matters. Until a handful of
  // categories have amounts they all show: they are what has to be filled in.
  const stillFillingIn = summary.lines.filter((l) => l.planned !== 0 || !!l.yearlyCents).length < 5;
  const [idleOpen, setIdleOpen] = useState<ReadonlySet<string>>(new Set());
  const isIdle = (l: CategoryLine): boolean =>
    !stillFillingIn &&
    l.planned === 0 &&
    l.carried === 0 &&
    l.spent === 0 &&
    !l.yearlyCents &&
    !l.unpriced &&
    l.id !== editId &&
    (itemCounts.get(l.id) ?? 0) === 0;
  const idleIn = (g: { lines: CategoryLine[] }): CategoryLine[] => {
    const idle = g.lines.filter(isIdle);
    return idle.length > 2 ? idle : [];
  };
  const shownIn = (g: { key: string; lines: CategoryLine[] }): CategoryLine[] => {
    if (idleOpen.has(g.key)) return g.lines;
    const idle = new Set(idleIn(g).map((l) => l.id));
    return g.lines.filter((l) => !idle.has(l.id));
  };
  const idleButton = (g: { key: string; lines: CategoryLine[] }) => {
    const n = idleIn(g).length;
    const open = idleOpen.has(g.key);
    return (
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setIdleOpen((s) => new Set(open ? [...s].filter((k) => k !== g.key) : [...s, g.key]))}
        className="t-label flex min-h-11 w-full items-center gap-1.5 px-4 text-left text-primary hover:bg-surface-subtle min-[900px]:px-5"
      >
        {open ? <ChevronDown size={18} aria-hidden /> : <ChevronRight size={18} aria-hidden />}
        {open ? `Hide the ${n} unused this month` : `Show ${n} unused this month`}
      </button>
    );
  };
  const phone = window.innerWidth < 900;
  const foldKey = (key: string): string => `${phone ? "phone" : "wide"}:${key}`;
  const isFolded = (key: string): boolean => folds[foldKey(key)] ?? (phone && !stillFillingIn);
  const setFold = (keys: string[], folded: boolean): void => {
    const next = { ...folds, ...Object.fromEntries(keys.map((k) => [foldKey(k), folded])) };
    setFolds(next);
    try {
      keepSet(FOLDS_KEY, JSON.stringify(next));
    } catch {
      /* applies for this visit */
    }
  };
  const overIn = (g: { lines: CategoryLine[] }): number =>
    g.lines.filter((l) => !hasNoBudget(l) && l.kind !== "saving" && isOver(l.left)).length;
  const toggleGroup = (key: string) => setFold([key], !isFolded(key));

  // C141: one section shape for both views, so the table and the
  // phone cards render either without a second copy of the rows. A
  // group section's totals come from the same lines the type view
  // sums, so the two views agree to the cent; a group budgeted as one
  // amount shows that amount as its budget and its categories show
  // spent only. Unsorted spending rides in the Other group here (it
  // rides in Everyday in the type view — either way it is counted
  // once, in exactly one section).
  interface BudgetSection {
    key: string;
    title: string;
    subtitle?: string;
    lines: CategoryLine[];
    totals: { planned: number; spent: number; left: number };
    annual: { leftToSpend: number; toSave: number } | null;
    spentOnly: boolean;
    showUnsorted: boolean;
    isSavingType: boolean;
    groupColor?: string;
  }
  const sections: BudgetSection[] = (() => {
    if (viewBy === "type") {
      return groups.map((g) => ({
        key: g.kind,
        title: sectionTitle(g.kind),
        subtitle: GROUP_SUBTITLE[g.kind],
        lines: g.lines,
        totals: totalsFor(g.kind, g.lines),
        annual: g.kind === "annual" ? annualTotals(g.lines) : null,
        spentOnly: false,
        showUnsorted: g.kind === "everyday",
        isSavingType: g.kind === "saving",
      }));
    }
    const out: BudgetSection[] = [];
    for (const [gid, bucket] of totalsByGroup(data, summary.lines)) {
      const g = bucket.group;
      const spentOnly = g.budgetAsOne && g.budgetCents != null;
      const totals = {
        planned: spentOnly ? bucket.budget : bucket.lines.reduce((s, l) => s + l.planned, 0),
        spent: bucket.spent,
        left: bucket.left,
      };
      if (gid === "other" && summary.uncategorized > 0) {
        totals.spent += summary.uncategorized;
        totals.left -= summary.uncategorized;
      }
      out.push({
        key: `group:${gid}`,
        title: g.name,
        subtitle: spentOnly ? "One budget for the whole group" : undefined,
        lines: bucket.lines,
        totals,
        annual: null,
        spentOnly,
        showUnsorted: gid === "other" && summary.uncategorized > 0,
        isSavingType: false,
        groupColor: g.color,
      });
    }
    if (summary.uncategorized > 0 && !out.some((s) => s.showUnsorted)) {
      const other = groupsOf(data).find((g) => g.id === "other");
      out.push({
        key: "group:other",
        title: other?.name ?? "Other",
        lines: [],
        totals: { planned: 0, spent: summary.uncategorized, left: -summary.uncategorized },
        annual: null,
        spentOnly: false,
        showUnsorted: true,
        isSavingType: false,
        groupColor: other?.color,
      });
    }
    return out;
  })();

  return (
    <>
      {/* Header: title, the month switcher, the year view and Add category. */}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 min-[900px]:gap-4">
          <h1 className="t-headline-lg text-on-surface">Budget</h1>
          <div className="inline-flex items-center gap-1 rounded-control border border-outline-variant bg-surface px-1.5 py-1 shadow-[0_1px_2px_rgba(24,24,23,0.04)]">
            <button
              type="button"
              aria-label="Previous month"
              onClick={() => setMonth(addMonths(month, -1))}
              className="flex h-7 w-7 items-center justify-center rounded-sm text-on-surface-muted transition-colors hover:bg-surface-subtle hover:text-on-surface"
            >
              <ChevronLeft size={18} aria-hidden />
            </button>
            <span className="t-label num px-2 text-on-surface">{monthLabel(month)}</span>
            <button
              type="button"
              aria-label="Next month"
              onClick={() => setMonth(addMonths(month, 1))}
              className="flex h-7 w-7 items-center justify-center rounded-sm text-on-surface-muted transition-colors hover:bg-surface-subtle hover:text-on-surface"
            >
              <ChevronRight size={18} aria-hidden />
            </button>
          </div>
          {summary.leftToAssign !== 0 && plannedIncomeCents(data, month) > 0 && (
            <span className="min-[900px]:hidden">
              {summary.leftToAssign > 0 ? (
                <button
                  type="button"
                  onClick={() => setAssignOpen(true)}
                  aria-label={`${formatMoney(summary.leftToAssign)} to assign — give it a place`}
                >
                  <Pill tone="primary">{formatMoney(summary.leftToAssign)} to assign</Pill>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setAssignOpen(true)}
                  aria-label={`${formatMoney(-summary.leftToAssign)} too much assigned — take money back`}
                >
                  <Pill tone="error">{formatMoney(-summary.leftToAssign)} too much assigned</Pill>
                </button>
              )}
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <PeriodSwitch period="month" onYear={() => nav.go({ page: "planner", tab: "budget", year: Number(month.slice(0, 4)) })} />
          {/* C124: Add category opens the New category form itself —
              it used to land on the Settings Categories list, one
              more tap away from the form. */}
          <PrimaryButton onClick={() => setNewCatOpen(true)}>
            <Plus size={18} aria-hidden /> Add category
          </PrimaryButton>
          <Bell />
        </div>
      </header>

      <PlanCurrencyNotice />
      {data.settings.example_plan === "yes" && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-control border border-outline-variant bg-surface px-4 py-3">
          <p className="t-body min-w-0 flex-1 basis-64 text-on-surface">
            These are example amounts. Open a category to change its amount, or to change or delete its listed items.
          </p>
          <button
            type="button"
            className="t-label min-h-11 px-2 text-primary hover:underline"
            onClick={() => void act(() => api.saveSetting({ key: "example_plan", value: "" }))}
          >
            Got it
          </button>
        </div>
      )}

      <div
        ref={layoutRef}
        className={`mt-4 flex flex-col gap-3 min-[900px]:mt-5 min-[900px]:gap-5 ${wide ? "min-[900px]:grid min-[900px]:grid-cols-12 min-[900px]:items-start" : ""}`}
      >
        {/* The table (desktop) / per-group cards (phone). Every category
            gets its own row in both — there is no collapsed everyday view. */}
        <div className={`min-w-0 ${wide ? "min-[900px]:col-span-8" : ""}`}>
          {/* C99: the Income group sits on top — one line per source
              (planned, received, difference), opening to its paydays. */}
          <div className="mb-3 min-[900px]:mb-5">
            <IncomeGroupCard month={month} />
          </div>
          {/* The two ways to look at the same list, in plain sight. */}
          <div className="mb-3 flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => {
                const anyFolded = sections.some((g) => isFolded(g.key));
                setFold(
                  sections.map((g) => g.key),
                  !anyFolded,
                );
              }}
              className="t-label min-h-9 text-primary hover:underline"
            >
              {sections.some((g) => isFolded(g.key)) ? "Open all" : "Fold all"}
            </button>
            <ViewBySwitch value={viewBy} onChange={setViewBy} />
          </div>
          {/* Desktop table */}
          <div className="card hidden overflow-hidden min-[900px]:block">
            <table className="w-full table-fixed border-collapse text-left">
              <thead>
                <tr className="border-b border-outline-variant bg-surface-subtle">
                  <th scope="col" className="t-label w-[272px] py-2.5 pr-3 pl-5 text-on-surface-muted">
                    Category
                  </th>
                  {showProgress && (
                    <th scope="col" className="t-label px-3 py-2.5 text-on-surface-muted">
                      Progress
                    </th>
                  )}
                  <th scope="col" className="t-label w-[128px] px-3 py-2.5 text-right text-on-surface-muted">
                    Budget
                    <Pct>{incomeCents > 0 ? "% of income" : "needs income"}</Pct>
                  </th>
                  {showSpent && (
                    <th scope="col" className="t-label w-24 px-3 py-2.5 text-right text-on-surface-muted">
                      Spent
                      <Pct>% used</Pct>
                    </th>
                  )}
                  <th scope="col" className="t-label w-44 py-2.5 pr-5 pl-3 text-right text-on-surface-muted">
                    Left
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant">
                {sections.map((g) => {
                  const totals = g.totals;
                  const aTotals = g.annual;
                  const isCollapsed = isFolded(g.key);
                  return [
                    <tr key={`h-${g.key}`} className="bg-surface-subtle">
                      <td colSpan={showProgress ? 2 : 1} className="py-2.5 pr-3 pl-5 align-middle">
                        <button
                          type="button"
                          aria-expanded={!isCollapsed}
                          onClick={() => toggleGroup(g.key)}
                          className="t-title inline-flex min-h-8 items-center gap-1.5 text-on-surface"
                        >
                          {isCollapsed ? (
                            <ChevronRight size={18} aria-hidden className="text-on-surface-muted" />
                          ) : (
                            <ChevronDown size={18} aria-hidden className="text-on-surface-muted" />
                          )}
                          {g.groupColor && (
                            <span aria-hidden className="size-3 shrink-0 rounded-full" style={{ backgroundColor: g.groupColor }} />
                          )}
                          {g.title}
                        </button>
                        {g.subtitle && <span className="t-body-sm block pl-6 font-normal text-on-surface-muted">{g.subtitle}</span>}
                      </td>
                      <td
                        className={`t-body-strong num px-3 py-2.5 text-right align-middle ${totals.planned === 0 ? "text-on-surface-subtle" : "text-on-surface"}`}
                      >
                        {formatMoney(totals.planned)}
                        <Pct>{shareOf(totals.planned)}</Pct>
                      </td>
                      {showSpent && (
                        <td
                          className={`t-body-strong num px-3 py-2.5 text-right align-middle ${totals.spent === 0 ? "text-on-surface-subtle" : "text-on-surface"}`}
                        >
                          {formatMoney(totals.spent)}
                          <Pct>{usedOf(totals.spent, totals.spent + totals.left)}</Pct>
                        </td>
                      )}
                      {aTotals ? (
                        <td className="num py-2 pr-5 pl-3 text-right align-middle">
                          <span className="t-body-strong block whitespace-nowrap text-on-surface">
                            {formatMoney(Math.abs(aTotals.leftToSpend))}{" "}
                            <span className="t-body-sm font-normal text-on-surface-muted">
                              {isOver(aTotals.leftToSpend) ? "over" : "left to spend"}
                            </span>
                          </span>
                          <span className="t-body-strong block whitespace-nowrap text-on-surface">
                            {formatMoney(aTotals.toSave)} <span className="t-body-sm font-normal text-on-surface-muted">still to save</span>
                          </span>
                        </td>
                      ) : (
                        <td
                          className={`t-body-strong num py-2.5 pr-5 pl-3 text-right align-middle ${isOver(totals.left) && !unplannedGroup(g) ? "text-error" : totals.left <= 0 ? "text-on-surface-muted" : "text-primary"}`}
                        >
                          {unplannedGroup(g)
                            ? "No budget"
                            : isOver(totals.left)
                              ? `${formatMoney(-totals.left)} over`
                              : formatMoney(Math.max(0, totals.left))}
                        </td>
                      )}
                    </tr>,
                    ...(!isCollapsed
                      ? shownIn(g).map((line, lineIdx) => {
                          const aStats = line.kind === "annual" ? annualStatsById.get(line.id) : undefined;
                          const pill =
                            line.annualType === "once" && aStats
                              ? annualOncePill(aStats.toGo)
                              : leftPill(line, !!paidByCategory.get(line.id), false);
                          const barLine = aStats
                            ? {
                                ...line,
                                spent: line.annualType === "once" ? aStats.saved : aStats.spentYtd,
                                available: line.yearlyCents ?? 0,
                              }
                            : line;
                          const editing = editId === line.id;
                          return [
                            <tr
                              key={line.id}
                              className={`transition-colors ${editing ? "bg-primary-container/30" : "hover:bg-surface-subtle"}`}
                            >
                              <td className="py-2.5 pr-3 pl-5 align-middle">
                                {/* The items arrow sits at the LEFT of the
                                category name (C50, as in the first
                                screen) — it used to sit by the Left
                                pill, where it read as part of the
                                money. */}
                                <span className="flex min-w-0 items-center gap-1">
                                  <button
                                    type="button"
                                    aria-expanded={openItems.has(line.id)}
                                    aria-label={
                                      openItems.has(line.id) ? `Hide the items in ${line.name}` : `Show the items in ${line.name}`
                                    }
                                    onClick={() => toggleItems(line.id)}
                                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-on-surface-muted transition-colors hover:bg-surface-muted hover:text-on-surface"
                                  >
                                    {openItems.has(line.id) ? (
                                      <ChevronDown size={18} aria-hidden />
                                    ) : (
                                      <ChevronRight size={18} aria-hidden />
                                    )}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      nav.go(line.id === "paycheck_saving" ? { page: "income" } : { page: "category", id: line.id, month })
                                    }
                                    className="flex min-h-8 min-w-0 items-center gap-2.5 text-left"
                                    aria-label={`${line.name}, ${pill.text}`}
                                  >
                                    {g.groupColor ? (
                                      <GroupTile
                                        name={line.name}
                                        kind={line.kind}
                                        color={g.groupColor}
                                        shadeIndex={lineIdx}
                                        size={28}
                                        iconSize={16}
                                      />
                                    ) : (
                                      <CatTile name={line.name} kind={line.kind} size={28} iconSize={16} />
                                    )}
                                    <span className="min-w-0">
                                      <span className="t-body block text-on-surface">{line.name}</span>
                                      {line.unpriced && (
                                        <span className="t-label-sm block font-semibold text-[var(--soon)]">
                                          No exchange rate for {line.currency} — not in the totals
                                        </span>
                                      )}
                                      {(itemCounts.get(line.id) ?? 0) > 0 && (
                                        <span className="t-label-sm line-clamp-2 break-words text-on-surface-subtle">
                                          {itemCounts.get(line.id)} {itemCounts.get(line.id) === 1 ? "item" : "items"}
                                        </span>
                                      )}
                                      {aStats ? (
                                        <span className="t-label-sm num line-clamp-2 break-words text-on-surface-subtle">
                                          {line.annualType === "once"
                                            ? `${formatMoney(aStats.saved)} of ${formatMoney(line.yearlyCents ?? 0)} saved`
                                            : `${formatMoney(Math.max(0, aStats.leftForYear))} left for the year`}
                                        </span>
                                      ) : line.carried !== 0 ? (
                                        <span className="t-label-sm num line-clamp-2 break-words text-on-surface-subtle">
                                          {formatMoney(line.carried)} carried in
                                        </span>
                                      ) : null}
                                    </span>
                                  </button>
                                </span>
                              </td>
                              {showProgress && (
                                <td className="px-3 py-2.5 align-middle">
                                  <ProgressBar line={barLine} todayPct={todayPct} />
                                </td>
                              )}
                              <td className="px-3 py-2 text-right align-middle">
                                {g.spentOnly ? (
                                  // C141: the group is budgeted as one amount —
                                  // its categories show spent only.
                                  <span className="t-body text-on-surface-subtle">—</span>
                                ) : editing ? (
                                  editInput(line)
                                ) : line.kind === "annual" && line.entryBasis !== "month" ? (
                                  // Entered by the year (C75): the box holds
                                  // the yearly amount, and the derived monthly
                                  // amount sits beside it in small gray text —
                                  // shown, never editable.
                                  <span className="inline-flex flex-col items-end gap-0.5">
                                    <button
                                      type="button"
                                      aria-label={`Change the yearly amount for ${line.name}`}
                                      onClick={() => setAnnualEditLine(line)}
                                      className="inline-flex w-24 items-center justify-end gap-1 rounded-control border border-outline-variant bg-surface-subtle px-2 py-1 transition-colors focus-within:border-primary hover:bg-surface"
                                    >
                                      <span className="t-body-sm text-on-surface-subtle">{currencySymbol(mainCurrencyOf(data))}</span>
                                      <span
                                        className={`t-body num ${(line.yearlyCents ?? 0) === 0 ? "text-on-surface-subtle" : "text-on-surface"}`}
                                      >
                                        {formatMoney(line.yearlyCents ?? 0).replace(currencySymbol(mainCurrencyOf(data)), "")}
                                      </span>
                                    </button>
                                    <span className="t-label-sm num text-on-surface-subtle">{formatMoney(line.planned)} a month</span>
                                    <Pct>{shareOf(line.planned)}</Pct>
                                  </span>
                                ) : (
                                  // Planned by the month: the box holds this
                                  // month's amount. A line of the merged
                                  // group also shows the year's sum in small
                                  // gray text (C75) — the months are its truth.
                                  <span className="inline-flex flex-col items-end gap-0.5">
                                    <button
                                      type="button"
                                      aria-label={`Change the amount for ${line.name}`}
                                      onClick={() => startEdit(line)}
                                      className="inline-flex w-20 items-center justify-end gap-1 rounded-control border border-outline-variant bg-surface-subtle px-2 py-1 transition-colors focus-within:border-primary hover:bg-surface"
                                    >
                                      <span className="t-body-sm text-on-surface-subtle">{currencySymbol(mainCurrencyOf(data))}</span>
                                      <span className={`t-body num ${line.planned === 0 ? "text-on-surface-subtle" : "text-on-surface"}`}>
                                        {formatMoney(line.planned).replace(currencySymbol(mainCurrencyOf(data)), "")}
                                      </span>
                                    </button>
                                    <Pct>{shareOf(line.planned)}</Pct>
                                    {movedMark(line)}
                                    {yearlyByLineId.has(line.id) && (
                                      <span className="t-label-sm num text-on-surface-subtle">
                                        {formatMoney(yearlyByLineId.get(line.id) ?? 0)} a year
                                      </span>
                                    )}
                                  </span>
                                )}
                              </td>
                              {showSpent && (
                                <td
                                  className={`t-body num px-3 py-2.5 text-right align-middle ${isOver(line.left) && !hasNoBudget(line) ? "text-error" : line.spent === 0 ? "text-on-surface-subtle" : "text-on-surface"}`}
                                >
                                  {formatMoney(line.spent)}
                                  {/* A bill saved up for has no "used"; a yearly amount is used over the year. */}
                                  {!g.spentOnly && line.annualType !== "once" && (
                                    <Pct>
                                      {usedOf(barLine.spent, barLine.available)}
                                      {aStats && barLine.available > 0 && barLine.spent !== 0 ? " of year" : ""}
                                    </Pct>
                                  )}
                                </td>
                              )}
                              <td className="py-2.5 pr-5 pl-3 text-right align-middle">
                                {g.spentOnly ? (
                                  <span className="t-body-strong num text-on-surface">{formatMoney(line.spent)} spent</span>
                                ) : (
                                  <span className="inline-flex flex-col items-end gap-0.5">
                                    <Pill tone={pill.tone}>{pill.text}</Pill>
                                    {coverButton(line)}
                                  </span>
                                )}
                              </td>
                            </tr>,
                            // While editing, the row above stays whole —
                            // name, bar, Spent and Left all still show —
                            // and this small line under it carries the
                            // month choice, Save and Cancel (C49).
                            ...(editing
                              ? [
                                  <tr key={`${line.id}-edit`} className="bg-primary-container/30">
                                    <td colSpan={colCount} className="py-2 pr-5 pl-[4.25rem]">
                                      {editControls(line)}
                                    </td>
                                  </tr>,
                                ]
                              : []),
                            ...(openItems.has(line.id)
                              ? [
                                  <ItemListRows
                                    key={`${line.id}-items`}
                                    line={line}
                                    month={month}
                                    today={data.today}
                                    cols={{ progress: showProgress, spent: showSpent }}
                                  />,
                                ]
                              : []),
                          ];
                        })
                      : []),
                    ...(!isCollapsed && idleIn(g).length > 0
                      ? [
                          <tr key="idle">
                            <td colSpan={3 + (showProgress ? 1 : 0) + (showSpent ? 1 : 0)} className="p-0">
                              {idleButton(g)}
                            </td>
                          </tr>,
                        ]
                      : []),
                    // The "Not sorted yet" row: spending with no category
                    // yet, counted in the Everyday totals above so this
                    // screen and Home show the same Everyday figure.
                    ...(g.showUnsorted && !isCollapsed && summary.uncategorized > 0
                      ? [
                          <tr key="not-sorted" className="transition-colors hover:bg-surface-subtle">
                            <td className="py-2.5 pr-3 pl-5 align-middle">
                              <button
                                type="button"
                                onClick={() => nav.go({ page: "review" })}
                                className="flex min-h-8 min-w-0 items-center gap-2.5 text-left"
                                aria-label={`Not sorted yet, ${formatMoney(summary.uncategorized)} spent — sort it now`}
                              >
                                <CatTile name="Not sorted yet" kind="everyday" size={28} iconSize={16} />
                                <span className="min-w-0">
                                  <span className="t-body line-clamp-2 break-words text-on-surface">Not sorted yet</span>
                                  <span className="t-label-sm line-clamp-2 break-words text-on-surface-subtle">
                                    {viewBy === "group"
                                      ? "Counts against Other until you file it"
                                      : "Counts against Everyday until you file it"}
                                  </span>
                                </span>
                              </button>
                            </td>
                            {showProgress && (
                              <td className="px-3 py-2.5 align-middle">
                                <div className="h-2 w-full rounded-full bg-surface-muted" aria-hidden />
                              </td>
                            )}
                            <td className="t-body num px-3 py-2 text-right align-middle text-on-surface-subtle">—</td>
                            {showSpent && (
                              <td className="t-body num px-3 py-2.5 text-right align-middle text-on-surface">
                                {formatMoney(summary.uncategorized)}
                              </td>
                            )}
                            <td className="py-2.5 pr-5 pl-3 text-right align-middle">
                              <Pill tone="muted">No budget</Pill>
                            </td>
                          </tr>,
                        ]
                      : []),
                  ];
                })}
              </tbody>
            </table>
          </div>

          {/* Phone: one card per group, a row per category. */}
          <div className="flex flex-col gap-3 min-[900px]:hidden">
            {sections.map((g) => {
              const totals = g.totals;
              const aTotals = g.annual;
              const isCollapsed = isFolded(g.key);
              return (
                <section key={g.key} className="card overflow-hidden">
                  <button
                    type="button"
                    aria-expanded={!isCollapsed}
                    onClick={() => toggleGroup(g.key)}
                    className="flex min-h-12 w-full items-center justify-between gap-3 border-b border-outline-variant bg-surface-subtle px-4 py-3 text-left"
                  >
                    <span className="flex flex-col">
                      <span className="t-title flex items-center gap-1.5 text-on-surface">
                        {isCollapsed ? (
                          <ChevronRight size={18} aria-hidden className="text-on-surface-muted" />
                        ) : (
                          <ChevronDown size={18} aria-hidden className="text-on-surface-muted" />
                        )}
                        {g.groupColor && (
                          <span aria-hidden className="size-3 shrink-0 rounded-full" style={{ backgroundColor: g.groupColor }} />
                        )}
                        {g.title}
                      </span>
                      {g.subtitle && <span className="t-body-sm pl-6 font-normal text-on-surface-muted">{g.subtitle}</span>}
                      {totals.planned !== 0 && (
                        <span className="t-body-sm num pl-6 font-normal text-on-surface-muted">
                          {[
                            `${formatMoney(totals.spent)} of ${formatMoney(totals.spent + totals.left)}`,
                            shareOf(totals.planned) && `${shareOf(totals.planned)} of income`,
                            // A group can be fine while one category in it is not.
                            isCollapsed && !isOver(totals.left) && overIn(g) > 0 && `${overIn(g)} over`,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      )}
                    </span>
                    {aTotals ? (
                      <span className="num shrink-0 whitespace-nowrap text-right">
                        <span className="t-body-sm block text-on-surface">
                          {formatMoney(Math.abs(aTotals.leftToSpend))}{" "}
                          <span className="font-normal text-on-surface-muted">
                            {isOver(aTotals.leftToSpend) ? "over" : "left to spend"}
                          </span>
                        </span>
                        <span className="t-body-sm block text-on-surface">
                          {formatMoney(aTotals.toSave)} <span className="font-normal text-on-surface-muted">still to save</span>
                        </span>
                      </span>
                    ) : (
                      <span
                        className={`t-body-sm num ${isOver(totals.left) && !unplannedGroup(g) ? "font-bold text-error" : "text-on-surface-muted"}`}
                      >
                        {g.isSavingType
                          ? `${formatMoney(totals.spent)} set aside`
                          : unplannedGroup(g)
                            ? `${formatMoney(totals.spent)} spent`
                            : isOver(totals.left)
                              ? `${formatMoney(-totals.left)} over`
                              : `${formatMoney(Math.max(0, totals.left))} left`}
                      </span>
                    )}
                  </button>
                  {!isCollapsed && (
                    <div className="divide-y divide-outline-variant">
                      {shownIn(g).map((line, lineIdx) => {
                        const aStats = line.kind === "annual" ? annualStatsById.get(line.id) : undefined;
                        const pill =
                          line.annualType === "once" && aStats
                            ? annualOncePill(aStats.toGo)
                            : leftPill(line, !!paidByCategory.get(line.id), true);
                        const barLine = aStats
                          ? {
                              ...line,
                              spent: line.annualType === "once" ? aStats.saved : aStats.spentYtd,
                              available: line.yearlyCents ?? 0,
                            }
                          : line;
                        const editing = editId === line.id;
                        return (
                          <Fragment key={line.id}>
                            {/* Phone rows run about 80px (C53): tighter
                              padding and gaps, the items arrow at the
                              left of the name (C50), and editing keeps
                              the whole row — only the Budget button
                              becomes the text box, with the month
                              choice, Save and Cancel on a line below
                              (C49). */}
                            <div className={`flex items-center gap-2 px-4 py-2 ${editing ? "bg-primary-container/30" : ""}`}>
                              <button
                                type="button"
                                aria-expanded={openItems.has(line.id)}
                                aria-label={openItems.has(line.id) ? `Less about ${line.name}` : `More about ${line.name}`}
                                onClick={() => toggleItems(line.id)}
                                className="-ml-2 flex size-9 shrink-0 items-center justify-center rounded-full text-on-surface-muted transition-colors hover:bg-surface-muted hover:text-on-surface"
                              >
                                {openItems.has(line.id) ? <ChevronDown size={20} aria-hidden /> : <ChevronRight size={20} aria-hidden />}
                              </button>
                              {g.groupColor ? (
                                <GroupTile
                                  name={line.name}
                                  kind={line.kind}
                                  color={g.groupColor}
                                  shadeIndex={lineIdx}
                                  size={30}
                                  iconSize={17}
                                />
                              ) : (
                                <CatTile name={line.name} kind={line.kind} size={30} iconSize={17} />
                              )}
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center justify-between gap-2">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      nav.go(line.id === "paycheck_saving" ? { page: "income" } : { page: "category", id: line.id, month })
                                    }
                                    className="t-body min-w-0 text-left font-medium text-on-surface"
                                    aria-label={`${line.name}, ${pill.text}`}
                                  >
                                    <span className="block min-w-0">
                                      <span className="line-clamp-2 break-words">{line.name}</span>
                                      {line.unpriced && (
                                        <span className="t-label-sm block font-semibold text-[var(--soon)]">
                                          No exchange rate for {line.currency} — not in the totals
                                        </span>
                                      )}
                                      {(itemCounts.get(line.id) ?? 0) > 0 && (
                                        <span className="t-label-sm block font-normal text-on-surface-subtle">
                                          {itemCounts.get(line.id)} {itemCounts.get(line.id) === 1 ? "item" : "items"}
                                        </span>
                                      )}
                                    </span>
                                  </button>
                                  {g.spentOnly ? (
                                    <span className="t-body-strong num shrink-0 text-on-surface">{formatMoney(line.spent)} spent</span>
                                  ) : unset(line) && line.kind !== "annual" && line.id !== "paycheck_saving" && !editing ? (
                                    <button
                                      type="button"
                                      aria-label={`Set the amount for ${line.name}`}
                                      onClick={() => startEdit(line)}
                                      className="t-label min-h-9 shrink-0 text-primary"
                                    >
                                      Set amount
                                    </button>
                                  ) : (
                                    <Pill tone={pill.tone}>{pill.text}</Pill>
                                  )}
                                </div>
                                <div className="mt-1.5">
                                  <ProgressBar line={barLine} todayPct={todayPct} slim />
                                </div>
                                {!g.spentOnly && (canCover(line) || moved.has(line.id)) && (
                                  <div className="mt-0.5 flex items-center justify-between gap-3">
                                    <span>{movedMark(line)}</span>
                                    {coverButton(line)}
                                  </div>
                                )}
                                {(openItems.has(line.id) || editing) && (
                                  <div className="t-body-sm num mt-1 flex items-center justify-between gap-2 text-on-surface-muted">
                                    <span className={line.spent === 0 ? "text-on-surface-subtle" : undefined}>
                                      {aStats ? (
                                        line.annualType === "once" ? (
                                          `${formatMoney(aStats.saved)} of ${formatMoney(line.yearlyCents ?? 0)} saved`
                                        ) : (
                                          `${formatMoney(aStats.spentYtd)} spent this year`
                                        )
                                      ) : (
                                        <>
                                          {formatMoney(line.spent)} spent
                                          {!g.spentOnly && line.available > 0 && line.spent > 0 ? ` · ${pctUsedOf(line)}%` : ""}
                                          {line.carried !== 0 ? ` · ${formatMoney(line.carried)} carried in` : ""}
                                        </>
                                      )}
                                    </span>
                                    {g.spentOnly ? (
                                      // C141: budgeted as one group amount — no
                                      // per-category budget to change here.
                                      <span className="t-label-sm shrink-0 text-on-surface-subtle">In the group budget</span>
                                    ) : editing ? (
                                      editInput(line)
                                    ) : line.kind === "annual" && line.entryBasis !== "month" ? (
                                      <span className="flex shrink-0 flex-col items-end">
                                        <button
                                          type="button"
                                          aria-label={`Change the yearly amount for ${line.name}`}
                                          onClick={() => setAnnualEditLine(line)}
                                          className="t-label-sm min-h-6 text-primary"
                                        >
                                          Yearly {formatMoney(line.yearlyCents ?? 0)}
                                        </button>
                                        <span className="t-label-sm text-on-surface-subtle">{formatMoney(line.planned)} a month</span>
                                        <Pct>{shareOf(line.planned) && `${shareOf(line.planned)} of income`}</Pct>
                                      </span>
                                    ) : (
                                      <span className="flex shrink-0 flex-col items-end">
                                        <button
                                          type="button"
                                          aria-label={`Change the amount for ${line.name}`}
                                          onClick={() => startEdit(line)}
                                          className="t-label-sm min-h-6 shrink-0 text-primary"
                                        >
                                          Budget {formatMoney(line.planned)}
                                        </button>
                                        <Pct>{shareOf(line.planned) && `${shareOf(line.planned)} of income`}</Pct>
                                        {yearlyByLineId.has(line.id) && (
                                          <span className="t-label-sm text-on-surface-subtle">
                                            {formatMoney(yearlyByLineId.get(line.id) ?? 0)} a year
                                          </span>
                                        )}
                                      </span>
                                    )}
                                  </div>
                                )}
                                {editing && <div className="mt-2">{editControls(line)}</div>}
                              </div>
                            </div>
                            {openItems.has(line.id) && (
                              <div className="border-t border-outline-variant bg-surface-subtle/50 px-4 py-2">
                                <ItemListPanel line={line} month={month} today={data.today} />
                              </div>
                            )}
                          </Fragment>
                        );
                      })}
                      {idleIn(g).length > 0 && idleButton(g)}
                      {g.showUnsorted && summary.uncategorized > 0 && (
                        <div className="flex items-center gap-3 px-4 py-2">
                          <CatTile name="Not sorted yet" kind="everyday" size={30} iconSize={17} />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <button
                                type="button"
                                onClick={() => nav.go({ page: "review" })}
                                className="t-body min-w-0 line-clamp-2 break-words text-left font-medium text-on-surface"
                                aria-label={`Not sorted yet, ${formatMoney(summary.uncategorized)} spent — sort it now`}
                              >
                                Not sorted yet
                              </button>
                              <Pill tone="muted">No budget</Pill>
                            </div>
                            <div className="t-body-sm num mt-1.5 flex flex-col gap-0.5 text-on-surface-muted">
                              <span>{formatMoney(summary.uncategorized)} spent</span>
                              <span className="text-on-surface-subtle">
                                {viewBy === "group"
                                  ? "Counts against Other until you file it"
                                  : "Counts against Everyday until you file it"}
                              </span>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </section>
              );
            })}
          </div>

          {/* C86: spending in categories with no planned amount. It is
              already inside every total on this screen — this group
              only names it, with a way to give it a budget. */}
          {summary.unbudgeted.length > 0 && (
            <section className="card mt-3 overflow-hidden" aria-label="Spent with no budget">
              <div className="border-b border-outline-variant bg-surface-subtle px-4 py-2.5 min-[900px]:px-5">
                <h2 className="t-title text-on-surface">Spent with no budget</h2>
                <p className="t-body-sm text-on-surface-muted">
                  This spending counts in the totals above — it just has no planned amount yet.
                </p>
              </div>
              <div className="divide-y divide-outline-variant">
                {summary.unbudgeted.map((u) => (
                  <div key={u.id} className="flex min-h-12 items-center gap-3 px-4 py-2 min-[900px]:px-5">
                    <CatTile name={u.name} kind={summary.lines.find((l) => l.id === u.id)?.kind ?? "everyday"} size={28} iconSize={16} />
                    <span className="t-body min-w-0 flex-1 line-clamp-2 break-words text-on-surface">{u.name}</span>
                    <span className="t-body num text-on-surface">{formatMoney(u.spent)} spent</span>
                    <OutlineButton onClick={() => nav.go({ page: "category", id: u.id, month })}>Set a budget</OutlineButton>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>

        {/* Right-hand cards (under the list on phones): the plan summary,
            then bills due. C127: when the app is too narrow for the
            two-column layout, this is a full-width row under the table
            — the two cards side by side on desktop widths, stacked on
            phones — never a narrow column squeezing the table. */}
        <div
          className={
            wide
              ? "flex min-w-0 flex-col gap-3 min-[900px]:col-span-4 min-[900px]:gap-5"
              : "grid min-w-0 grid-cols-1 items-start gap-3 min-[900px]:grid-cols-2 min-[900px]:gap-5"
          }
        >
          <article className="card flex flex-col gap-4 p-4 min-[900px]:p-5">
            <div className="flex flex-col gap-1 border-b border-outline-variant pb-3">
              <span className={`t-display num ${summary.leftToAssign < 0 && incomeCents > 0 ? "text-error" : "text-primary"}`}>
                {formatMoney(Math.abs(summary.leftToAssign))}
              </span>
              <p className="t-body text-on-surface-muted">
                {summary.leftToAssign > 0 ? (
                  <>
                    Left to assign for {monthName(month)} — this money{" "}
                    <span className="font-bold text-on-surface">doesn&apos;t have a place yet</span>.
                  </>
                ) : incomeCents <= 0 && summary.leftToAssign < 0 ? (
                  "Planned so far. Add your income, and the app says what is left to assign."
                ) : summary.leftToAssign < 0 ? (
                  <>
                    You&apos;ve planned <span className="font-bold text-on-surface">{formatMoney(-summary.leftToAssign)}</span> more than
                    you expect to earn.
                  </>
                ) : (
                  "All of it has a place."
                )}
              </p>
            </div>
            <div className="flex flex-col gap-2.5">
              <div className="flex items-center justify-between">
                <span className="t-body text-on-surface-muted">Monthly income</span>
                <span className={`t-body-strong num ${incomeCents === 0 ? "text-on-surface-subtle" : "text-on-surface"}`}>
                  {formatMoney(incomeCents)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="t-body text-on-surface-muted">Assigned</span>
                <span className={`t-body-strong num text-right ${assigned === 0 ? "text-on-surface-subtle" : "text-on-surface"}`}>
                  {formatMoney(assigned)}
                  <Pct>{shareOf(assigned) && `${shareOf(assigned)} of income`}</Pct>
                </span>
              </div>
            </div>
            {/* On a phone the folded groups above say the same. */}
            <div className="hidden flex-col gap-2.5 border-t border-outline-variant pt-3 min-[900px]:flex">
              <h2 className="t-title text-on-surface">{viewBy === "group" ? "Summary by group" : "Summary by type"}</h2>
              {sections.map((g) => {
                const totals = g.totals;
                return (
                  <div key={g.key} className="flex items-center justify-between py-1">
                    <span className="t-body flex items-center gap-2 text-on-surface">
                      {g.groupColor && (
                        <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: g.groupColor }} />
                      )}
                      {g.title}
                    </span>
                    <span className={`t-body num text-right ${totals.planned === 0 ? "text-on-surface-subtle" : "text-on-surface"}`}>
                      {formatMoney(totals.planned)}
                      <Pct>{shareOf(totals.planned)}</Pct>
                    </span>
                  </div>
                );
              })}
            </div>
            {hasIncome && monthIncomeLines.length > 0 && (
              <div className="hidden flex-col gap-2.5 border-t border-outline-variant pt-3 min-[900px]:flex">
                <h2 className="t-title text-on-surface">Income</h2>
                {/* An older sheet has the whole payslip here: gross, taxes and pay
                    beside each other. Together they are more than the income,
                    so only the total says something. */}
                {(incomeAddsUp ? monthIncomeLines : []).map((l, i) => (
                  <div key={`${l.line}-${i}`} className="flex items-center justify-between py-0.5">
                    <span className="t-body min-w-0 line-clamp-2 break-words text-on-surface">{l.line}</span>
                    <span className="t-body num shrink-0 text-on-surface">{formatMoney(Math.round(l.planned * 100))}</span>
                  </div>
                ))}
                {/* C124: the lines are take-home; the expected total
                    also counts paycheck saving, which is ON TOP — so
                    it gets its own line and the card adds up. */}
                {incomeCents - monthIncomeLines.reduce((s, l) => s + Math.round(l.planned * 100), 0) > 0 && (
                  <div className="flex items-center justify-between py-0.5">
                    <span className="t-body min-w-0 line-clamp-2 break-words text-on-surface">Saved from paychecks</span>
                    <span className="t-body num shrink-0 text-on-surface">
                      {formatMoney(incomeCents - monthIncomeLines.reduce((s, l) => s + Math.round(l.planned * 100), 0))}
                    </span>
                  </div>
                )}
                <p className="t-body-sm num text-on-surface-muted">Expected this month: {formatMoney(incomeCents)}</p>
              </div>
            )}
            {summary.leftToAssign > 0 && (
              <PrimaryButton className="w-full" onClick={() => setAssignOpen(true)}>
                Give it a place
              </PrimaryButton>
            )}
            {summary.leftToAssign < 0 && incomeCents > 0 && (
              <button
                type="button"
                className="min-h-11 w-full rounded-lg bg-[var(--error)] px-5 font-semibold text-[var(--page)]"
                onClick={() => setAssignOpen(true)}
              >
                Take money back
              </button>
            )}
          </article>

          {moves.length > 0 && (
            <section className="card flex flex-col gap-1 p-4 min-[900px]:p-5" aria-label="Money moved this month">
              <h2 className="t-title text-on-surface">
                Money moved {month === today.slice(0, 7) ? "this month" : `in ${monthLabel(month)}`}
              </h2>
              <p className="t-body-sm text-on-surface-muted">Between categories, for this month only. Nothing moved in the bank.</p>
              <MovesList month={month} limit={5} />
            </section>
          )}

          <article className="card flex flex-col gap-3 p-4 min-[900px]:p-5">
            <header className="flex items-center justify-between">
              <h2 className="t-title text-on-surface">Coming up</h2>
              <button type="button" onClick={() => nav.go({ page: "bills" })} className="t-label min-h-8 text-primary hover:underline">
                See the calendar
              </button>
            </header>
            {bills.length === 0 ? (
              <p className="t-body text-on-surface-muted">No recurring charges tracked yet.</p>
            ) : (
              <div className="divide-y divide-outline-variant">
                {bills.slice(0, 6).map((b) => (
                  <div key={b.id} className="flex min-h-12 items-center justify-between gap-3 py-2.5">
                    <span className="min-w-0">
                      <span className="t-body-strong line-clamp-2 break-words text-on-surface">{b.name}</span>
                      <span className="t-label-sm block text-on-surface-subtle">{b.paid ? "Paid" : `Due ${whenText(b.due, today)}`}</span>
                    </span>
                    <span className={`t-body-strong num shrink-0 ${b.amount === 0 ? "text-on-surface-subtle" : "text-on-surface"}`}>
                      {formatMoney(b.amount)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </article>
        </div>
      </div>

      <div className="mt-6 flex flex-wrap gap-3">
        <OutlineButton onClick={() => nav.go({ page: "annual" })}>Non-Monthly/Annual</OutlineButton>
        <OutlineButton onClick={() => nav.go({ page: "reports" })}>Reports</OutlineButton>
        <OutlineButton onClick={() => nav.go({ page: "close-month" })}>Close the month</OutlineButton>
      </div>

      {annualEditLine && <AnnualEditSheet line={annualEditLine} month={month} onClose={() => setAnnualEditLine(null)} />}

      <Sheet title={`Cover ${covering?.name ?? ""}`} open={covering !== undefined} onClose={() => setCoverId("")}>
        {covering && (
          <CoverSheet
            key={covering.id}
            to={covering}
            lines={summary.lines}
            free={freeCents()}
            onSave={(parts) => void cover(parts, covering).then(() => setCoverId(""))}
            onClose={() => setCoverId("")}
          />
        )}
      </Sheet>
      <Sheet
        title={`Money moved: ${summary.lines.find((l) => l.id === movesOfId)?.name ?? ""}`}
        open={movesOfId !== ""}
        onClose={() => setMovesOfId("")}
      >
        {movesOfId !== "" && (
          <>
            <p className="t-body text-on-surface-muted">
              Budgeted {formatMoney(basePlannedCents(data, movesOfId, month))}, and with the moves{" "}
              {formatMoney(summary.lines.find((l) => l.id === movesOfId)?.planned ?? 0)} for {monthLabel(month)}.
            </p>
            <div className="mt-2">
              <MovesList month={month} only={movesOfId} />
            </div>
          </>
        )}
      </Sheet>
      {assignOpen && <AssignSheet summary={summary} month={month} onClose={() => setAssignOpen(false)} />}

      {newCatOpen && <NewCategorySheet onClose={() => setNewCatOpen(false)} />}
    </>
  );
}

/** The New category form (C124), opened straight from Budget's Add
 *  category button: name, what kind, and the amount. Choosing
 *  Non-Monthly/Annual shows the same choices as that group's own
 *  Add — "a year / a month", and "Paid once a year" with a due month
 *  on a year amount. Saves go through saveCategory with the same
 *  local picture (patchNewCategory) the group's own Add uses, so
 *  they land at once, in the demo too, and a refusal says why in the
 *  sheet. */
function NewCategorySheet({ onClose }: { onClose: () => void }) {
  const act = useAct();
  const [name, setName] = useState("");
  const [kind, setKind] = useState<"everyday" | "bill" | "annual" | "saving">("everyday");
  const [text, setText] = useState("");
  const [basis, setBasis] = useState<"year" | "month">("year");
  const [paidOnce, setPaidOnce] = useState(false);
  const [dueMonth, setDueMonth] = useState(6);
  const [error, setError] = useState("");
  const cents = parseAmountInput(text);
  const isAnnual = kind === "annual";

  const save = async () => {
    if (!name.trim()) {
      setError("Give the category a name.");
      return;
    }
    if (cents === null || cents <= 0) {
      setError(isAnnual && basis === "year" ? "Enter the amount for the year." : "Enter the amount for the month.");
      return;
    }
    const trimmed = name.trim();
    const fail = (r: unknown) => {
      if (!r) setError("That didn't save — the message at the bottom of the screen says why. Nothing was added; try again.");
      return !!r;
    };
    if (isAnnual && basis === "year") {
      const r = await act(
        () =>
          api.saveCategory({
            id: "",
            name: trimmed,
            kind: paidOnce ? "bill" : "irregular",
            group: "Annual",
            yearlyCents: cents,
            annualType: paidOnce ? "once" : "through",
            dueMonth: paidOnce ? dueMonth : null,
            entryBasis: "year",
          }),
        {
          undoToast: `${trimmed} added at ${formatMoney(cents)} a year.`,
          optimistic: (d) =>
            patchNewCategory(d, {
              name: trimmed,
              kind: paidOnce ? "bill" : "irregular",
              group: "Annual",
              yearlyCents: cents,
              annualType: paidOnce ? "once" : "through",
              dueMonth: paidOnce ? dueMonth : null,
              entryBasis: "year",
            }),
          failText: `${trimmed}'s first save`,
        },
      );
      if (fail(r)) onClose();
      return;
    }
    const storedKind = isAnnual ? "irregular" : kind;
    const r = await act(
      () =>
        api.saveCategory({
          id: "",
          name: trimmed,
          kind: storedKind,
          group: "",
          monthlyCents: cents,
        }),
      {
        undoToast: `${trimmed} added at ${formatMoney(cents)} a month.`,
        optimistic: (d) => patchNewCategory(d, { name: trimmed, kind: storedKind, group: "", monthlyCents: cents }),
        failText: `${trimmed}'s first save`,
      },
    );
    if (fail(r)) onClose();
  };

  const KIND_CHOICES: { id: typeof kind; label: string }[] = [
    { id: "everyday", label: "Everyday spending" },
    { id: "bill", label: "Monthly bills" },
    { id: "annual", label: "Non-Monthly/Annual" },
    { id: "saving", label: "Saving" },
  ];

  return (
    <Sheet title="New category" open onClose={onClose}>
      <label className="block">
        <span className="font-semibold">Name</span>
        <input
          {...FIELDS.saveCategory.name}
          aria-label="Name"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setError("");
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void save();
            }
          }}
          placeholder="e.g. Groceries, Car insurance"
          className="mt-1 min-h-11 w-full rounded-control border border-outline-variant bg-surface px-3 text-on-surface outline-none focus:border-primary"
        />
      </label>
      <Chips
        legend="What kind?"
        options={KIND_CHOICES}
        value={kind}
        onChange={(k) => {
          setKind(k);
          setError("");
        }}
      />
      {GROUP_SUBTITLE[kind] && <p className="t-body-sm mt-1.5 font-normal text-on-surface-muted">{GROUP_SUBTITLE[kind]}</p>}
      <div className="mt-4 flex items-end gap-3">
        <div className="min-w-0 flex-1">
          <AmountField
            id="new-cat-amount"
            label={isAnnual && basis === "year" ? "Amount per year" : "Amount per month"}
            value={text}
            onChange={(v) => {
              setText(v);
              setError("");
            }}
            onEnter={() => void save()}
          />
        </div>
        {isAnnual && (
          <div className="flex shrink-0 items-center gap-1 pb-1" role="group" aria-label="Enter the amount by">
            {(["year", "month"] as const).map((b) => (
              <button
                key={b}
                type="button"
                aria-pressed={basis === b}
                onClick={() => {
                  if (basis === b) return;
                  if (cents !== null && cents > 0) {
                    setText(String((b === "month" ? Math.round(cents / 12) : cents * 12) / 100 || ""));
                  }
                  setBasis(b);
                  setError("");
                }}
                className={`min-h-9 rounded-full px-3 text-sm ${basis === b ? "bg-[var(--acc)] font-semibold text-white" : "border border-[var(--rule)]"}`}
              >
                {b === "year" ? "a year" : "a month"}
              </button>
            ))}
          </div>
        )}
      </div>
      {isAnnual && basis === "year" && (
        <>
          <label className="mt-4 flex min-h-11 cursor-pointer items-center gap-3">
            <input type="checkbox" checked={paidOnce} onChange={(e) => setPaidOnce(e.target.checked)} className="size-5 shrink-0" />
            <span>
              <span className="block font-semibold">Paid once a year</span>
              <span className="block text-sm text-[var(--ink-2)]">
                One bill, once a year — money is set aside for it each month. It can be added later instead.
              </span>
            </span>
          </label>
          {paidOnce && (
            <label className="mt-3 block">
              <span className="font-semibold">Due month</span>
              <select
                aria-label="Due month"
                value={dueMonth}
                onChange={(e) => setDueMonth(Number(e.target.value))}
                className="mt-1 min-h-12 w-full rounded-lg bg-[var(--wash)] px-2"
              >
                {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                  <option key={m} value={m}>
                    {monthNameOf(m)}
                  </option>
                ))}
              </select>
            </label>
          )}
        </>
      )}
      {error && (
        <p role="alert" className="mt-2 text-[var(--over)]">
          {error}
        </p>
      )}
      <SheetFoot>
        <div className="flex gap-3">
          <Button look="main" onClick={() => void save()}>
            Add the category
          </Button>
          <Button onClick={onClose}>Cancel</Button>
        </div>
      </SheetFoot>
    </Sheet>
  );
}

/** Q1 + guide 4.10: assigning starts from the money with no place yet —
 *  never from a category to take from. Short categories are offered first,
 *  each Add shows what it will do, and the whole sheet saves as one action
 *  with one Undo.
 *
 *  C126: the same sheet is also the fix when the month is BELOW zero —
 *  the money was given more places than the month has. Then it runs the
 *  other way: pick categories to take money back from, back to
 *  "unassigned", one Save and one Undo, until the month adds up again. */
function AssignSheet({ summary, month, onClose }: { summary: ReturnType<typeof summarizeMonth>; month: string; onClose: () => void }) {
  const data = useData();
  const act = useAct();
  const [draft, setDraft] = useState<{ toId: string; name: string; cents: number }[]>([]);
  const [takeDraft, setTakeDraft] = useState<{ fromId: string; name: string; cents: number }[]>([]);
  const [pick, setPick] = useState<ServerCategory | null>(null);
  const [pickText, setPickText] = useState("");
  const [error, setError] = useState("");
  const total = draft.reduce((s, d) => s + d.cents, 0);
  const remaining = summary.leftToAssign - total;

  // C126: below zero — take money back.
  const over = summary.leftToAssign < 0;
  const takeTarget = -summary.leftToAssign;
  const takeTotal = takeDraft.reduce((s, d) => s + d.cents, 0);
  const takeRemaining = takeTarget - takeTotal;
  const plannedLines = summary.lines
    .filter((l) => l.planned > 0 && !takeDraft.some((d) => d.fromId === l.id))
    .sort((a, b) => b.planned - a.planned);

  const addTake = (fromId: string, name: string, cents: number) => {
    if (cents <= 0) return;
    setTakeDraft((d) => [...d.filter((x) => x.fromId !== fromId), { fromId, name, cents: Math.min(cents, takeRemaining) }]);
    setError("");
  };

  const addTakePick = () => {
    const cents = parseAmountInput(pickText);
    if (!pick) {
      setError("Pick a category first.");
      return;
    }
    if (cents === null || cents <= 0) {
      setError("Enter an amount.");
      return;
    }
    const line = summary.lines.find((l) => l.id === pick.categoryId);
    if (!line || line.planned <= 0) {
      setError(`${pick.name} has nothing planned this month to take back.`);
      return;
    }
    if (cents > line.planned) {
      setError(`Only ${formatMoney(line.planned)} is planned for ${pick.name} this month.`);
      return;
    }
    if (cents > takeRemaining) {
      setError(`Only ${formatMoney(takeRemaining)} needs to come back.`);
      return;
    }
    addTake(pick.categoryId, pick.name, cents);
    setPick(null);
    setPickText("");
  };

  const saveTake = async () => {
    if (takeDraft.length === 0) {
      setError("Add at least one category.");
      return;
    }
    const r = await act(
      () =>
        api.moveBudget({
          month,
          moves: takeDraft.map((d) => ({ from: d.fromId, to: "unassigned", cents: d.cents })),
        }),
      {
        undoToast: `Took back ${formatMoney(takeTotal)}.`,
        optimistic: (d) =>
          patchMoves(
            d,
            month,
            takeDraft.map((x) => ({ from: x.fromId, to: "unassigned", cents: x.cents })),
          ),
      },
    );
    if (r) onClose();
  };

  if (over) {
    return (
      <Sheet title="Take money back" open onClose={onClose}>
        <p>
          You&apos;ve planned <span className="mark num font-bold">{formatMoney(takeTarget)}</span> more than you expect to earn. Take money
          back from a category and the month adds up again.
        </p>

        {plannedLines.length > 0 && (
          <>
            <p className="mt-4 font-semibold">These have the most planned</p>
            <ul className="mt-1">
              {plannedLines.slice(0, 5).map((line) => (
                <li key={line.id} className="flex min-h-12 items-center justify-between gap-3 border-b border-[var(--rule)]">
                  <span>
                    {line.name} <span className="num text-[var(--ink-2)]">{formatMoney(line.planned)} planned</span>
                  </span>
                  <Button onClick={() => addTake(line.id, line.name, Math.min(line.planned, takeRemaining))}>Add</Button>
                </li>
              ))}
            </ul>
          </>
        )}

        <p className="mt-5 font-semibold">Or any other category</p>
        <div className="mt-2">
          <CategorySelect value={pick?.categoryId ?? null} onPick={(c) => setPick(c)} />
        </div>
        <div className="mt-3 flex items-end gap-3">
          <div className="flex-1">
            <AmountField
              id="assign-take-amount"
              label="Amount"
              value={pickText}
              onChange={(v) => {
                setPickText(v);
                setError("");
              }}
            />
          </div>
          <Button onClick={addTakePick}>Add</Button>
        </div>

        {takeDraft.length > 0 && (
          <>
            <p className="mt-5 font-semibold">This will happen</p>
            <ul className="mt-1">
              {takeDraft.map((d) => (
                <li key={d.fromId} className="flex min-h-12 items-center justify-between gap-3 border-b border-[var(--rule)]">
                  <span>{d.name}</span>
                  <span className="flex items-center gap-3">
                    <span className="num font-semibold">{formatMoney(d.cents)} back</span>
                    <TextButton onClick={() => setTakeDraft((x) => x.filter((y) => y.fromId !== d.fromId))}>Take off</TextButton>
                  </span>
                </li>
              ))}
            </ul>
            <p className="num mt-2 text-[var(--ink-2)]">
              {takeRemaining > 0 ? `${formatMoney(takeRemaining)} still needs to come back.` : "That brings the month back to even."}
            </p>
          </>
        )}
        {error && (
          <p role="alert" className="mt-2 text-[var(--over)]">
            {error}
          </p>
        )}
        <SheetFoot>
          <div className="flex gap-3">
            <Button look="main" onClick={() => void saveTake()}>
              Save
            </Button>
            <Button onClick={onClose}>Not now</Button>
          </div>
        </SheetFoot>
        <p className="mt-3 text-sm text-[var(--ink-2)]">This changes the plan, not the bank.</p>
      </Sheet>
    );
  }

  const short = summary.lines
    .map((l) => ({
      line: l,
      need: l.status === "over" ? -l.left : (l.kind === "saving" || l.kind === "irregular") && l.left > 0 ? l.left : 0,
    }))
    .filter((x) => x.need > 0 && !draft.some((d) => d.toId === x.line.id))
    .sort((a, b) => b.need - a.need);

  const prevMonth = addMonths(month, -1);
  const lastMonths = data.moves.filter(
    (mv) => mv.effectiveMonth === prevMonth && mv.status === "applied" && mv.fromCategory === "unassigned",
  );

  const addDraft = (toId: string, name: string, cents: number) => {
    if (cents <= 0) return;
    setDraft((d) => [...d.filter((x) => x.toId !== toId), { toId, name, cents: Math.min(cents, remaining) }]);
    setError("");
  };

  const addPick = () => {
    const cents = parseAmountInput(pickText);
    if (!pick) {
      setError("Pick a category first.");
      return;
    }
    if (cents === null || cents <= 0) {
      setError("Enter an amount.");
      return;
    }
    if (cents > remaining) {
      setError(`Only ${formatMoney(remaining)} is left to give a place.`);
      return;
    }
    addDraft(pick.categoryId, pick.name, cents);
    setPick(null);
    setPickText("");
  };

  const doLastMonth = () => {
    let left = summary.leftToAssign;
    const next: { toId: string; name: string; cents: number }[] = [];
    for (const mv of lastMonths) {
      const cents = Math.min(Math.round(mv.amount * 100), left);
      if (cents <= 0) continue;
      const name = data.categories.find((c) => c.categoryId === mv.toCategory)?.name ?? mv.toCategory;
      next.push({ toId: mv.toCategory, name, cents });
      left -= cents;
    }
    setDraft(next);
  };

  const save = async () => {
    if (draft.length === 0) {
      setError("Add at least one category.");
      return;
    }
    const r = await act(
      () =>
        api.moveBudget({
          month,
          moves: draft.map((d) => ({ from: "unassigned", to: d.toId, cents: d.cents })),
        }),
      {
        undoToast: `Gave ${formatMoney(total)} a place.`,
        optimistic: (d) =>
          patchMoves(
            d,
            month,
            draft.map((x) => ({ from: "unassigned", to: x.toId, cents: x.cents })),
          ),
      },
    );
    if (r) onClose();
  };

  return (
    <Sheet title="Give money a place" open onClose={onClose}>
      <p>
        <span className="mark num font-bold">{formatMoney(summary.leftToAssign)}</span> doesn't have a place yet.
      </p>

      {short.length > 0 && (
        <>
          <p className="mt-4 font-semibold">These are still short</p>
          <ul className="mt-1">
            {short.map(({ line, need }) => (
              <li key={line.id} className="flex min-h-12 items-center justify-between gap-3 border-b border-[var(--rule)]">
                <span>
                  {line.name} <span className="num text-[var(--ink-2)]">{formatMoney(need)}</span>
                </span>
                <Button onClick={() => addDraft(line.id, line.name, Math.min(need, remaining))}>Add</Button>
              </li>
            ))}
          </ul>
        </>
      )}

      {lastMonths.length > 0 && draft.length === 0 && (
        <div className="mt-4">
          <TextButton onClick={doLastMonth}>Do what we did last month</TextButton>
        </div>
      )}

      <p className="mt-5 font-semibold">Or anywhere else</p>
      <div className="mt-2">
        <CategorySelect value={pick?.categoryId ?? null} onPick={(c) => setPick(c)} />
      </div>
      <div className="mt-3 flex items-end gap-3">
        <div className="flex-1">
          <AmountField
            id="assign-pick-amount"
            label="Amount"
            value={pickText}
            onChange={(v) => {
              setPickText(v);
              setError("");
            }}
          />
        </div>
        <Button onClick={addPick}>Add</Button>
      </div>

      {draft.length > 0 && (
        <>
          <p className="mt-5 font-semibold">This will happen</p>
          <ul className="mt-1">
            {draft.map((d) => (
              <li key={d.toId} className="flex min-h-12 items-center justify-between gap-3 border-b border-[var(--rule)]">
                <span>{d.name}</span>
                <span className="flex items-center gap-3">
                  <span className="num font-semibold">{formatMoney(d.cents)}</span>
                  <TextButton onClick={() => setDraft((x) => x.filter((y) => y.toId !== d.toId))}>Take off</TextButton>
                </span>
              </li>
            ))}
          </ul>
          <p className="num mt-2 text-[var(--ink-2)]">
            {remaining > 0 ? `${formatMoney(remaining)} will still have no place.` : "All of it will have a place."}
          </p>
        </>
      )}
      {error && (
        <p role="alert" className="mt-2 text-[var(--over)]">
          {error}
        </p>
      )}
      <SheetFoot>
        <div className="flex gap-3">
          <Button look="main" onClick={() => void save()}>
            Save
          </Button>
          <Button onClick={onClose}>Not now</Button>
        </div>
      </SheetFoot>
      <p className="mt-3 text-sm text-[var(--ink-2)]">This changes the plan, not the bank.</p>
    </Sheet>
  );
}

/** A category of the merged group, edited the way it was entered
 *  (C75): by the year — the monthly amount worked out from it — or by
 *  the month — each month standing on its own, the year their sum. The
 *  "a year / a month" choice sits beside the amount, the other figure
 *  shows in small gray text, and switching between them never changes
 *  the money: a switch only re-reads the same amounts the other way.
 *  A paid-once bill keeps its amount and due month, and its monthly
 *  set-aside is Automatic unless the person types their own — a short
 *  one warns plainly and still saves. Saving goes through the same
 *  saveCategory action (and its undo) as every other category change. */
export function AnnualEditSheet({ line, month, onClose }: { line: CategoryLine; month: string; onClose: () => void }) {
  const data = useData();
  const act = useAct();
  const cat = data.categories.find((c) => c.categoryId === line.id);
  const txns = useMemo(() => allTxns(data), [data]);
  // C104: when the category's amounts are typed in another currency,
  //  the sheet edits the TYPED amounts (the line's figures are the
  //  converted ones for the totals); the stored amounts are never
  //  overwritten by a converted figure.
  const catCcy = (cat?.currency ?? "").trim().toUpperCase();
  const isForeign = catCcy !== "" && catCcy !== mainCurrencyOf(data);
  const nativeYearlyCents = Math.round((cat?.yearlyAmount ?? 0) * 100);
  const [basis, setBasis] = useState<"year" | "month">(line.entryBasis === "month" ? "month" : "year");
  const [text, setText] = useState(() =>
    String(
      ((line.entryBasis === "month"
        ? isForeign
          ? basePlannedCents(data, line.id, month)
          : line.planned
        : isForeign
          ? nativeYearlyCents
          : line.yearlyCents) ?? 0) / 100,
    ),
  );
  const [type, setType] = useState<"once" | "through">(line.annualType === "through" ? "through" : "once");
  const [dueMonth, setDueMonth] = useState<number>(line.dueMonth ?? 6);
  const [scope, setScope] = useState<"month" | "onwards">("onwards");
  // The set-aside for a paid-once bill: "" = Automatic, else the typed
  // monthly amount (in the category's own currency when it has one).
  const [asideText, setAsideText] = useState(() =>
    isForeign
      ? cat?.setAsideMonthly != null
        ? String(cat.setAsideMonthly)
        : ""
      : line.setAsideCents != null
        ? String(line.setAsideCents / 100)
        : "",
  );
  const [error, setError] = useState("");
  const cents = parseAmountInput(text);
  const year = month.slice(0, 4);
  const monthIdx = Number(month.slice(5, 7)) - 1;
  const spentByMonth = useMemo(
    () => (cat ? spentByMonthCents(data, cat.categoryId, year, txns) : Array(12).fill(0)),
    [data, cat, year, txns],
  );
  // The year's monthly amounts as they stand, for the month basis'
  // gray figure: the typed amount applied where the scope puts it.
  const effectiveMonths = useMemo(() => {
    if (!cat) return Array(12).fill(0);
    return annualPlanFor(data, cat, year, txns).allocations;
  }, [data, cat, year, txns]);
  const monthBasisYear = (() => {
    if (cents == null) return null;
    let sum = 0;
    for (let i = 0; i < 12; i++) {
      sum += (scope === "onwards" ? i >= monthIdx : i === monthIdx) ? cents : (effectiveMonths[i] ?? 0);
    }
    return sum;
  })();
  const asideCents = asideText.trim() === "" ? null : parseAmountInput(asideText);
  const warning = (() => {
    if (basis !== "year" || type !== "once" || cents == null || cents <= 0) return null;
    if (asideText.trim() === "" || asideCents == null || asideCents <= 0) return null;
    return annualSetAsideWarning(
      { yearlyCents: cents, annualType: "once", dueMonth, entryBasis: "year", setAsideCents: asideCents },
      spentByMonth,
      (c) => formatMoney(c),
    );
  })();

  const save = async () => {
    if (!cat) return;
    const storedKind =
      (["bill", "everyday", "irregular", "saving", "income", "transfer"] as const).find((k) => k === cat.kind) ?? "irregular";
    if (basis === "month") {
      if (cents === null || cents < 0) {
        setError("Enter the amount for the month.");
        return;
      }
      // C35 on the monthly basis: this month's total can't drop below
      // this month's items.
      const monthItems = itemsTotalCents(itemsForTotals(data, month, cat.currency ?? mainCurrencyOf(data)), cat.categoryId, month);
      if (monthItems > 0) {
        const guard = totalGuardError(cents + netMovesCents(data, cat.categoryId, month), monthItems);
        if (guard) {
          setError(guard);
          return;
        }
      }
      // The category becomes month-entered (spent through the year —
      // a once-a-year bill is planned by the year), its stored yearly
      // figure becomes the months' sum, and the typed amount lands in
      // the plan for the chosen stretch. No month's money changes
      // except the ones the person just edited.
      const newYearly = monthBasisYear ?? line.yearlyCents ?? 0;
      const r1 = await act(
        () =>
          api.saveCategory({
            id: cat.categoryId,
            name: cat.name,
            kind: storedKind,
            group: cat.grp,
            yearlyCents: newYearly,
            annualType: "through",
            dueMonth: null,
            entryBasis: "month",
            setAsideAuto: true,
          }),
        {
          undoToast: `${cat.name} is now planned by the month.`,
          optimistic: (d) =>
            patchAnnualCategory(d, {
              id: cat.categoryId,
              yearlyCents: newYearly,
              annualType: "through",
              dueMonth: null,
              entryBasis: "month",
              setAside: "auto",
            }),
          failText: `${cat.name}'s entry`,
        },
      );
      if (!r1) return;
      const r2 = await act(() => api.setPlan({ categoryId: cat.categoryId, month, cents, scope }), {
        undoToast: `${cat.name} is now ${formatMoney(cents)} ${scope === "month" ? "this month" : "a month from now on"}.`,
        optimistic: (d) => patchSetPlan(d, { categoryId: cat.categoryId, month, cents, scope }),
        failText: `${cat.name}'s monthly amount`,
      });
      if (r2) onClose();
      return;
    }
    if (cents === null || cents <= 0) {
      setError("Enter the amount for the whole year.");
      return;
    }
    // C35 on the yearly basis: an Annual category's total is the yearly
    // amount, and its items count toward that year (a monthly item
    // counts 12 times) — the year can't be set below them.
    const yearItems = itemsYearlyTotalCents(itemsForTotals(data, month, cat.currency ?? mainCurrencyOf(data)), cat.categoryId, year);
    if (yearItems > 0) {
      const guard = totalGuardError(cents, yearItems);
      if (guard) {
        setError(guard);
        return;
      }
    }
    if (type === "once" && asideText.trim() !== "" && (asideCents == null || asideCents < 0)) {
      setError("The set-aside doesn't read as an amount — clear the box to use the automatic one.");
      return;
    }
    const setAside = type !== "once" || asideText.trim() === "" ? ("auto" as const) : asideCents!;
    const r = await act(
      () =>
        api.saveCategory({
          id: cat.categoryId,
          name: cat.name,
          kind: storedKind,
          group: cat.grp,
          yearlyCents: cents,
          annualType: type,
          dueMonth: type === "once" ? dueMonth : null,
          entryBasis: "year",
          ...(type === "once" ? (setAside === "auto" ? { setAsideAuto: true } : { setAsideCents: setAside }) : { setAsideAuto: true }),
        }),
      {
        undoToast: `${cat.name} is now ${formatMoney(cents)} a year.`,
        optimistic: (d) =>
          patchAnnualCategory(d, {
            id: cat.categoryId,
            yearlyCents: cents,
            annualType: type,
            dueMonth: type === "once" ? dueMonth : null,
            entryBasis: "year",
            ...(type === "once" ? { setAside } : { setAside: "auto" as const }),
          }),
        failText: `${cat.name}'s yearly amount`,
      },
    );
    if (r) onClose();
  };

  const segCls = (active: boolean) =>
    `t-label-sm rounded-sm px-2.5 py-1.5 transition-colors ${active ? "bg-surface font-bold text-on-surface shadow-[0_1px_2px_rgba(24,24,23,0.04)]" : "text-on-surface-muted hover:text-on-surface"}`;

  return (
    <Sheet title={`Change ${line.name}`} open onClose={onClose}>
      <div className="flex items-center justify-between gap-3">
        <span className="font-semibold">{basis === "year" ? "Amount" : "Amount for the month"}</span>
        <div
          className="inline-flex items-center rounded-control border border-outline-variant bg-surface-muted p-0.5"
          role="group"
          aria-label="Enter the amount by the year or by the month"
        >
          <button
            type="button"
            aria-pressed={basis === "year"}
            onClick={() => {
              setBasis("year");
              setText(String(((isForeign ? nativeYearlyCents : line.yearlyCents) ?? 0) / 100));
              setError("");
            }}
            className={segCls(basis === "year")}
          >
            a year
          </button>
          <button
            type="button"
            aria-pressed={basis === "month"}
            onClick={() => {
              setBasis("month");
              setText(String((isForeign ? basePlannedCents(data, line.id, month) : line.planned) / 100));
              setError("");
            }}
            className={segCls(basis === "month")}
          >
            a month
          </button>
        </div>
      </div>
      <div className="mt-2">
        <AmountField
          currency={isForeign ? catCcy : undefined}
          id="annual-amount"
          label={basis === "year" ? "Amount per year" : "Amount per month"}
          value={text}
          onChange={(v) => {
            setText(v);
            setError("");
          }}
          help={
            basis === "year"
              ? cents != null && cents > 0
                ? `${isForeign ? formatMoneyCcy(cents, catCcy) : formatMoney(cents)} a year is ${isForeign ? formatMoneyCcy(Math.round(cents / 12), catCcy) : formatMoney(Math.round(cents / 12))} a month.`
                : "The amount for the whole year. The monthly amount is worked out from it."
              : monthBasisYear != null
                ? `${formatMoney(monthBasisYear)} a year — the 12 months added up.`
                : "Each month stands on its own; the year is the months added up."
          }
          autoFocus
          onEnter={() => void save()}
        />
      </div>
      {isForeign && (
        <p className="t-body-sm mt-2 text-on-surface-muted">
          Amounts here are in {catCcy} — this category&apos;s own currency. They are stored exactly as typed; the budget totals convert them
          at each month&apos;s rate.
        </p>
      )}
      {error && (
        <p role="alert" className="mt-1 text-[var(--over)]">
          {error}
        </p>
      )}
      {basis === "month" && (
        <div className="mt-4 flex items-center gap-2.5">
          <div
            className="inline-flex items-center rounded-control border border-outline-variant bg-surface-muted p-0.5"
            role="group"
            aria-label="How long the change lasts"
          >
            <button type="button" aria-pressed={scope === "month"} onClick={() => setScope("month")} className={segCls(scope === "month")}>
              This month
            </button>
            <button
              type="button"
              aria-pressed={scope === "onwards"}
              onClick={() => setScope("onwards")}
              className={segCls(scope === "onwards")}
            >
              This + future
            </button>
          </div>
          <span className="t-body-sm text-on-surface-subtle">Single months may differ — money not used carries forward.</span>
        </div>
      )}
      {basis === "year" && (
        <>
          <fieldset className="mt-5">
            <legend className="font-semibold">How it is paid</legend>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <button
                type="button"
                aria-pressed={type === "once"}
                onClick={() => setType("once")}
                className={`min-h-11 rounded-lg border px-3 text-left ${type === "once" ? "border-[var(--acc)] bg-[var(--mark)] font-semibold" : "border-[var(--rule)]"}`}
              >
                Paid once a year
              </button>
              <button
                type="button"
                aria-pressed={type === "through"}
                onClick={() => setType("through")}
                className={`min-h-11 rounded-lg border px-3 text-left ${type === "through" ? "border-[var(--acc)] bg-[var(--mark)] font-semibold" : "border-[var(--rule)]"}`}
              >
                Spent through the year
              </button>
            </div>
          </fieldset>
          {type === "once" && (
            <>
              <label className="mt-4 block">
                <span className="font-semibold">Due month</span>
                <select
                  aria-label="Due month"
                  value={dueMonth}
                  onChange={(e) => setDueMonth(Number(e.target.value))}
                  className="mt-1 min-h-12 w-full rounded-lg bg-[var(--wash)] px-2"
                >
                  {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                    <option key={m} value={m}>
                      {monthNameOf(m)}
                    </option>
                  ))}
                </select>
              </label>
              <div className="mt-4">
                <AmountField
                  id="annual-set-aside"
                  label="Set aside each month"
                  value={asideText}
                  onChange={(v) => {
                    setAsideText(v);
                    setError("");
                  }}
                  help={
                    asideText.trim() === ""
                      ? `Automatic — ${formatMoney(annualAutomaticSetAside(cents ?? 0))} a month for a ${formatMoney(cents ?? 0)} bill. Type your own amount to use that instead.`
                      : "Your own amount. Clear the box to go back to the automatic one."
                  }
                />
                {warning && <p className="mt-2 font-semibold text-[var(--soon)]">{warning}</p>}
                {warning && (
                  <button type="button" onClick={() => setAsideText("")} className="t-label mt-1 min-h-8 text-primary hover:underline">
                    Use automatic
                  </button>
                )}
                {!warning && asideText.trim() !== "" && (
                  <button type="button" onClick={() => setAsideText("")} className="t-label mt-1 min-h-8 text-primary hover:underline">
                    Use automatic
                  </button>
                )}
              </div>
            </>
          )}
          {type === "through" && (
            <p className="num mt-4 font-semibold text-[var(--acc)]">
              {cents != null && cents > 0
                ? `${formatMoney(Math.round(cents / 12))} a month, worked out from the year`
                : "Worked out from the year"}
            </p>
          )}
        </>
      )}
      <SheetFoot>
        <Button look="main" className="w-full" onClick={() => void save()}>
          Save
        </Button>
      </SheetFoot>
    </Sheet>
  );
}
