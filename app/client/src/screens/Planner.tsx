import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "@space/server/actions";
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Pencil, SlidersHorizontal, StickyNote, Upload } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  type AppData,
  allTxns,
  annualInfoOf,
  basePlannedCents,
  convertBetweenCents,
  incomeSources,
  itemsForTotals,
  mainCurrencyOf,
  monthCategories,
  netMovesCents,
  plannedIncomeCents,
  storedCurrencyOf,
} from "../adapter";
import { api } from "../api";
import { Bell } from "../bell";
import { useAct, useData, useMonth } from "../data";
import { PeriodSwitch, ViewBySwitch } from "../design";
import { euGross } from "../euwords";
import { FileDrop, readPdf } from "../file-drop";
import { groupIdOf, groupsOf } from "../groups";
import { itemMonthlyCents, itemsForMonth } from "../items";
import { restOfScreen, useMeasuredWidth } from "../layout";
import { formatMoney, summarizeMonth } from "../money";
import { MuseInstead } from "../muse-instead";
import { useNav } from "../nav";
import { patchAnnualCategory, patchSetPlan, patchSetting } from "../optimistic";
import {
  copyOtherYear,
  goesOn,
  isOnce,
  OTHER_INCOME,
  type OtherIncome,
  otherCents,
  otherIncomeCents,
  otherNote,
  readOther,
  removeOther,
  renameOther,
  setOther,
} from "../otherincome";
import {
  countedVsArrived,
  type IncomeSource,
  isEvenedOut,
  matchDeposits,
  monthIncome,
  type PayslipLine,
  paydaysInMonth,
  takeHomeCents,
} from "../paychecks";
import { type Payslip, peopleOf, readPayslips } from "../payslips";
import {
  type CellChange,
  fillPayslip,
  fillRightChanges,
  formatPlannerPct,
  GridHistory,
  type GridStep,
  isDuplicatePayslip,
  type PayslipColumn,
  parseIncomeImport,
  parsePlannerCell,
  pasteBlockChanges,
  paycheckSavingRows,
  payslipTarget,
  plannerSummary,
  selectionStats,
  spreadYearTotal,
  takeHomeDifference,
  totalIncomeOf,
  usualAmountCents,
} from "../planner";
import { planMonth } from "../rates";
import { monthLabel, shortDate } from "../say";
import { payslipText } from "../statement";
import { AmountField, Button, ClosingDetails, parseAmountInput, Sheet, SheetFoot, TextButton } from "../ui";
import { oneOf, useKept, useViewBy } from "../viewby";
import { depositsForSources } from "./Income";
import { ItemListPanel } from "./ItemList";
import { PayslipsFound } from "./PayslipsFound";

const FIELDS = actionFields<typeof Actions>();

// The Planner (C134 + C138 + C139): the whole year like a spreadsheet,
// budget and income together, on one page with two tabs. It reads the
// SAME plan, items, paychecks and incomes as Budget and Income —
// monthCategories / plannedIncomeCents / monthIncome for every figure,
// setPlan / saveCategory / saveSetting for every save — so there is no
// second place for any number. The only things stored for the Planner
// itself are cell notes, the row order, the saving lines' Retirement /
// Goals parts, the retirement target and the "Other income" rows the
// person names (settings values, like the paycheck sources are).

const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const monthOf = (year: number, idx: number) => `${year}-${String(idx + 1).padStart(2, "0")}`;

// ---- Settings-backed planner extras ----------------------------------------

const readJson = <T,>(data: AppData, key: string, fallback: T): T => {
  try {
    const raw = data.settings[key];
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
};

// ---- Budget tab row model ----------------------------------------------------

interface PRow {
  id: string;
  name: string;
  kind: string;
  section: string;
  planned: number[];
  spent: number[];
  /** Calculated rows (paycheck lines, group/summary rows) look plain
   *  and cannot be typed in; typed rows carry the light yellow tint. */
  calc: boolean;
  annualOnceYear?: boolean; // planned by the year: a month cell asks to change the year
  item?: boolean;
}

const INPUT_CELL_BG = "bg-past-cell";

function useRestOfScreen<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  const [height, setHeight] = useState<number>();
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setHeight(restOfScreen(window.innerHeight, el.getBoundingClientRect().top + window.scrollY));
    measure();
    // What stands above it can grow: a hint, another line of buttons.
    const ro = new ResizeObserver(measure);
    ro.observe(document.body);
    window.addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);
  return { ref, height };
}

export function Planner({ tab, year: yearProp }: { tab: "budget" | "income"; year: number }) {
  const nav = useNav();
  const { today } = useMonth();
  const [year, setYear] = useState(yearProp);
  const goTab = (t: "budget" | "income", y = year) => nav.go({ page: "planner", tab: t, year: y });
  const setYearBoth = (y: number) => {
    setYear(y);
    nav.go({ page: "planner", tab, year: y });
  };
  return (
    <div data-no-swipe="true">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="t-headline-lg text-on-surface">{tab === "budget" ? "Budget" : "Income"}</h1>
          <div className="inline-flex items-center gap-1 rounded-control border border-outline-variant bg-surface px-1.5 py-1">
            <button
              type="button"
              aria-label="Previous year"
              onClick={() => setYearBoth(year - 1)}
              className="flex h-7 w-7 items-center justify-center rounded-sm text-on-surface-muted hover:bg-surface-subtle"
            >
              <ChevronLeft size={18} aria-hidden />
            </button>
            <span className="t-label num px-2 text-on-surface">{year}</span>
            <button
              type="button"
              aria-label="Next year"
              onClick={() => setYearBoth(year + 1)}
              className="flex h-7 w-7 items-center justify-center rounded-sm text-on-surface-muted hover:bg-surface-subtle"
            >
              <ChevronRight size={18} aria-hidden />
            </button>
          </div>
          <PeriodSwitch period="year" onMonth={() => nav.go({ page: tab === "budget" ? "budget" : "income" })} />
          <div
            className="inline-flex items-center rounded-control border border-outline-variant bg-surface-muted p-0.5"
            role="tablist"
            aria-label="What to plan"
          >
            {(["budget", "income"] as const).map((t) => (
              <button
                key={t}
                type="button"
                role="tab"
                aria-selected={tab === t}
                onClick={() => goTab(t)}
                className={`t-label-sm rounded-sm px-3 py-1.5 capitalize ${tab === t ? "bg-surface font-bold text-on-surface shadow-[0_1px_2px_rgba(24,24,23,0.04)]" : "text-on-surface-muted"}`}
              >
                {t === "budget" ? "Spending" : "Income"}
              </button>
            ))}
          </div>
          <Bell />
        </div>
        <CopyYear year={year} onDone={(y) => setYearBoth(y)} />
      </header>
      {tab === "budget" ? <PlannerBudget year={year} today={today} /> : <PlannerIncome year={year} today={today} />}
    </div>
  );
}

/** "Copy 2026 to 2027" (C134): same amounts, or raised by a percent.
 *  Category amounts go through setPlan for every month of the new
 *  year (Annual yearly amounts through saveCategory); paychecks carry
 *  themselves — their schedules already reach into the new year. */
function CopyYear({ year, onDone }: { year: number; onDone: (y: number) => void }) {
  const data = useData();
  const act = useAct();
  const [open, setOpen] = useState(false);
  const [raise, setRaise] = useState("");
  const run = async (factor: number) => {
    const target = year + 1;
    const changes: { categoryId: string; month: string; cents: number }[] = [];
    const txns = allTxns(data);
    const months = Array.from({ length: 12 }, (_, i) => new Set(monthCategories(data, monthOf(year, i), txns).map((l) => l.id)));
    for (const c of data.categories) {
      if (!c.active || !c.categoryId) continue;
      const info = annualInfoOf(c);
      if (info && info.entryBasis !== "month") continue; // yearly amounts carry themselves
      for (let i = 0; i < 12; i++) {
        if (!months[i]!.has(c.categoryId)) continue;
        // Without what was moved in one month, and in the category's own currency.
        changes.push({
          categoryId: c.categoryId,
          month: monthOf(target, i),
          cents: Math.round(basePlannedCents(data, c.categoryId, monthOf(year, i)) * factor),
        });
      }
    }
    const nextOther = data.settings[OTHER_INCOME] ? JSON.stringify(copyOtherYear(readOther(data.settings), year, factor)) : "";
    const r = await act(
      async () => {
        let last: unknown =
          changes.length > 0
            ? await api.setPlans({
                changes: changes.map((ch) => ({ ...ch, cents: Math.max(0, ch.cents) })),
                label: `Planned ${target} from ${year}`,
              })
            : null;
        if (nextOther) last = await api.saveSetting({ key: OTHER_INCOME, value: nextOther });
        return last as { actionId?: string };
      },
      {
        toast: `${target} is planned from ${year}${factor !== 1 ? `, raised by ${Math.round((factor - 1) * 100)}%` : ""}.`,
        optimistic: (d) => {
          let out = d;
          for (const ch of changes)
            out = patchSetPlan(out, { categoryId: ch.categoryId, month: ch.month, cents: Math.max(0, ch.cents), scope: "month" });
          if (nextOther) out = patchSetting(out, OTHER_INCOME, nextOther);
          return out;
        },
        failText: `Copying ${year} to ${target}`,
      },
    );
    if (r) {
      setOpen(false);
      onDone(target);
    }
  };
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        Copy {year} to {year + 1}
      </Button>
      <Sheet title={`Copy ${year} to ${year + 1}`} open={open} onClose={() => setOpen(false)}>
        <p className="t-body text-on-surface-muted">
          Plan {year + 1} while {year} is still running. Paychecks carry themselves — their paydays already reach into {year + 1}. What is
          planned by the year is the same every year until you change it.
        </p>
        <div className="mt-4 flex flex-col gap-2.5">
          <Button look="main" onClick={() => void run(1)}>
            Same amounts
          </Button>
          <label className="flex flex-col gap-1">
            <span className="t-label text-on-surface">Raise by (percent)</span>
            <input
              aria-label="Raise by percent"
              inputMode="decimal"
              value={raise}
              onChange={(e) => setRaise(e.target.value)}
              className="t-body num min-h-11 rounded-control border border-outline bg-surface px-3 text-on-surface"
              placeholder="3"
            />
          </label>
          <Button disabled={!(Number(raise) > 0)} onClick={() => void run(1 + Number(raise) / 100)}>
            Raise by {raise || "…"}%
          </Button>
        </div>
      </Sheet>
    </>
  );
}

// ===========================================================================
// Budget tab
// ===========================================================================

function PlannerBudget({ year, today }: { year: number; today: string }) {
  const data = useData();
  const act = useAct();
  const nav = useNav();
  const { ref: wrapRef, width: wrapW } = useMeasuredWidth<HTMLDivElement>();
  const phone = wrapW > 0 && wrapW < 700;
  const currentIdx = year === Number(today.slice(0, 4)) ? Number(today.slice(5, 7)) - 1 : -1;
  const [monthsShown, setMonthsShown] = useKept<number | null>("planner-months", null, oneOf<number | null>(null, 3, 6, 12));
  const shown = monthsShown ?? (phone ? 3 : 12);
  const [startIdx, setStartIdx] = useState(() => Math.max(0, Math.min(9, Number(today.slice(5, 7)) - 1 - 1)));
  const [pctBasis, setPctBasis] = useKept<"none" | "income" | "takehome">(
    "planner-percent",
    "takehome",
    oneOf("none", "income", "takehome"),
  );
  const [showMode, setShowMode] = useKept<"plan" | "spent" | "both">("planner-show", "plan", oneOf("plan", "spent", "both"));
  const [notesOn, setNotesOn] = useKept("planner-notes", false);
  const [viewBy, setViewBy] = useViewBy("planner");
  const [collapsed, setCollapsed] = useKept<Record<string, boolean>>("planner-folded", {}, (v) => !!v && typeof v === "object");
  const [openItems, setOpenItems] = useState<ReadonlySet<string>>(new Set());
  const [sel, setSel] = useState<{ row: number; col: number } | null>(null);
  const [selEnd, setSelEnd] = useState<{ row: number; col: number } | null>(null);
  const [editing, setEditing] = useState<{ row: number; col: number; text: string; carry: boolean } | null>(null);
  const [itemsFor, setItemsFor] = useState<{ id: string; name: string } | null>(null);
  const [editError, setEditError] = useState("");
  const [hint, setHint] = useState("");
  const [badCells, setBadCells] = useState<ReadonlySet<string>>(new Set());
  const [noteFor, setNoteFor] = useState<{ rowId: string; monthIdx: number } | null>(null);
  const [noteText, setNoteText] = useState("");
  const [yearEdit, setYearEdit] = useState<{ row: PRow; text: string; mode: "evenly" | "months-left" } | null>(null);
  const [pendingStep, setPendingStep] = useState<{
    step: { label: string; changes: CellChange[] };
    annual?: { row: PRow; yearlyCents: number };
  } | null>(null);
  const [phoneMonth, setPhoneMonth] = useState(currentIdx >= 0 ? currentIdx : 0);
  const [phoneYearTotals, setPhoneYearTotals] = useState(false);
  const historyRef = useRef(new GridHistory());
  const [, forceHist] = useState(0);
  const dragRef = useRef(false);

  const notes = readJson<Record<string, string>>(data, "planner_notes", {});
  const rowOrder = readJson<string[]>(data, "planner_row_order", []);
  const savingParts = readJson<Record<string, "retirement" | "goals">>(data, "planner_saving_parts", {});
  const retTarget = readJson<{ mode: "pct" | "cents"; value: number } | null>(data, "planner_retirement_target", null);
  const otherByMonth = useMemo(() => Array.from({ length: 12 }, (_, i) => otherIncomeCents(data.settings, monthOf(year, i))), [data, year]);

  const model = useMemo(() => {
    const txns = allTxns(data);
    const sources = incomeSources(data);
    const income: number[] = [];
    const takeHome: number[] = [];
    const paycheckSaving: number[] = [];
    const lineMap = new Map<string, PRow>();
    const order: string[] = [];
    for (let i = 0; i < 12; i++) {
      const month = monthOf(year, i);
      const mi = monthIncome(sources, month);
      income.push(plannedIncomeCents(data, month));
      takeHome.push(mi.takeHomeCents + (otherByMonth[i] ?? 0));
      paycheckSaving.push(mi.savingCents);
      const cats = monthCategories(data, month, txns);
      const summary = summarizeMonth(cats, txns, plannedIncomeCents(data, month), month, today);
      for (const line of summary.lines) {
        let row = lineMap.get(line.id);
        if (!row) {
          const cat = data.categories.find((c) => c.categoryId === line.id);
          const info = cat ? annualInfoOf(cat) : null;
          row = {
            id: line.id,
            name: line.name,
            kind: line.kind,
            section: "",
            planned: Array(12).fill(0),
            spent: Array(12).fill(0),
            calc: line.id === "paycheck_saving",
            annualOnceYear: !!info && info.entryBasis !== "month",
          };
          lineMap.set(line.id, row);
          order.push(line.id);
        }
        row.planned[i] = line.planned;
        row.spent[i] = line.spent;
      }
    }
    // Row order: the person's stored order first, then the rest as they come.
    const ordered = [...order].sort((a, b) => {
      const ia = rowOrder.indexOf(a);
      const ib = rowOrder.indexOf(b);
      return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
    });
    const rows = ordered.map((id) => lineMap.get(id)!).filter((r) => r.kind !== "income" && r.kind !== "transfer");
    const partOf = (l: { id: string; name: string }): "retirement" | "goals" => {
      if (l.id === "paycheck_saving") return "retirement";
      const chosen = savingParts[l.id];
      if (chosen) return chosen;
      const goalLinked = data.goals.some((g) => g.planCategoryId === l.id);
      return goalLinked || /goal/i.test(l.name) ? "goals" : "retirement";
    };
    const summaryCalc = plannerSummary({
      income,
      takeHome,
      paycheckSaving,
      // The "From paychecks" line is NOT passed as a line: it is the
      // paycheckSaving argument itself (plannerSummary puts it in
      // Retirement), so passing it twice would count it twice.
      lines: rows
        .filter((r) => r.id !== "paycheck_saving")
        .map((r) => ({ id: r.id, name: r.name, kind: r.kind, planned: r.planned, spent: r.spent })),
      savingPartOf: (l) => partOf(l),
    });
    // Paycheck saving lines (401(k), Roth, HSA…) as calculated rows in
    // Retirement: straight from the Income tab, never typed here.
    const paycheckRows: PRow[] = paycheckSavingRows(sources, year).map((l) => ({
      id: `payline:${l.name}`,
      name: l.name,
      kind: "saving",
      section: "retirement",
      planned: l.planned,
      spent: l.planned,
      calc: true,
    }));
    return { income, takeHome, paycheckSaving, rows, summaryCalc, paycheckRows, partOf };
  }, [data, year, today, otherByMonth, rowOrder, savingParts]);

  const { income, rows, summaryCalc } = model;
  // Twelve months of money are enough to read; percentages are a choice.
  const pctOn = pctBasis !== "none";
  const { ref: gridRef, height: gridHeight } = useRestOfScreen<HTMLDivElement>();
  const basisIncome = pctBasis === "takehome" ? model.takeHome : income;
  const basisName = pctBasis === "takehome" ? "take-home" : "income";

  // Sections in the C138.4 order (Type view) or by group (C141 switch).
  const sections = useMemo(() => {
    const catById = new Map(data.categories.map((c) => [c.categoryId, c]));
    // 401(k), Roth, HSA … are what "From paychecks" is made of, so they
    // stand right under it.
    const placePaycheckRows = (list: PRow[]) => {
      const at = list.findIndex((r) => r.id === "paycheck_saving");
      list.splice(at === -1 ? list.length : at + 1, 0, ...model.paycheckRows);
    };
    if (viewBy === "group") {
      const out: { key: string; title: string; rows: PRow[] }[] = [];
      for (const g of groupsOf(data)) {
        const grows = rows.filter((r) => {
          if (r.id === "paycheck_saving") return g.id === "saving";
          const cat = catById.get(r.id);
          return cat ? groupIdOf(data, cat) === g.id : g.id === "other";
        });
        if (g.id === "saving") placePaycheckRows(grows);
        if (grows.length) out.push({ key: `g:${g.id}`, title: g.name, rows: grows });
      }
      return out;
    }
    const bySection = (key: string) =>
      rows.filter((r) => {
        if (key === "retirement") return r.kind === "saving" && model.partOf(r) === "retirement";
        if (key === "goals-part") return r.kind === "saving" && model.partOf(r) === "goals";
        if (key === "bill") return r.kind === "bill";
        if (key === "everyday") return r.kind === "everyday";
        return r.kind === "irregular" || r.kind === "annual";
      });
    const defs: { key: string; title: string }[] = [
      { key: "retirement", title: "Retirement" },
      { key: "goals-part", title: "Goals" },
      { key: "bill", title: "Monthly bills" },
      { key: "everyday", title: "Everyday" },
      { key: "nonmonthly", title: "Non-Monthly/Annual" },
    ];
    return defs
      .map((d) => {
        const srows = bySection(d.key);
        if (d.key === "retirement") placePaycheckRows(srows);
        return { ...d, rows: srows };
      })
      .filter((s) => s.rows.length > 0);
  }, [data, rows, viewBy, model]);

  // Flat display list: summary rows, then sections with their rows and items.
  interface DRow {
    row: PRow;
    /** The line under the items that opens their list. */
    addTo?: { id: string; name: string };
    depth: number;
    sectionKey?: string;
    sectionTitle?: string;
    isSection?: boolean;
  }
  const displayRows = useMemo(() => {
    const out: DRow[] = [];
    for (const s of sections) {
      out.push({ row: sectionRowOf(s.key, s.title, s.rows), depth: 0, sectionKey: s.key, sectionTitle: s.title, isSection: true });
      if (collapsed[s.key]) continue;
      for (const r of s.rows) {
        out.push({ row: r, depth: r.id.startsWith("payline:") ? 2 : 1 });
        if (openItems.has(r.id)) {
          const items = itemsForTotals(data, data.today.slice(0, 7), mainCurrencyOf(data));
          for (const item of itemsForMonth(items, r.id, monthOf(year, 0)).concat(
            items.filter(
              (it) => it.categoryId === r.id && !itemsForMonth(items, r.id, monthOf(year, 0)).some((x) => x.itemId === it.itemId),
            ),
          )) {
            out.push({
              row: {
                id: `item:${item.itemId}`,
                name: item.name,
                kind: r.kind,
                section: "",
                planned: Array.from({ length: 12 }, (_, i) => itemMonthlyCents(item, monthOf(year, i))),
                spent: Array(12).fill(0),
                calc: true,
                item: true,
              },
              depth: 2,
            });
          }
          out.push({
            row: {
              id: `add:${r.id}`,
              name: "",
              kind: "",
              section: "",
              planned: Array(12).fill(0),
              spent: Array(12).fill(0),
              calc: true,
              item: true,
            },
            depth: 2,
            addTo: { id: r.id, name: r.name },
          });
        }
      }
    }
    return out;
  }, [sections, collapsed, openItems, data, year]);

  function sectionRowOf(key: string, title: string, all: PRow[]): PRow {
    // The pay lines are parts of "From paychecks", never on top of it.
    const srows = all.some((r) => r.id === "paycheck_saving") ? all.filter((r) => !r.id.startsWith("payline:")) : all;
    const planned = Array.from({ length: 12 }, (_, i) => srows.reduce((s, r) => s + (r.planned[i] ?? 0), 0));
    const spent = Array.from({ length: 12 }, (_, i) => srows.reduce((s, r) => s + (r.spent[i] ?? 0), 0));
    return { id: `section:${key}`, name: title, kind: "", section: key, planned, spent, calc: true };
  }

  const visibleMonths = useMemo(() => {
    const start = Math.max(0, Math.min(startIdx, 12 - shown));
    return Array.from({ length: shown }, (_, k) => start + k).filter((i) => i < 12);
  }, [startIdx, shown]);

  // ---- Saving edits -----------------------------------------------------------

  /** What to save for an amount as it is shown here: without what was moved in that
   *  month, and in the category's own currency. */
  const stored = (c: { rowId: string; monthIdx: number; after: number }): number => {
    const month = monthOf(year, c.monthIdx);
    const main = mainCurrencyOf(data);
    const own = storedCurrencyOf(data.categories.find((x) => x.categoryId === c.rowId)?.currency);
    const typed =
      own === main ? c.after : (convertBetweenCents(data, c.after, main, own, planMonth(data.rates, own, main, month)) ?? c.after);
    return typed - netMovesCents(data, c.rowId, month);
  };

  const applyChanges = async (asked: CellChange[], label: string, onwards?: { id: string; monthIdx: number; cents: number }) => {
    if (asked.length === 0) return;
    // A category planned by the year has one amount; its months follow it.
    const byYear = new Set(displayRows.filter((r) => r.row?.annualOnceYear).map((r) => r.row!.id));
    const changes = asked.filter((c) => !byYear.has(c.rowId));
    if (changes.length < asked.length)
      setHint("What is planned by the year has one amount: change its year total, and the months follow in twelve equal parts.");
    if (changes.length === 0) return;
    const less = changes.find((c) => c.after >= 0 && stored(c) < 0);
    if (less) {
      const moved = netMovesCents(data, less.rowId, monthOf(year, less.monthIdx));
      setHint(`${formatMoney(moved)} was moved here in ${MONTH_SHORT[less.monthIdx]}. Undo that move first, or plan at least as much.`);
      return;
    }
    // A closed month asks before a change (C134).
    const closedHit = changes.some((c) => (data.settings[`closed:${monthOf(year, c.monthIdx)}`] ?? "") !== "");
    if (closedHit && !pendingStep) {
      setPendingStep({ step: { label, changes } });
      return;
    }
    const step: GridStep = { label, changes };
    historyRef.current.push(step);
    forceHist((v) => v + 1);
    // One amount up to December is one change, as in the month's view.
    if (onwards) {
      const args = {
        categoryId: onwards.id,
        month: monthOf(year, onwards.monthIdx),
        cents: stored({ rowId: onwards.id, monthIdx: onwards.monthIdx, after: onwards.cents }),
        scope: "onwards" as const,
      };
      step.saved = act(() => api.setPlan(args), { toast: label, optimistic: (d) => patchSetPlan(d, args), failText: label });
      await step.saved;
      return;
    }
    const real = changes.filter((c) => !c.rowId.startsWith("payline:") && !c.rowId.startsWith("item:") && c.rowId !== "paycheck_saving");
    if (real.length === 0) return;
    step.saved = act(
      () =>
        api.setPlans({
          changes: real.map((c) => ({ categoryId: c.rowId, month: monthOf(year, c.monthIdx), cents: stored(c) })),
          label,
        }),
      {
        toast: label,
        optimistic: (d) =>
          real.reduce(
            (acc, c) => patchSetPlan(acc, { categoryId: c.rowId, month: monthOf(year, c.monthIdx), cents: stored(c), scope: "month" }),
            d,
          ),
        failText: label,
      },
    );
    await step.saved;
  };

  const saveYearly = async (id: string, yearlyCents: number, label: string) => {
    const cat = data.categories.find((c) => c.categoryId === id);
    const info = cat && annualInfoOf(cat);
    if (!cat || !info) return;
    const { annualType, dueMonth } = info;
    await act(() => api.saveCategory({ id, name: cat.name, kind: (cat.kind || "irregular") as never, yearlyCents, annualType, dueMonth }), {
      toast: label,
      optimistic: (d) => patchAnnualCategory(d, { id, yearlyCents, annualType, dueMonth }),
      failText: label,
    });
  };

  const applyAnnualYear = async (row: PRow, yearlyCents: number, label: string) => {
    const cat = data.categories.find((c) => c.categoryId === row.id);
    const info = cat && annualInfoOf(cat);
    if (!info) return;
    // Kept in the category's own currency, as the months are.
    const main = mainCurrencyOf(data);
    const own = storedCurrencyOf(cat.currency);
    const month = year === Number(today.slice(0, 4)) ? today.slice(0, 7) : monthOf(year, 0);
    const after =
      own === main
        ? yearlyCents
        : (convertBetweenCents(data, yearlyCents, main, own, planMonth(data.rates, own, main, month)) ?? yearlyCents);
    historyRef.current.push({ label, changes: [], yearly: { id: row.id, before: info.yearlyCents, after } });
    forceHist((v) => v + 1);
    await saveYearly(row.id, after, label);
  };

  const undoRedo = async (dir: "undo" | "redo") => {
    const step = dir === "undo" ? historyRef.current.undo() : historyRef.current.redo();
    forceHist((v) => v + 1);
    if (!step) return;
    if (step.yearly) {
      const { id, before, after } = step.yearly;
      return saveYearly(id, dir === "undo" ? before : after, `${dir === "undo" ? "Undid" : "Redid"}: ${step.label}`);
    }
    const inverse = step.changes.map((c) => ({ ...c, after: dir === "undo" ? c.before : c.after, before: c.after }));
    const real = inverse.filter((c) => !c.rowId.startsWith("payline:") && !c.rowId.startsWith("item:") && c.rowId !== "paycheck_saving");
    if (real.length === 0) return;
    const patch = (d: AppData) =>
      real.reduce(
        (acc, c) => patchSetPlan(acc, { categoryId: c.rowId, month: monthOf(year, c.monthIdx), cents: stored(c), scope: "month" }),
        d,
      );
    const actionId = dir === "undo" ? (await step.saved)?.actionId : undefined;
    if (actionId) {
      await act(() => api.undo({ actionId }), { toast: "Undone.", optimistic: patch, failText: `Undoing “${step.label}”` });
      return;
    }
    step.saved = act(
      () =>
        api.setPlans({
          changes: real.map((c) => ({ categoryId: c.rowId, month: monthOf(year, c.monthIdx), cents: stored(c) })),
          label: dir === "undo" ? `Undid: ${step.label}` : `Redid: ${step.label}`,
        }),
      {
        toast: dir === "undo" ? `Undid: ${step.label}` : `Redid: ${step.label}`,
        optimistic: patch,
        failText: step.label,
      },
    );
    await step.saved;
  };

  // ---- Cell editing -------------------------------------------------------------

  const rowAt = (idx: number): PRow | null => displayRows[idx]?.row ?? null;
  const isEditable = (row: PRow) => !row.calc && !row.item;

  const startEdit = (rIdx: number, monthIdx: number, initial?: string) => {
    const row = rowAt(rIdx);
    if (!row || !isEditable(row)) return;
    setSel({ row: rIdx, col: monthIdx });
    setSelEnd(null);
    setEditing({
      row: rIdx,
      col: monthIdx,
      text: initial ?? String((row.planned[monthIdx] ?? 0) / 100),
      carry: goesOn(row.planned, monthIdx),
    });
    setEditError("");
  };

  const commitEdit = async (move: "down" | "right" | "stay") => {
    if (!editing) return;
    const row = rowAt(editing.row);
    const monthIdx = editing.col;
    setEditing(null);
    if (!row) return;
    // Paid-once year-entered rows keep their own rule (C134): typing in
    // a month asks to change the year amount instead.
    if (row.annualOnceYear) {
      const parsed = parsePlannerCell(editing.text, basisIncome[monthIdx] ?? 0);
      if (parsed.cents === null) {
        setEditError(parsed.error ?? "");
        return;
      }
      const others = row.planned.reduce((s, v, i) => s + (i === monthIdx ? 0 : v), 0);
      setYearEdit({ row, text: String((others + parsed.cents) / 100), mode: "evenly" });
      setHint(`“${row.name}” is planned by the year — change the year amount and the months follow in twelve equal parts.`);
      return;
    }
    // "10%" is read as a share and saved as money.
    const parsed = parsePlannerCell(editing.text, basisIncome[monthIdx] ?? 0);
    if (parsed.cents === null) {
      setEditError(parsed.error ?? "That isn't a number.");
      return;
    }
    setEditError("");
    if (parsed.pct != null) {
      setHint(
        `${parsed.pct}% of ${MONTH_SHORT[monthIdx]}'s ${basisName} (${formatMoney(basisIncome[monthIdx] ?? 0)}) = ${formatMoney(parsed.cents)} — saved as money.`,
      );
    }
    const carry = editing.carry && monthIdx < 11;
    const centsIn = (i: number): number => (parsed.pct != null ? Math.round((parsed.pct / 100) * (basisIncome[i] ?? 0)) : parsed.cents!);
    const changes = row.planned
      .map((before, i) => ({ rowId: row.id, monthIdx: i, before, after: centsIn(i) }))
      .filter((c) => (carry ? c.monthIdx >= monthIdx : c.monthIdx === monthIdx) && c.after !== c.before);
    if (changes.length > 0) {
      const when = carry ? `${MONTH_SHORT[monthIdx]} to Dec` : MONTH_SHORT[monthIdx];
      void applyChanges(
        changes,
        `${row.name}, ${when}: ${formatMoney(parsed.cents)}`,
        carry && parsed.pct == null ? { id: row.id, monthIdx, cents: parsed.cents } : undefined,
      );
      if (parsed.cents < 0 && (row.kind === "irregular" || row.kind === "annual")) {
        setNoteFor({ rowId: row.id, monthIdx });
        setNoteText(notes[`${row.id}|${monthOf(year, monthIdx)}`] ?? "");
        setHint("Money coming back — add a note saying what it is.");
      }
    }
    if (move === "down") setSel({ row: Math.min(displayRows.length - 1, editing.row + 1), col: monthIdx });
    if (move === "right") setSel({ row: editing.row, col: Math.min(11, monthIdx + 1) });
  };

  const selectionCells = (): { rowIdx: number; monthIdx: number; row: PRow }[] => {
    if (!sel) return [];
    const end = selEnd ?? sel;
    const out: { rowIdx: number; monthIdx: number; row: PRow }[] = [];
    for (let r = Math.min(sel.row, end.row); r <= Math.max(sel.row, end.row); r++) {
      const row = rowAt(r);
      if (!row) continue;
      for (let c = Math.min(sel.col, end.col); c <= Math.max(sel.col, end.col); c++) out.push({ rowIdx: r, monthIdx: c, row });
    }
    return out;
  };
  const selStats = useMemo(() => {
    const cells = selectionCells();
    return selectionStats(
      cells.map((c) => c.row.planned[c.monthIdx] ?? 0),
      cells.map((c) => income[c.monthIdx] ?? 0),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel, selEnd, rows, income]);

  const doFillRight = () => {
    if (!sel) return;
    const row = rowAt(sel.row);
    if (!row || !isEditable(row)) return;
    const changes = fillRightChanges(row.id, sel.col, row.planned);
    void applyChanges(changes, `Filled ${row.name} right from ${MONTH_SHORT[sel.col]}`);
  };
  const doClear = () => {
    const changes: CellChange[] = [];
    for (const c of selectionCells()) {
      if (!isEditable(c.row)) continue;
      const before = c.row.planned[c.monthIdx] ?? 0;
      if (before !== 0) changes.push({ rowId: c.row.id, monthIdx: c.monthIdx, before, after: 0 });
    }
    void applyChanges(changes, "Clear to zero");
  };
  const doBackToUsual = () => {
    if (!sel) return;
    const row = rowAt(sel.row);
    if (!row || !isEditable(row)) return;
    const usual = usualAmountCents(row.planned);
    const before = row.planned[sel.col] ?? 0;
    if (before !== usual)
      void applyChanges(
        [{ rowId: row.id, monthIdx: sel.col, before, after: usual }],
        `${row.name} back to its usual ${formatMoney(usual)}`,
      );
  };

  const onPaste = (e: React.ClipboardEvent) => {
    if (editing || !sel) return;
    const text = e.clipboardData.getData("text/plain");
    if (!text.includes("\t") && !text.includes("\n")) return;
    e.preventDefault();
    const rowIds = displayRows.map((d) => d.row.id);
    const { changes, bad } = pasteBlockChanges({
      text,
      rowIds,
      startRow: sel.row,
      startMonth: sel.col,
      current: (rowId, monthIdx) =>
        rows.find((r) => r.id === rowId)?.planned[monthIdx] ?? model.paycheckRows.find((r) => r.id === rowId)?.planned[monthIdx] ?? 0,
      income,
    });
    const editable = changes.filter((c) => {
      const r = displayRows.find((d) => d.row.id === c.rowId)?.row;
      return r && isEditable(r);
    });
    setBadCells(new Set(bad.map((b) => `${rowIds[b.row]}|${b.col}`)));
    if (bad.length)
      setHint(`${bad.length} pasted cell${bad.length === 1 ? " wasn't" : "s weren't"} numbers — marked, and left as they were.`);
    void applyChanges(editable, `Pasted ${editable.length} cell${editable.length === 1 ? "" : "s"}`);
  };
  const onCopy = (e: React.ClipboardEvent) => {
    if (editing) return;
    const cells = selectionCells();
    if (cells.length === 0) return;
    e.preventDefault();
    const byRow = new Map<number, number[]>();
    for (const c of cells) byRow.set(c.rowIdx, [...(byRow.get(c.rowIdx) ?? []), c.monthIdx]);
    const text = [...byRow.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([r, cols]) => {
        const row = rowAt(r)!;
        return cols
          .sort((a, b) => a - b)
          .map((c) => String((row.planned[c] ?? 0) / 100))
          .join("\t");
      })
      .join("\n");
    e.clipboardData.setData("text/plain", text);
  };

  // After a form closes nothing has the keyboard; Ctrl+Z still means the last change here.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (document.activeElement === document.body && (e.ctrlKey || e.metaKey)) onGridKey(e);
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  });

  const onGridKey = (e: React.KeyboardEvent | KeyboardEvent) => {
    if (editing) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
      e.preventDefault();
      void undoRedo(e.shiftKey ? "redo" : "undo");
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
      e.preventDefault();
      void undoRedo("redo");
      return;
    }
    if (!sel || e.currentTarget === document) return;
    const move = (dr: number, dc: number) =>
      setSel({ row: Math.max(0, Math.min(displayRows.length - 1, sel.row + dr)), col: Math.max(0, Math.min(11, sel.col + dc)) });
    if (e.key === "ArrowDown") {
      e.preventDefault();
      move(1, 0);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      move(-1, 0);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      move(0, 1);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      move(0, -1);
    } else if (e.key === "Enter") {
      e.preventDefault();
      startEdit(sel.row, sel.col);
    } else if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      doClear();
    } else if (e.key.toLowerCase() === "n") {
      const row = rowAt(sel.row);
      if (row) {
        setNoteFor({ rowId: row.id, monthIdx: sel.col });
        setNoteText(notes[`${row.id}|${monthOf(year, sel.col)}`] ?? "");
      }
    } else if (/^[0-9.=(%$-]$/.test(e.key)) {
      startEdit(sel.row, sel.col, e.key);
    }
  };

  const saveNote = async () => {
    if (!noteFor) return;
    const key = `${noteFor.rowId}|${monthOf(year, noteFor.monthIdx)}`;
    const next = { ...notes, [key]: noteText };
    if (!noteText.trim()) delete next[key];
    await act(() => api.saveSetting({ key: "planner_notes", value: JSON.stringify(next) }), {
      optimistic: (d) => patchSetting(d, "planner_notes", JSON.stringify(next)),
      toast: "Note saved.",
      failText: "The note",
    });
    setNoteFor(null);
  };

  const moveRow = async (rowId: string, dir: -1 | 1) => {
    const ids = rows.map((r) => r.id);
    const i = ids.indexOf(rowId);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j]!, ids[i]!];
    await act(() => api.saveSetting({ key: "planner_row_order", value: JSON.stringify(ids) }), {
      optimistic: (d) => patchSetting(d, "planner_row_order", JSON.stringify(ids)),
      toast: "Row order saved.",
      failText: "The row order",
    });
  };

  const setPart = async (row: PRow, part: "retirement" | "goals") => {
    const next = { ...savingParts, [row.id]: part };
    await act(() => api.saveSetting({ key: "planner_saving_parts", value: JSON.stringify(next) }), {
      optimistic: (d) => patchSetting(d, "planner_saving_parts", JSON.stringify(next)),
      toast: `${row.name} counts under ${part === "retirement" ? "Retirement" : "Goals"} — Saving itself doesn't move.`,
      failText: "The saving part",
    });
  };

  // ---- Rendering helpers -------------------------------------------------------

  const pctCell = (cents: number, monthIdx: number) => formatPlannerPct(cents, basisIncome[monthIdx] ?? 0);
  const yearPct = (cents: number) =>
    formatPlannerPct(
      cents,
      basisIncome.reduce((s, v) => s + v, 0),
    );
  const cellKey = (rowId: string, monthIdx: number) => `${rowId}|${monthIdx}`;
  const inSelection = (r: number, c: number) => {
    if (!sel) return false;
    const end = selEnd ?? sel;
    return (
      r >= Math.min(sel.row, end.row) &&
      r <= Math.max(sel.row, end.row) &&
      c >= Math.min(sel.col, end.col) &&
      c <= Math.max(sel.col, end.col)
    );
  };

  // Rows that only repeat another one, or are empty all year, say nothing.
  const says = (r: { key: string; planned: number[] }): boolean =>
    r.key === "takehome"
      ? r.planned.some((v, i) => v !== (income[i] ?? 0))
      : r.key === "paycheck-saving"
        ? r.planned.some((v) => v !== 0)
        : true;
  const noIncome = visibleMonths.some((i) => (basisIncome[i] ?? 0) <= 0);
  const summaryRowsRender = summaryCalc.rows.filter(says).map(
    (r) =>
      ({
        id: `sum:${r.key}`,
        name: r.label,
        planned: r.planned,
        spent: Array(12).fill(0),
        calc: true,
        kind: r.key,
        section: "",
      }) as PRow,
  );
  const retPlanned = summaryCalc.retirement.planned;
  const retYear = retPlanned.reduce((s, v) => s + v, 0);
  const retTargetCents = retTarget
    ? retTarget.mode === "pct"
      ? Math.round((retTarget.value / 100) * income.reduce((s, v) => s + v, 0))
      : retTarget.value
    : null;

  const renderAmountCell = (row: PRow, rIdx: number, monthIdx: number) => {
    const isSel = inSelection(rIdx, monthIdx);
    const isEditing = editing?.row === rIdx && editing?.col === monthIdx;
    const value = row.planned[monthIdx] ?? 0;
    const usual = usualAmountCents(row.planned);
    const oneOff = isEditable(row) && row.kind !== "annual" && value !== usual;
    const hasNote = !!notes[cellKey(row.id, monthIdx)] || !!notes[`${row.id}|${monthOf(year, monthIdx)}`];
    const begun = monthOf(year, monthIdx) <= today.slice(0, 7);
    const bg = row.calc ? "" : INPUT_CELL_BG;
    return (
      <td
        key={`a${monthIdx}`}
        className={`relative border-l border-outline-variant px-1.5 py-1 text-right align-middle ${bg} ${monthIdx === currentIdx ? "bg-primary-container/20" : ""} ${monthIdx % 2 === 1 ? "bg-opacity-60" : ""} ${isSel ? "outline outline-2 outline-primary -outline-offset-2" : ""} ${badCells.has(cellKey(row.id, monthIdx)) ? "outline outline-2 outline-error -outline-offset-2" : ""}`}
        onMouseDown={(e) => {
          if (editing) return;
          if (e.shiftKey && sel) setSelEnd({ row: rIdx, col: monthIdx });
          else {
            setSel({ row: rIdx, col: monthIdx });
            setSelEnd(null);
            dragRef.current = true;
          }
        }}
        onMouseEnter={() => {
          if (dragRef.current && sel) setSelEnd({ row: rIdx, col: monthIdx });
        }}
        onDoubleClick={() => startEdit(rIdx, monthIdx)}
        onContextMenu={(e) => {
          e.preventDefault();
          setNoteFor({ rowId: row.id, monthIdx });
          setNoteText(notes[`${row.id}|${monthOf(year, monthIdx)}`] ?? "");
        }}
      >
        {hasNote && (
          <span
            aria-hidden
            className="absolute top-0 right-0 h-0 w-0 border-t-[7px] border-l-[7px] border-t-primary border-l-transparent"
            title={notes[`${row.id}|${monthOf(year, monthIdx)}`]}
          />
        )}
        {isEditing ? (
          <input
            aria-label={`Amount for ${row.name} in ${MONTH_SHORT[monthIdx]}`}
            autoFocus
            onFocus={(e) => e.target.select()}
            value={editing.text}
            onChange={(e) => setEditing({ ...editing, text: e.target.value })}
            onBlur={() => void commitEdit("stay")}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void commitEdit("down");
              } else if (e.key === "Tab") {
                e.preventDefault();
                void commitEdit("right");
              } else if (e.key === "Escape") {
                e.preventDefault();
                setEditing(null);
              }
            }}
            className="num no-ring t-body-sm w-full min-w-14 bg-transparent text-right font-semibold text-on-surface"
            style={{ outline: "none" }}
          />
        ) : showMode === "spent" ? null : (
          <span
            className={`num t-body-sm inline-flex items-center gap-1 ${value === 0 ? "text-on-surface-subtle" : "text-on-surface"} ${value < 0 ? "text-error" : ""}`}
          >
            {oneOff && <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-warning" title="Changed from the usual amount" />}
            {formatMoney(value)}
          </span>
        )}
        {isEditing && monthIdx < 11 && (
          <span className={`absolute right-0 z-30 ${rIdx > 4 && rIdx > displayRows.length - 4 ? "bottom-full mb-1" : "top-full mt-1"}`}>
            <HowFar monthIdx={monthIdx} on={editing.carry} onChange={(carry) => setEditing({ ...editing, carry })} />
          </span>
        )}
        {pctOn && !isEditing && showMode !== "spent" && value !== 0 && <Share text={pctCell(value, monthIdx)} />}
        {showMode === "both" && begun && !isEditing && (value !== 0 || (row.spent[monthIdx] ?? 0) !== 0) && (
          <span className="num t-label-sm block text-on-surface-subtle">{formatMoney(row.spent[monthIdx] ?? 0)} spent</span>
        )}
        {showMode === "spent" && <span className="num t-body-sm block text-on-surface">{formatMoney(row.spent[monthIdx] ?? 0)}</span>}
        {notesOn && (
          <span className="t-label-sm block max-w-24 truncate text-on-surface-subtle">
            {notes[`${row.id}|${monthOf(year, monthIdx)}`] ?? ""}
          </span>
        )}
      </td>
    );
  };
  // ---- Phone: one month at a time (C134) -----------------------------------------

  if (phone) {
    const mi = phoneMonth;
    return (
      <div ref={wrapRef} className="mt-4 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            aria-label="Previous month"
            onClick={() => setPhoneMonth(Math.max(0, mi - 1))}
            className="flex h-9 w-9 items-center justify-center rounded-full border border-outline-variant"
          >
            <ChevronLeft size={18} aria-hidden />
          </button>
          <span className="t-title text-on-surface">
            {MONTH_SHORT[mi]} {year}
          </span>
          <button
            type="button"
            aria-label="Next month"
            onClick={() => setPhoneMonth(Math.min(11, mi + 1))}
            className="flex h-9 w-9 items-center justify-center rounded-full border border-outline-variant"
          >
            <ChevronRight size={18} aria-hidden />
          </button>
        </div>
        <Button onClick={() => setPhoneYearTotals((v) => !v)}>{phoneYearTotals ? "Back to the month" : "Year totals"}</Button>
        <section className="card px-4 py-3" aria-label="Summary">
          {summaryCalc.rows.map((r) => (
            <div key={r.key} className="flex min-h-9 items-center justify-between gap-3 border-b border-outline-variant last:border-b-0">
              <span className="t-body text-on-surface">{r.label}</span>
              <span className={`num t-body ${r.key === "left" && (r.planned[mi] ?? 0) < 0 ? "font-bold text-error" : "text-on-surface"}`}>
                {formatMoney(phoneYearTotals ? r.yearTotal : (r.planned[mi] ?? 0))}
                <span className="t-body-sm ml-2 text-on-surface-muted">
                  {(phoneYearTotals ? yearPct(r.yearTotal) : pctCell(r.planned[mi] ?? 0, mi)).replace("—", "")}
                </span>
              </span>
            </div>
          ))}
        </section>
        {sections.map((s) => (
          <section key={s.key} className="card overflow-hidden" aria-label={s.title}>
            <div className="border-b border-outline-variant bg-surface-subtle px-4 py-2.5">
              <span className="t-title text-on-surface">{s.title}</span>
              <span className="num t-body-sm float-right text-on-surface">
                {formatMoney(
                  phoneYearTotals
                    ? s.rows.reduce((a, r) => a + r.planned.reduce((x, y) => x + y, 0), 0)
                    : s.rows.reduce((a, r) => a + (r.planned[mi] ?? 0), 0),
                )}
              </span>
            </div>
            <div className="divide-y divide-outline-variant">
              {s.rows.map((r) => (
                <PhoneRow
                  key={r.id}
                  row={r}
                  monthIdx={mi}
                  year={year}
                  incomeCents={basisIncome[mi] ?? 0}
                  pct={pctCell(r.planned[mi] ?? 0, mi)}
                  yearTotal={r.planned.reduce((a, b) => a + b, 0)}
                  showYear={phoneYearTotals}
                  onItems={r.calc ? undefined : () => setItemsFor({ id: r.id, name: r.name })}
                  onSave={async (cents, carry) => {
                    const changes = r.planned
                      .map((before, i) => ({ rowId: r.id, monthIdx: i, before, after: cents }))
                      .filter((c) => (carry ? c.monthIdx >= mi : c.monthIdx === mi) && c.after !== c.before);
                    if (changes.length > 0)
                      await applyChanges(
                        changes,
                        `${r.name}, ${MONTH_SHORT[mi]}${carry ? " to Dec" : ""}: ${formatMoney(cents)}`,
                        carry ? { id: r.id, monthIdx: mi, cents } : undefined,
                      );
                  }}
                />
              ))}
            </div>
          </section>
        ))}
        {noteSheet()}
        {closedSheet()}
        {itemSheet()}
      </div>
    );
  }

  function itemSheet() {
    const month = monthOf(year, phone ? phoneMonth : currentIdx >= 0 ? currentIdx : 0);
    const txns = itemsFor ? allTxns(data) : [];
    const line = itemsFor
      ? summarizeMonth(monthCategories(data, month, txns), txns, plannedIncomeCents(data, month), month, today).lines.find(
          (l) => l.id === itemsFor.id,
        )
      : undefined;
    return (
      <Sheet title={itemsFor ? `Items in ${itemsFor.name}` : ""} open={itemsFor !== null} onClose={() => setItemsFor(null)}>
        <p className="t-body-sm mb-3 text-on-surface-muted">{monthLabel(month)} and the months after it.</p>
        {line && <ItemListPanel line={line} month={month} today={today} />}
      </Sheet>
    );
  }
  function noteSheet() {
    return (
      <Sheet title="Cell note" open={noteFor !== null} onClose={() => setNoteFor(null)}>
        <label className="flex flex-col gap-1">
          <span className="t-label text-on-surface">Note</span>
          <textarea
            aria-label="Cell note"
            value={noteText}
            onChange={(e) => setNoteText(e.target.value)}
            rows={3}
            className="t-body rounded-control border border-outline bg-surface px-3 py-2 text-on-surface"
          />
        </label>
        <p className="t-body-sm mt-2 text-on-surface-muted">
          Press N or right-click a cell to add or change its note. With the Notes switch off, a small corner mark shows there is one.
        </p>
        <Button look="main" className="mt-3 w-full" onClick={() => void saveNote()}>
          Save note
        </Button>
      </Sheet>
    );
  }
  function closedSheet() {
    return (
      <Sheet title="That month is closed" open={pendingStep !== null} onClose={() => setPendingStep(null)}>
        <p className="t-body text-on-surface-muted">
          A month in this change is closed. Change it anyway? The change is written down like any other.
        </p>
        <div className="mt-4 flex flex-col gap-2">
          <Button
            look="main"
            onClick={() => {
              const p = pendingStep;
              setPendingStep(null);
              if (p) void applyChanges(p.step.changes, p.step.label);
            }}
          >
            Change it anyway
          </Button>
          <Button onClick={() => setPendingStep(null)}>Leave it</Button>
        </div>
      </Sheet>
    );
  }

  // ---- Desktop / wide grid --------------------------------------------------------

  return (
    <div ref={wrapRef} className="mt-4">
      <div className="flex flex-wrap items-center gap-2.5">
        <div
          className="inline-flex items-center rounded-control border border-outline-variant bg-surface-muted p-0.5"
          role="group"
          aria-label="Show"
        >
          {(["plan", "spent", "both"] as const).map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={showMode === m}
              onClick={() => setShowMode(m)}
              className={`t-label-sm rounded-sm px-2.5 py-1 capitalize ${showMode === m ? "bg-surface font-bold text-on-surface" : "text-on-surface-muted"}`}
            >
              {m}
            </button>
          ))}
        </div>
        <ViewBySwitch value={viewBy} onChange={setViewBy} />
        {shown < 12 && (
          <div className="inline-flex items-center gap-1">
            <button
              type="button"
              aria-label="Show earlier months"
              onClick={() => setStartIdx(Math.max(0, startIdx - shown))}
              className="flex h-8 w-8 items-center justify-center rounded-full border border-outline-variant"
            >
              <ChevronLeft size={16} aria-hidden />
            </button>
            <button
              type="button"
              aria-label="Show later months"
              onClick={() => setStartIdx(Math.min(12 - shown, startIdx + shown))}
              className="flex h-8 w-8 items-center justify-center rounded-full border border-outline-variant"
            >
              <ChevronRight size={16} aria-hidden />
            </button>
          </div>
        )}
        <Button disabled={!historyRef.current.canUndo} onClick={() => void undoRedo("undo")}>
          Undo
        </Button>
        <Button disabled={!historyRef.current.canRedo} onClick={() => void undoRedo("redo")}>
          Redo
        </Button>
        {/* Set once and seldom changed. */}
        <ClosingDetails className="relative">
          <summary className="t-label inline-flex min-h-9 cursor-pointer list-none items-center gap-1.5 rounded-control border border-outline-variant bg-surface px-3 py-1.5 text-on-surface hover:bg-surface-subtle [&::-webkit-details-marker]:hidden">
            <SlidersHorizontal size={16} aria-hidden /> Options
          </summary>
          <div className="absolute right-0 z-40 mt-1.5 flex w-max flex-col items-start gap-3 rounded-card border border-outline-variant bg-surface p-4 shadow-[0_8px_24px_rgba(24,24,23,0.12)]">
            <div
              className="inline-flex items-center rounded-control border border-outline-variant bg-surface-muted p-0.5"
              role="group"
              aria-label="Months shown"
            >
              <span className="t-label-sm px-2 text-on-surface-muted">Months:</span>
              {[3, 6, 12].map((n) => (
                <button
                  key={n}
                  type="button"
                  aria-pressed={shown === n}
                  onClick={() => {
                    setMonthsShown(n);
                    setStartIdx(Math.max(0, Math.min(12 - n, currentIdx >= 0 ? currentIdx : startIdx)));
                  }}
                  className={`t-label-sm rounded-sm px-2.5 py-1 ${shown === n ? "bg-surface font-bold text-on-surface" : "text-on-surface-muted"}`}
                >
                  {n}
                </button>
              ))}
            </div>
            <div
              className="inline-flex items-center rounded-control border border-outline-variant bg-surface-muted p-0.5"
              role="group"
              aria-label="Percent of"
            >
              <span className="t-label-sm px-2 text-on-surface-muted">Percent</span>
              {(["none", "income", "takehome"] as const).map((b) => (
                <button
                  key={b}
                  type="button"
                  aria-pressed={pctBasis === b}
                  onClick={() => setPctBasis(b)}
                  className={`t-label-sm rounded-sm px-2.5 py-1 ${pctBasis === b ? "bg-surface font-bold text-on-surface" : "text-on-surface-muted"}`}
                >
                  {b === "none" ? "Off" : b === "income" ? "of income" : "of take-home"}
                </button>
              ))}
            </div>
            <label className="flex items-center gap-2">
              <span className="t-body-sm text-on-surface-muted">Notes</span>
              <input
                type="checkbox"
                role="switch"
                aria-checked={notesOn}
                aria-label="Show notes in the grid"
                checked={notesOn}
                onChange={(e) => setNotesOn(e.target.checked)}
                className="size-5"
              />
            </label>
          </div>
        </ClosingDetails>
        <Button onClick={() => nav.go({ page: "settings", section: "categories" })}>Add category</Button>
      </div>
      {(hint || editError) && (
        <p role={editError ? "alert" : "status"} className={`t-body-sm mt-2 ${editError ? "text-error" : "text-on-surface-muted"}`}>
          {editError || hint}
        </p>
      )}
      <p className="t-body-sm mt-1.5 text-on-surface-subtle">
        Click a yellow amount, or one of this month, and type to change it; under the box you choose whether it is for that month only or up
        to December. Type 10% for a share of {basisName}, or a sum like =120*3. Enter moves down, Tab right.
        {pctOn ? ` The small number is the share of ${basisName}${noIncome ? "; a month without income has none" : ""}.` : ""}
      </p>

      <div className="card mt-3 overflow-hidden">
        <div
          ref={gridRef}
          style={{ maxHeight: gridHeight }}
          className="overflow-auto"
          data-no-swipe="true"
          tabIndex={0}
          role="grid"
          aria-label={`Budget planner for ${year}`}
          onKeyDown={onGridKey}
          onPaste={onPaste}
          onCopy={onCopy}
          onMouseUp={() => {
            dragRef.current = false;
          }}
        >
          <table
            className="border-collapse text-left [&_.num]:whitespace-nowrap"
            style={{ tableLayout: "fixed", width: "100%", minWidth: 260 + visibleMonths.length * 92 + 236 }}
          >
            <colgroup>
              <col style={{ width: 260 }} />
              {visibleMonths.map((mi) => (
                <col key={mi} style={{ width: 92 }} />
              ))}
              <col style={{ width: 96 }} />
              <col style={{ width: 84 }} />
              <col style={{ width: 56 }} />
            </colgroup>
            <thead>
              <tr className="border-b border-outline-variant bg-surface-subtle">
                <th scope="col" className="t-label sticky top-0 left-0 z-30 bg-surface-subtle px-3 py-2 text-on-surface-muted">
                  Category
                </th>
                {visibleMonths.map((mi) => (
                  <th
                    key={mi}
                    scope="col"
                    aria-current={mi === currentIdx ? "date" : undefined}
                    className={`t-label sticky top-0 z-20 border-l-2 border-outline px-2 py-2 text-right ${mi === currentIdx ? "bg-primary-container text-on-primary-container" : mi % 2 === 1 ? "bg-surface-muted text-on-surface-muted" : "bg-surface-subtle text-on-surface-muted"}`}
                  >
                    {MONTH_SHORT[mi]}
                  </th>
                ))}
                <th
                  scope="col"
                  className="t-label sticky top-0 z-20 border-l border-outline-variant bg-surface-subtle px-2 py-2 text-right text-on-surface-muted"
                >
                  Year
                </th>
                <th scope="col" className="t-label sticky top-0 z-20 bg-surface-subtle px-2 py-2 text-right text-on-surface-muted">
                  Avg / mo
                </th>
                <th scope="col" className="t-label sticky top-0 z-20 bg-surface-subtle px-2 py-2 text-right text-on-surface-muted">
                  % yr
                </th>
              </tr>
            </thead>
            <tbody>
              {summaryRowsRender.map((row) => (
                <tr key={row.id} className={row.id === "sum:left" ? "border-t-2 border-outline font-semibold" : ""}>
                  <th scope="row" className="t-body sticky left-0 z-10 bg-surface px-3 py-1.5 font-semibold text-on-surface">
                    {row.name}
                  </th>
                  {visibleMonths.map((mi) => (
                    <td
                      key={`a${mi}`}
                      className={`num t-body-sm border-l border-outline-variant px-1.5 py-1.5 text-right ${mi === currentIdx ? "bg-primary-container/20" : ""} ${row.id === "sum:left" && (row.planned[mi] ?? 0) < 0 ? "font-bold text-error" : "text-on-surface"}`}
                    >
                      {formatMoney(row.planned[mi] ?? 0)}
                      {pctOn && !!row.planned[mi] && <Share text={pctCell(row.planned[mi] ?? 0, mi)} />}
                    </td>
                  ))}
                  <td
                    className={`num t-body-sm px-2 py-1.5 text-right font-semibold ${row.id === "sum:left" && row.planned.reduce((s, v) => s + v, 0) < 0 ? "text-error" : "text-on-surface"}`}
                  >
                    {formatMoney(row.planned.reduce((s, v) => s + v, 0))}
                  </td>
                  <td className="num t-body-sm px-2 py-1.5 text-right text-on-surface-muted">
                    {formatMoney(Math.round(row.planned.reduce((s, v) => s + v, 0) / 12))}
                  </td>
                  <td className="num t-body-sm px-2 py-1.5 text-right text-on-surface-muted">
                    {yearPct(row.planned.reduce((s, v) => s + v, 0))}
                  </td>
                </tr>
              ))}
              {/* Retirement target (C138.4) */}
              <tr>
                <th scope="row" className="t-body-sm sticky left-0 z-10 bg-surface px-3 py-1.5 text-on-surface-muted">
                  Retirement target
                  <RetTargetEditor current={retTarget} incomeYear={income.reduce((s, v) => s + v, 0)} />
                </th>
                <td colSpan={visibleMonths.length} className="t-body-sm px-2 py-1.5 text-on-surface-muted">
                  {retTargetCents != null ? (
                    <>
                      Target {formatMoney(retTargetCents)} a year · Planned for retirement {formatMoney(retYear)} ·{" "}
                      {retYear >= retTargetCents
                        ? `${formatMoney(retYear - retTargetCents)} over the target`
                        : `${formatMoney(retTargetCents - retYear)} to go`}
                    </>
                  ) : (
                    "Set a target as a percent of income or an amount."
                  )}
                </td>
                <td className="num t-body-sm px-2 py-1.5 text-right text-on-surface">
                  {retTargetCents != null ? formatMoney(retTargetCents) : "—"}
                </td>
                <td />
                <td className="num t-body-sm px-2 py-1.5 text-right text-on-surface-muted">
                  {retTargetCents != null ? yearPct(retTargetCents) : "—"}
                </td>
              </tr>
              {displayRows.map((d, rIdx) => {
                const row = d.row;
                if (d.isSection) {
                  const isCollapsed = !!collapsed[d.sectionKey!];
                  return (
                    <tr key={row.id} className="bg-surface-subtle">
                      <th scope="row" className="sticky left-0 z-10 bg-surface-subtle px-2 py-1.5">
                        <span className="flex items-center gap-1">
                          <button
                            type="button"
                            aria-expanded={!isCollapsed}
                            aria-label={`${isCollapsed ? "Open" : "Fold"} ${d.sectionTitle}`}
                            onClick={() => setCollapsed({ ...collapsed, [d.sectionKey!]: !isCollapsed })}
                            className="flex h-7 w-7 items-center justify-center rounded-full text-on-surface-muted"
                          >
                            {isCollapsed ? <ChevronRight size={16} aria-hidden /> : <ChevronDown size={16} aria-hidden />}
                          </button>
                          <span className="t-body-strong text-on-surface">{d.sectionTitle}</span>
                        </span>
                      </th>
                      {visibleMonths.map((mi) => (
                        <td
                          key={`a${mi}`}
                          className={`num t-body-sm border-l border-outline-variant px-1.5 py-1.5 text-right font-semibold ${mi === currentIdx ? "bg-primary-container/20" : ""} text-on-surface`}
                        >
                          {formatMoney((showMode === "spent" ? row.spent : row.planned)[mi] ?? 0)}
                          {pctOn && showMode !== "spent" && !!row.planned[mi] && <Share text={pctCell(row.planned[mi] ?? 0, mi)} />}
                        </td>
                      ))}
                      <td className="num t-body-sm px-2 py-1.5 text-right font-semibold text-on-surface">
                        {formatMoney(row.planned.reduce((s, v) => s + v, 0))}
                      </td>
                      <td className="num t-body-sm px-2 py-1.5 text-right text-on-surface-muted">
                        {formatMoney(Math.round(row.planned.reduce((s, v) => s + v, 0) / 12))}
                      </td>
                      <td className="num t-body-sm px-2 py-1.5 text-right text-on-surface-muted">
                        {yearPct(row.planned.reduce((s, v) => s + v, 0))}
                      </td>
                    </tr>
                  );
                }
                if (d.addTo) {
                  const to = d.addTo;
                  return (
                    <tr key={row.id}>
                      <th scope="row" className="sticky left-0 z-10 bg-surface py-1 pr-2 font-normal" style={{ paddingLeft: 44 }}>
                        <button type="button" onClick={() => setItemsFor(to)} className="t-label-sm min-h-8 text-primary hover:underline">
                          Add or change items
                        </button>
                      </th>
                      <td colSpan={visibleMonths.length + 3} />
                    </tr>
                  );
                }
                return (
                  <tr key={row.id} className="hover:bg-surface-subtle/60">
                    <th
                      scope="row"
                      className="sticky left-0 z-10 bg-surface py-1 pr-2 font-normal"
                      style={{ paddingLeft: `${12 + d.depth * 16}px` }}
                    >
                      <span className="flex min-w-0 items-center gap-1">
                        {!row.item && !row.calc && (
                          <button
                            type="button"
                            aria-expanded={openItems.has(row.id)}
                            aria-label={openItems.has(row.id) ? `Hide the items in ${row.name}` : `Show the items in ${row.name}`}
                            onClick={() =>
                              setOpenItems((s) => {
                                const n = new Set(s);
                                if (n.has(row.id)) n.delete(row.id);
                                else n.add(row.id);
                                return n;
                              })
                            }
                            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-on-surface-muted"
                          >
                            {openItems.has(row.id) ? <ChevronDown size={14} aria-hidden /> : <ChevronRight size={14} aria-hidden />}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            if (!row.calc && !row.item)
                              nav.go({ page: "category", id: row.id, month: monthOf(year, currentIdx >= 0 ? currentIdx : 0) });
                          }}
                          className="t-body-sm line-clamp-2 min-w-0 text-left leading-tight text-on-surface"
                          title={row.calc ? "Worked out from the Income tab" : row.name}
                        >
                          {row.name}
                        </button>
                        {row.calc && row.id.startsWith("payline:") && (
                          <button
                            type="button"
                            onClick={() => nav.go({ page: "planner", tab: "income", year })}
                            className="t-label-sm shrink-0 text-primary hover:underline"
                          >
                            Income
                          </button>
                        )}
                        {!row.calc && !row.item && (
                          <span className="ml-auto flex shrink-0 items-center">
                            <button
                              type="button"
                              aria-label={`Move ${row.name} up`}
                              onClick={() => void moveRow(row.id, -1)}
                              className="flex h-6 w-6 items-center justify-center text-on-surface-subtle"
                            >
                              <ChevronUp size={13} aria-hidden />
                            </button>
                            <button
                              type="button"
                              aria-label={`Move ${row.name} down`}
                              onClick={() => void moveRow(row.id, 1)}
                              className="flex h-6 w-6 items-center justify-center text-on-surface-subtle"
                            >
                              <ChevronDown size={13} aria-hidden />
                            </button>
                            {row.kind === "saving" && (
                              <button
                                type="button"
                                aria-label={`Choose the saving part for ${row.name}`}
                                title="Counts under Retirement or Goals"
                                onClick={() => void setPart(row, model.partOf(row) === "retirement" ? "goals" : "retirement")}
                                className="t-label-sm px-1 text-primary"
                              >
                                {model.partOf(row) === "retirement" ? "Ret." : "Goals"}
                              </button>
                            )}
                          </span>
                        )}
                      </span>
                    </th>
                    {visibleMonths.map((mi) => renderAmountCell(row, rIdx, mi))}
                    <td className="num t-body-sm px-2 py-1 text-right align-middle">
                      {isEditable(row) ? (
                        <button
                          type="button"
                          aria-label={`Change the year total for ${row.name}`}
                          onClick={() => setYearEdit({ row, text: String(row.planned.reduce((s, v) => s + v, 0) / 100), mode: "evenly" })}
                          className="font-semibold text-on-surface hover:underline"
                        >
                          {formatMoney(row.planned.reduce((s, v) => s + v, 0))}
                        </button>
                      ) : (
                        <span className="font-semibold text-on-surface">{formatMoney(row.planned.reduce((s, v) => s + v, 0))}</span>
                      )}
                    </td>
                    <td className="num t-body-sm px-2 py-1 text-right align-middle text-on-surface-muted">
                      {formatMoney(Math.round(row.planned.reduce((s, v) => s + v, 0) / 12))}
                    </td>
                    <td className="num t-body-sm px-2 py-1 text-right align-middle text-on-surface-muted">
                      {yearPct(row.planned.reduce((s, v) => s + v, 0))}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {/* Selection bar (C134) */}
        {sel && (
          <div className="flex flex-wrap items-center gap-3 border-t border-outline-variant bg-surface-subtle px-3 py-2">
            <span className="t-body-sm num text-on-surface">
              Sum {formatMoney(selStats.sum)} · Average {formatMoney(selStats.average)} ·{" "}
              {selStats.pct != null
                ? `${selStats.pct < 0.1 && selStats.pct > -0.1 && selStats.pct !== 0 ? (selStats.pct * 100).toFixed(1) : String(Math.round(selStats.pct * 100))}%`
                : "—"}{" "}
              of the selected months&apos; income
            </span>
            <Button onClick={doFillRight}>Fill right</Button>
            <Button onClick={doClear}>Clear to zero</Button>
            <Button onClick={doBackToUsual}>Back to usual</Button>
            <span className="t-body-sm text-on-surface-muted">
              A dot marks a month changed from its usual amount; Back to usual returns the chosen cell.
            </span>
          </div>
        )}
      </div>

      {noteSheet()}
      {closedSheet()}
      {itemSheet()}

      {/* Year-total editor (C134) */}
      <Sheet title={yearEdit ? `Year total — ${yearEdit.row.name}` : ""} open={yearEdit !== null} onClose={() => setYearEdit(null)}>
        {yearEdit && (
          <>
            <label className="flex flex-col gap-1">
              <span className="t-label text-on-surface">Year total</span>
              <input
                aria-label="Year total"
                inputMode="decimal"
                value={yearEdit.text}
                onChange={(e) => setYearEdit({ ...yearEdit, text: e.target.value })}
                className="t-body num min-h-11 rounded-control border border-outline bg-surface px-3 text-on-surface"
              />
            </label>
            {yearEdit.row.annualOnceYear ? (
              <p className="t-body-sm mt-3 text-on-surface-muted">
                This category is planned by the year: the year amount changes and the twelve months follow in equal parts, so the year costs
                exactly that much.
              </p>
            ) : (
              <div className="mt-3 flex flex-col gap-2" role="radiogroup" aria-label="How to spread the year total">
                {(["evenly", "months-left"] as const).map((m) => (
                  <label key={m} className="t-body flex min-h-9 items-center gap-2 text-on-surface">
                    <input
                      type="radio"
                      name="year-spread"
                      checked={yearEdit.mode === m}
                      onChange={() => setYearEdit({ ...yearEdit, mode: m })}
                      className="size-4"
                    />
                    {m === "evenly" ? "Spread evenly over the year" : "Only the months left (earlier months keep what they have)"}
                  </label>
                ))}
              </div>
            )}
            <Button
              look="main"
              className="mt-4 w-full"
              onClick={() => {
                const parsed = parsePlannerCell(yearEdit.text, 0);
                if (parsed.cents === null) {
                  setEditError(parsed.error ?? "That isn't a number.");
                  return;
                }
                const row = yearEdit.row;
                setYearEdit(null);
                if (row.annualOnceYear) {
                  void applyAnnualYear(row, parsed.cents, `${row.name} is now ${formatMoney(parsed.cents)} a year`);
                } else {
                  const fromIdx = year === Number(today.slice(0, 4)) ? Number(today.slice(5, 7)) - 1 : 0;
                  const next = spreadYearTotal(parsed.cents, yearEdit.mode, row.planned, fromIdx);
                  const changes = next
                    .map((after, i) => ({ rowId: row.id, monthIdx: i, before: row.planned[i] ?? 0, after }))
                    .filter((c) => c.after !== c.before);
                  void applyChanges(changes, `${row.name}'s year is now ${formatMoney(parsed.cents)}`);
                }
              }}
            >
              Save the year total
            </Button>
          </>
        )}
      </Sheet>
    </div>
  );
}

function PhoneRow({
  row,
  monthIdx,
  year,
  incomeCents,
  pct,
  yearTotal,
  showYear,
  onSave,
  onItems,
}: {
  row: PRow;
  monthIdx: number;
  year: number;
  incomeCents: number;
  pct: string;
  yearTotal: number;
  showYear: boolean;
  onSave: (cents: number, carry: boolean) => Promise<void>;
  onItems?: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [carry, setCarry] = useState(false);
  const [text, setText] = useState("");
  const value = showYear ? yearTotal : (row.planned[monthIdx] ?? 0);
  return (
    <div className="px-4 py-2.5">
      <div className="flex min-h-9 items-center justify-between gap-3">
        <span className="t-body min-w-0 truncate text-on-surface">{row.name}</span>
        {editing ? (
          <span className="flex items-center gap-2">
            <input
              aria-label={`Amount for ${row.name}`}
              inputMode="decimal"
              autoFocus
              value={text}
              onChange={(e) => setText(e.target.value)}
              className="num t-body w-24 rounded-control border border-primary px-2 py-1 text-right"
            />
            <Button
              onClick={() => {
                const parsed = parsePlannerCell(text, incomeCents);
                setEditing(false);
                if (parsed.cents !== null) void onSave(parsed.cents, carry && monthIdx < 11);
              }}
            >
              Save
            </Button>
          </span>
        ) : (
          <button
            type="button"
            disabled={row.calc}
            onClick={() => {
              setText(String((row.planned[monthIdx] ?? 0) / 100));
              setCarry(goesOn(row.planned, monthIdx));
              setEditing(true);
            }}
            className="num t-body text-right text-on-surface"
            aria-label={`${row.name}: ${formatMoney(value)}, ${pct} of income`}
          >
            {formatMoney(value)} <span className="t-body-sm text-on-surface-muted">{showYear || pct === "—" ? "" : pct}</span>
          </button>
        )}
      </div>
      {editing && (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          {onItems ? (
            <button type="button" onClick={onItems} className="t-label-sm min-h-9 text-primary hover:underline">
              Add or change items
            </button>
          ) : (
            <span />
          )}
          {monthIdx < 11 && <HowFar monthIdx={monthIdx} on={carry} onChange={setCarry} />}
        </div>
      )}
      {void year}
    </div>
  );
}

/** The small share under an amount. */
const Share = ({ text }: { text: string }) =>
  text === "—" ? null : <span className="num t-label-sm block font-normal text-on-surface-subtle">{text}</span>;

/** For this month only, or up to December (B14). Beside every amount of a year. */
function HowFar({ monthIdx, on, onChange }: { monthIdx: number; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <span
      className="inline-flex items-center rounded-control border border-outline-variant bg-surface-muted p-0.5 whitespace-nowrap shadow-lg"
      role="group"
      aria-label="How long the change lasts"
    >
      {([false, true] as const).map((v) => (
        <button
          key={String(v)}
          type="button"
          tabIndex={-1}
          aria-pressed={on === v}
          // The box keeps the typing: leaving it would save.
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onChange(v)}
          className={`t-label-sm min-h-8 rounded-sm px-2.5 ${on === v ? "bg-surface font-bold text-on-surface shadow-[0_1px_2px_rgba(24,24,23,0.04)]" : "text-on-surface-muted"}`}
        >
          {v ? `${MONTH_SHORT[monthIdx]} to Dec` : `Only ${MONTH_SHORT[monthIdx]}`}
        </button>
      ))}
    </span>
  );
}

function RetTargetEditor({ current, incomeYear }: { current: { mode: "pct" | "cents"; value: number } | null; incomeYear: number }) {
  const act = useAct();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [mode, setMode] = useState<"pct" | "cents">("pct");
  const save = async () => {
    const v = Number(text);
    if (!Number.isFinite(v) || v < 0) return;
    const value = mode === "pct" ? v : Math.round(v * 100);
    await act(() => api.saveSetting({ key: "planner_retirement_target", value: JSON.stringify({ mode, value }) }), {
      optimistic: (d) => patchSetting(d, "planner_retirement_target", JSON.stringify({ mode, value })),
      toast: "Retirement target saved.",
      failText: "The retirement target",
    });
    setOpen(false);
  };
  void incomeYear;
  return (
    <>
      <button
        type="button"
        onClick={() => {
          setMode(current?.mode ?? "pct");
          setText(current ? String(current.mode === "pct" ? current.value : current.value / 100) : "");
          setOpen(true);
        }}
        className="t-label-sm ml-2 text-primary hover:underline"
      >
        {current ? "Change" : "Set"}
      </button>
      <Sheet title="Retirement target" open={open} onClose={() => setOpen(false)}>
        <div className="flex flex-col gap-3">
          <div
            className="inline-flex items-center rounded-control border border-outline-variant bg-surface-muted p-0.5"
            role="group"
            aria-label="Target as"
          >
            {(["pct", "cents"] as const).map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={mode === m}
                onClick={() => setMode(m)}
                className={`t-label-sm rounded-sm px-3 py-1.5 ${mode === m ? "bg-surface font-bold text-on-surface" : "text-on-surface-muted"}`}
              >
                {m === "pct" ? "Percent of income" : "Amount a year"}
              </button>
            ))}
          </div>
          <label className="flex flex-col gap-1">
            <span className="t-label text-on-surface">{mode === "pct" ? "Percent of the year's income" : "Amount a year"}</span>
            <input
              aria-label="Retirement target value"
              inputMode="decimal"
              value={text}
              onChange={(e) => setText(e.target.value)}
              className="t-body num min-h-11 rounded-control border border-outline bg-surface px-3 text-on-surface"
            />
          </label>
          <Button look="main" onClick={() => void save()}>
            Save the target
          </Button>
        </div>
      </Sheet>
    </>
  );
}

// ===========================================================================
// Income tab
// ===========================================================================

/** Classifies a payslip line for the Income grid's groups. */
function lineGroup(l: PayslipLine): "before" | "tax" | "after" | "stock" | "record" {
  if (l.stockPassThrough) return "stock";
  if (l.counts === "tax") return "tax";
  if (l.counts === "none") return "record";
  if (/roth/i.test(l.name)) return "after";
  if (l.counts === "saving") return "before";
  if (l.counts === "cost") return /health/i.test(l.name) ? "before" : "after";
  return "after";
}

function PlannerIncome({ year, today }: { year: number; today: string }) {
  const data = useData();
  const act = useAct();
  const nav = useNav();
  const sources = useMemo(() => incomeSources(data), [data]);
  const [monthIdx, setMonthIdx] = useState(() => (year === Number(today.slice(0, 4)) ? Number(today.slice(5, 7)) - 1 : 0));
  const month = monthOf(year, monthIdx);
  const other = readOther(data.settings);
  const [importOpen, setImportOpen] = useState(false);
  const [changeFor, setChangeFor] = useState<{ source: IncomeSource; date: string; text: string; scope: "once" | "onward" } | null>(null);
  const [evenFor, setEvenFor] = useState<{ source: IncomeSource; mode: "separate" | "evened"; from: string } | null>(null);

  const saveSources = async (next: IncomeSource[], toastText: string) => {
    const value = JSON.stringify(next);
    await act(() => api.saveSetting({ key: "paycheck_sources", value }), {
      optimistic: (d) => patchSetting(d, "paycheck_sources", value),
      undoToast: toastText,
      failText: "The paycheck setup",
    });
  };

  const household = useMemo(() => {
    const rows: { key: string; label: string; months: number[] }[] = [];
    // One line for each that has money in it this year.
    const otherRows = () =>
      other.rows
        .map((r) => ({ key: r.id, label: r.name, months: Array.from({ length: 12 }, (_, i) => otherCents(other, r.id, monthOf(year, i))) }))
        .filter((r) => r.months.some((v) => v !== 0));
    const mk = (key: string, label: string, f: (i: number) => number) =>
      rows.push({ key, label, months: Array.from({ length: 12 }, (_, i) => f(i)) });
    const lineSum = (pred: (l: PayslipLine) => boolean) => (i: number) =>
      sources.reduce((sum, s) => {
        const fig = monthIncome([s], monthOf(year, i));
        const checks = fig.perSource[0]?.paydays.length ?? 0;
        const per = s.lines.filter(pred).reduce((a, l) => a + l.amountCents, 0);
        if (isEvenedOut(s)) {
          const yearTotal = Array.from({ length: 12 }, (_, j) => {
            const f2 = monthIncome([s], monthOf(year, j));
            return per * (f2.perSource[0]?.paydays.length ?? 0);
          }).reduce((a, b) => a + b, 0);
          return sum + Math.round(yearTotal / 12);
        }
        return sum + per * checks;
      }, 0);
    mk("total", "Total income", (i) => plannedIncomeCents(data, monthOf(year, i)));
    const home = (i: number) => monthIncome(sources, monthOf(year, i)).takeHomeCents + otherIncomeCents(data.settings, monthOf(year, i));
    // The same in every month is one row too many.
    if (rows[0]!.months.some((v, i) => v !== home(i))) mk("takehome", "Take-home", home);
    // The lines below follow the real paydays, so they rise in a month with an
    // extra paycheck while Total income doesn't. This row says why.
    const extra = (i: number): number =>
      sources
        .filter((s) => !isEvenedOut(s))
        .reduce(
          (sum, s) =>
            sum +
            (monthIncome([s], monthOf(year, i)).perSource[0]?.paydays ?? [])
              .filter((p) => p.isExtra)
              .reduce((a, p) => a + p.takeHomeCents, 0),
          0,
        );
    if (Array.from({ length: 12 }, (_, i) => extra(i)).some((v) => v !== 0)) mk("extra", "Extra paycheck, not in total", extra);
    // Only for a household whose paychecks have such a line: they are American.
    const named = (key: string, name: string, words: RegExp, saving = false) => {
      const fits = (l: { name: string; counts: string }) => words.test(l.name) && (!saving || l.counts === "saving");
      if (sources.some((x) => x.lines.some(fits))) mk(key, name, lineSum(fits));
    };
    named("hsa", "HSA", /hsa/i, true);
    named("401k", "401(k)", /401/i);
    named("roth", "Roth", /roth/i);
    // Nothing to take off where there is no paycheck.
    if (sources.length === 0) return rows.concat(otherRows());
    mk("gross", "Gross", (i) =>
      sources.reduce((sum, s) => sum + s.grossCents * (monthIncome([s], monthOf(year, i)).perSource[0]?.paydays.length ?? 0), 0),
    );
    mk(
      "before",
      "Before-tax",
      lineSum((l) => lineGroup(l) === "before" && l.payer === "you"),
    );
    mk(
      "taxes",
      "Taxes",
      lineSum((l) => l.counts === "tax"),
    );
    mk(
      "after",
      "After-tax",
      lineSum((l) => lineGroup(l) === "after" && l.payer === "you"),
    );
    rows.push(...otherRows());
    return rows;
  }, [sources, year, other]);

  const savePaycheckChange = async () => {
    if (!changeFor) return;
    const cents = parsePlannerCell(changeFor.text, 0).cents;
    if (cents === null || cents < 0) return;
    const next = sources.map((s) =>
      s.id !== changeFor.source.id
        ? s
        : {
            ...s,
            changes: [
              ...s.changes.filter((c) => !(c.date === changeFor.date && c.scope === changeFor.scope)),
              { date: changeFor.date, scope: changeFor.scope, takeHomeCents: cents },
            ],
          },
    );
    setChangeFor(null);
    await saveSources(
      next,
      changeFor.scope === "once" ? "That paycheck alone was changed." : "Paychecks from that payday on were changed.",
    );
  };

  const saveEvenChange = async () => {
    if (!evenFor) return;
    const next = sources.map((s) =>
      s.id !== evenFor.source.id
        ? s
        : {
            ...s,
            budgetMode: evenFor.mode,
            extraMode: evenFor.mode === "evened" ? ("spread" as const) : ("separate" as const),
            evenFromMonth: evenFor.mode === "evened" ? evenFor.from : s.evenFromMonth,
          },
    );
    setEvenFor(null);
    await saveSources(
      next,
      evenFor.mode === "evened" ? "Pay is evened out over the year from that month." : "The extra paycheck is kept separate again.",
    );
  };

  return (
    <div className="mt-4 flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="inline-flex items-center gap-1 rounded-control border border-outline-variant bg-surface px-1.5 py-1">
          <button
            type="button"
            aria-label="Previous month"
            onClick={() => setMonthIdx(Math.max(0, monthIdx - 1))}
            className="flex h-7 w-7 items-center justify-center rounded-sm text-on-surface-muted hover:bg-surface-subtle"
          >
            <ChevronLeft size={18} aria-hidden />
          </button>
          <span className="t-label num px-2 text-on-surface">{monthLabel(month)}</span>
          <button
            type="button"
            aria-label="Next month"
            onClick={() => setMonthIdx(Math.min(11, monthIdx + 1))}
            className="flex h-7 w-7 items-center justify-center rounded-sm text-on-surface-muted hover:bg-surface-subtle"
          >
            <ChevronRight size={18} aria-hidden />
          </button>
        </div>
        <Button onClick={() => setImportOpen(true)}>
          <Upload size={16} aria-hidden /> Bring in a payslip or a sheet
        </Button>
        <Button onClick={() => nav.go({ page: "income", setup: true })}>Paycheck setup</Button>
        <span className="t-body-sm text-on-surface-muted">
          Paychecks are the columns. Months gone by show what really arrived, with the plan in small gray.
        </span>
      </div>

      {/* Household block */}
      <section className="card overflow-hidden" aria-label="Household income">
        <div className="overflow-x-auto" data-no-swipe="true">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-outline-variant bg-surface-subtle">
                <th scope="col" className="t-label sticky left-0 bg-surface-subtle px-3 py-2 text-on-surface-muted">
                  Household
                </th>
                {MONTH_SHORT.map((m, i) => (
                  <th
                    key={m}
                    scope="col"
                    className={`t-label-sm num px-2 py-2 text-right ${i === monthIdx ? "bg-primary-container/40 text-primary" : "text-on-surface-muted"}`}
                  >
                    <button type="button" onClick={() => setMonthIdx(i)} className="hover:underline">
                      {m}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {household.map((r) => (
                <tr key={r.key} className={r.key === "total" ? "font-semibold" : ""}>
                  <th scope="row" className="t-body-sm sticky left-0 bg-surface px-3 py-1.5 font-normal text-on-surface">
                    {r.label}
                  </th>
                  {r.months.map((v, i) => (
                    <td
                      key={i}
                      className={`num t-body-sm px-2 py-1.5 text-right ${i === monthIdx ? "bg-primary-container/20" : ""} ${v === 0 ? "text-on-surface-subtle" : "text-on-surface"}`}
                    >
                      {formatMoney(v)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {sources.length === 0 && (
        <section className="card px-4 py-4">
          <h2 className="t-title text-on-surface">No paycheck set up</h2>
          <p className="t-body mt-1 text-on-surface-muted">
            You don&apos;t need one: what you type under Other income counts by itself, such as rent you receive. With a paycheck, this page
            plans from its real paydays.
          </p>
        </section>
      )}

      {sources.map((s) => (
        <PersonBlock
          key={s.id}
          source={s}
          month={month}
          monthIdx={monthIdx}
          year={year}
          today={today}
          onChangePaycheck={(date, current) => setChangeFor({ source: s, date, text: String(current / 100), scope: "once" })}
          onEvenChange={() => setEvenFor({ source: s, mode: isEvenedOut(s) ? "separate" : "evened", from: today.slice(0, 7) })}
        />
      ))}

      <OtherIncomeBlock year={year} monthIdx={monthIdx} other={other} />

      {/* Changed paycheck dialog */}
      <Sheet title="Change this paycheck?" open={changeFor !== null} onClose={() => setChangeFor(null)}>
        {changeFor && (
          <>
            <label className="flex flex-col gap-1">
              <span className="t-label text-on-surface">Take-home for the paycheck on {changeFor.date}</span>
              <input
                aria-label="New take-home"
                inputMode="decimal"
                value={changeFor.text}
                onChange={(e) => setChangeFor({ ...changeFor, text: e.target.value })}
                className="t-body num min-h-11 rounded-control border border-outline bg-surface px-3 text-on-surface"
              />
            </label>
            <div className="mt-3 flex flex-col gap-2" role="radiogroup" aria-label="How long the change lasts">
              {(["once", "onward"] as const).map((sc) => (
                <label key={sc} className="t-body flex min-h-9 items-center gap-2 text-on-surface">
                  <input
                    type="radio"
                    name="paycheck-scope"
                    checked={changeFor.scope === sc}
                    onChange={() => setChangeFor({ ...changeFor, scope: sc })}
                    className="size-4"
                  />
                  {sc === "once" ? "Only this one" : "From this payday on"}
                </label>
              ))}
            </div>
            <Button look="main" className="mt-4 w-full" onClick={() => void savePaycheckChange()}>
              Save
            </Button>
          </>
        )}
      </Sheet>

      {/* C139 change dialog */}
      <Sheet title="How this pay counts" open={evenFor !== null} onClose={() => setEvenFor(null)}>
        {evenFor &&
          (() => {
            const before = monthIncome([evenFor.source], monthOf(year, monthIdx)).budgetCents;
            const previewSource: IncomeSource = {
              ...evenFor.source,
              budgetMode: evenFor.mode,
              extraMode: evenFor.mode === "evened" ? "spread" : "separate",
              evenFromMonth: evenFor.mode === "evened" ? evenFor.from : evenFor.source.evenFromMonth,
            };
            const after = monthIncome([previewSource], monthOf(year, monthIdx)).budgetCents;
            return (
              <>
                <div className="flex flex-col gap-2" role="radiogroup" aria-label="How this pay counts in the budget">
                  {(["separate", "evened"] as const).map((m) => (
                    <label key={m} className="t-body flex min-h-9 items-start gap-2 text-on-surface">
                      <input
                        type="radio"
                        name="even-mode"
                        checked={evenFor.mode === m}
                        onChange={() => setEvenFor({ ...evenFor, mode: m })}
                        className="mt-1 size-4"
                      />
                      <span>
                        {m === "separate" ? "Keep the extra paycheck separate" : "Even it out over the year"}
                        <span className="t-body-sm block text-on-surface-muted">
                          {m === "separate"
                            ? "Normal months count the normal paychecks; a month with one more shows it as an Extra paycheck."
                            : "Every month counts the same: the year's real paychecks shared over the months left."}
                        </span>
                      </span>
                    </label>
                  ))}
                </div>
                {evenFor.mode === "evened" && (
                  <label className="mt-3 flex flex-col gap-1">
                    <span className="t-label text-on-surface">From which month?</span>
                    <input
                      type="month"
                      aria-label="Even out from this month"
                      value={evenFor.from}
                      onChange={(e) => setEvenFor({ ...evenFor, from: e.target.value || today.slice(0, 7) })}
                      className="t-body min-h-11 rounded-control border border-outline bg-surface px-3 text-on-surface"
                    />
                  </label>
                )}
                <p className="t-body-sm mt-3 text-on-surface-muted">
                  Planned income for {monthLabel(month)}: {formatMoney(before)} a month before, {formatMoney(after)} after. Earlier and
                  closed months keep what they had.
                </p>
                <Button look="main" className="mt-4 w-full" onClick={() => void saveEvenChange()}>
                  Save
                </Button>
              </>
            );
          })()}
      </Sheet>

      <ImportSheet
        open={importOpen}
        onClose={() => setImportOpen(false)}
        sources={sources}
        onApply={async (next, label) => {
          await saveSources(next, label);
        }}
      />
    </div>
  );
}

function PersonBlock({
  source,
  month,
  monthIdx,
  year,
  today,
  onChangePaycheck,
  onEvenChange,
}: {
  source: IncomeSource;
  month: string;
  monthIdx: number;
  year: number;
  today: string;
  onChangePaycheck: (date: string, takeHomeCents: number) => void;
  onEvenChange: () => void;
}) {
  const data = useData();
  const [folded, setFolded] = useState<Record<string, boolean>>({});
  const checks = useMemo(() => paydaysInMonth(source, month), [source, month]);
  const deposits = useMemo(() => depositsForSources(data, [source]), [data, source]);
  const matches = useMemo(() => matchDeposits(checks, deposits), [checks, deposits]);
  const fig = monthIncome([source], month);
  const evened = isEvenedOut(source);
  const canEven = source.schedule.kind === "weekly" || source.schedule.kind === "biweekly";
  const past = month < today.slice(0, 7);

  const columnOf = (idx: number): PayslipColumn => {
    const p = checks[idx]!;
    const base = takeHomeCents(source);
    const ratio = base > 0 ? p.takeHomeCents / base : 1;
    const sum = (pred: (l: PayslipLine) => boolean) => Math.round(source.lines.filter(pred).reduce((a, l) => a + l.amountCents, 0) * ratio);
    return {
      gross: Math.round(source.grossCents * ratio),
      beforeTax: sum((l) => lineGroup(l) === "before" && l.payer === "you"),
      taxes: sum((l) => l.counts === "tax" && l.payer === "you"),
      afterTax: sum((l) => lineGroup(l) === "after" && l.payer === "you"),
      employerSaving: sum((l) => l.payer === "employer" && l.counts === "saving"),
      takeHome: p.takeHomeCents,
      stockPassThrough: sum((l) => !!l.stockPassThrough),
    };
  };
  const columns = checks.map((_, i) => columnOf(i));
  const totalCol: PayslipColumn = {
    gross: columns.reduce((s, c) => s + c.gross, 0),
    beforeTax: columns.reduce((s, c) => s + c.beforeTax, 0),
    taxes: columns.reduce((s, c) => s + c.taxes, 0),
    afterTax: columns.reduce((s, c) => s + c.afterTax, 0),
    employerSaving: columns.reduce((s, c) => s + c.employerSaving, 0),
    takeHome: columns.reduce((s, c) => s + c.takeHome, 0),
    stockPassThrough: columns.reduce((s, c) => s + c.stockPassThrough, 0),
  };
  const countedSavingFor = (idx: number) => checks[idx]?.savingCents ?? 0;

  const groupRows: { key: string; label: string; pred: (l: PayslipLine) => boolean; totalRow?: boolean }[] = [
    { key: "gross", label: "Gross", pred: () => false, totalRow: true },
    { key: "before", label: "Before-tax money", pred: (l) => lineGroup(l) === "before" },
    { key: "tax", label: "Taxes", pred: (l) => l.counts === "tax" },
    { key: "after", label: "After-tax money", pred: (l) => lineGroup(l) === "after" },
    { key: "stock", label: "Stock on the payslip, not paid in cash", pred: (l) => !!l.stockPassThrough },
  ];
  const groupValue = (g: (typeof groupRows)[number], idx: number): number => {
    const col = idx < columns.length ? columns[idx]! : totalCol;
    if (g.key === "gross") return col.gross;
    if (g.key === "before") return col.beforeTax;
    if (g.key === "tax") return col.taxes;
    if (g.key === "after") return col.afterTax;
    return col.stockPassThrough;
  };

  return (
    <section className="card overflow-hidden" aria-label={`${source.name}'s income in ${monthLabel(month)}`}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-outline-variant bg-surface-subtle px-4 py-2.5">
        <span className="t-title text-on-surface">{source.name}</span>
        {canEven && (
          <button type="button" onClick={onEvenChange} className="t-label-sm text-primary hover:underline">
            {evened ? "Pay evened out — Change" : "Extra paycheck kept separate — Change"}
          </button>
        )}
      </div>
      {checks.length === 0 ? (
        <p className="t-body px-4 py-3 text-on-surface-muted">No paydays this month on this schedule.</p>
      ) : (
        <div className="overflow-x-auto" data-no-swipe="true">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-outline-variant">
                <th scope="col" className="t-label sticky left-0 bg-surface px-3 py-2 text-on-surface-muted">
                  {" "}
                </th>
                {checks.map((p, i) => (
                  <th key={p.date} scope="col" className="t-label px-2 py-2 text-right text-on-surface-muted">
                    Paycheck {i + 1}
                    <span className="t-label-sm block font-normal">{shortDate(p.date)}</span>
                    {p.isExtra && <span className="t-label-sm block font-semibold text-[var(--soon)]">Extra paycheck</span>}
                  </th>
                ))}
                <th scope="col" className="t-label px-2 py-2 text-right text-on-surface">
                  Month total
                </th>
              </tr>
            </thead>
            <tbody>
              {groupRows.map((g) => {
                const lines = source.lines.filter(g.pred);
                const isFolded = folded[g.key];
                return [
                  <tr key={g.key} className="bg-surface-subtle/60 font-semibold">
                    <th scope="row" className="t-body-sm sticky left-0 bg-surface px-3 py-1.5 text-on-surface">
                      {lines.length > 0 && (
                        <button
                          type="button"
                          aria-expanded={!isFolded}
                          aria-label={`${isFolded ? "Open" : "Fold"} ${g.label}`}
                          onClick={() => setFolded((f) => ({ ...f, [g.key]: !isFolded }))}
                          className="mr-1 inline-flex h-5 w-5 items-center justify-center rounded-full text-on-surface-muted"
                        >
                          {isFolded ? <ChevronRight size={13} aria-hidden /> : <ChevronDown size={13} aria-hidden />}
                        </button>
                      )}
                      {g.label}
                    </th>
                    {checks.map((_, i) => (
                      <td key={i} className="num t-body-sm px-2 py-1.5 text-right text-on-surface">
                        {formatMoney(groupValue(g, i))}
                      </td>
                    ))}
                    <td className="num t-body-sm px-2 py-1.5 text-right font-semibold text-on-surface">
                      {formatMoney(groupValue(g, columns.length))}
                    </td>
                  </tr>,
                  ...(!isFolded
                    ? lines.map((l) => (
                        <tr key={l.id}>
                          <th scope="row" className="t-body-sm sticky left-0 bg-surface py-1 pr-2 pl-8 font-normal text-on-surface-muted">
                            {l.name}
                            {l.payer === "employer" ? " · employer" : ""}
                          </th>
                          {checks.map((p, i) => {
                            const base = takeHomeCents(source);
                            const ratio = base > 0 ? p.takeHomeCents / base : 1;
                            return (
                              <td key={i} className="num t-body-sm px-2 py-1 text-right text-on-surface-muted">
                                {formatMoney(Math.round(l.amountCents * ratio))}
                              </td>
                            );
                          })}
                          <td className="num t-body-sm px-2 py-1 text-right text-on-surface-muted">
                            {formatMoney(
                              Math.round(
                                l.amountCents *
                                  checks.reduce(
                                    (s2, p) => s2 + (takeHomeCents(source) > 0 ? p.takeHomeCents / takeHomeCents(source) : 1),
                                    0,
                                  ),
                              ),
                            )}
                          </td>
                        </tr>
                      ))
                    : []),
                ];
              })}
              <tr className="border-t border-outline-variant font-semibold">
                <th scope="row" className="t-body-sm sticky left-0 bg-surface px-3 py-1.5 text-on-surface">
                  Take-home
                </th>
                {checks.map((p, i) => (
                  <td key={p.date} className="px-2 py-1.5 text-right">
                    <button
                      type="button"
                      onClick={() => onChangePaycheck(p.date, p.takeHomeCents)}
                      className="num t-body-sm font-semibold text-on-surface hover:underline"
                      aria-label={`Change the paycheck on ${p.date}`}
                    >
                      {formatMoney(p.takeHomeCents)}
                    </button>
                    {past && matches[i]?.receivedCents != null && (
                      <span className="num t-label-sm block text-on-surface-subtle">arrived {formatMoney(matches[i]!.receivedCents!)}</span>
                    )}
                    {past && matches[i]?.receivedCents == null && (
                      <span className="t-label-sm block text-on-surface-subtle">
                        plan {formatMoney(p.takeHomeCents)} — nothing arrived yet
                      </span>
                    )}
                  </td>
                ))}
                <td className="num t-body-sm px-2 py-1.5 text-right font-semibold text-on-surface">{formatMoney(totalCol.takeHome)}</td>
              </tr>
              <tr>
                <th scope="row" className="t-body-sm sticky left-0 bg-surface px-3 py-1.5 text-on-surface">
                  Total income
                </th>
                {checks.map((_, i) => (
                  <td key={i} className="num t-body-sm px-2 py-1.5 text-right text-on-surface">
                    {formatMoney(totalIncomeOf(columns[i]!, countedSavingFor(i)))}
                  </td>
                ))}
                <td className="num t-body-sm px-2 py-1.5 text-right text-on-surface">
                  {formatMoney(
                    totalIncomeOf(
                      totalCol,
                      checks.reduce((s, p) => s + p.savingCents, 0),
                    ),
                  )}
                </td>
              </tr>
              {columns.map((col, i) => {
                const diff = takeHomeDifference(col);
                if (diff === 0) return null;
                return (
                  <tr key={`diff${i}`}>
                    <th scope="row" className="t-body-sm sticky left-0 bg-surface px-3 py-1.5 text-error">
                      Doesn&apos;t add up — Paycheck {i + 1}
                    </th>
                    <td colSpan={checks.length + 1} className="t-body-sm px-2 py-1.5 text-error" role="alert">
                      Gross minus before-tax, taxes and after-tax leaves{" "}
                      {formatMoney(col.gross - col.beforeTax - col.taxes - col.afterTax - col.stockPassThrough)}, but take-home is{" "}
                      {formatMoney(col.takeHome)} — a difference of {formatMoney(Math.abs(diff))}. Check the payslip lines.
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <div className="flex flex-col gap-0.5 px-4 py-2.5">
        <p className="t-body-sm text-on-surface-muted">
          Totals for {monthLabel(month)}: take-home {formatMoney(fig.takeHomeCents)} · saved from paychecks {formatMoney(fig.savingCents)} ·
          total income {formatMoney(fig.budgetCents)}
          {fig.budgetCents > 0 && <> · take-home is {Math.round((fig.takeHomeCents / fig.budgetCents) * 100)}% of total income</>}
        </p>
        {evened && (
          <p className="t-body-sm text-on-surface-muted">
            Counted in the budget: {formatMoney(fig.budgetCents)} this month — the pay is evened out, so the budget counts the same every
            month while the real paydays land as they fall.
            {(() => {
              const d = countedVsArrived(source, today);
              return d !== 0
                ? ` So far this year the budget is ${formatMoney(Math.abs(d))} ${d > 0 ? "ahead of" : "behind"} your real paydays.`
                : "";
            })()}
          </p>
        )}
        {!evened &&
          (() => {
            const extras = paydaysInMonth(source, month).filter((p) => p.isExtra);
            return extras.length > 0 ? (
              <p className="t-body-sm text-on-surface-muted">
                Includes an extra paycheck of {formatMoney(extras.reduce((s2, p) => s2 + p.takeHomeCents, 0))} this month.
              </p>
            ) : null;
          })()}
      </div>
      {void monthIdx}
      {void year}
    </section>
  );
}

function OtherIncomeBlock({ year, monthIdx, other }: { year: number; monthIdx: number; other: OtherIncome }) {
  const data = useData();
  const act = useAct();
  const [editing, setEditing] = useState<{
    row: { id: string; name: string };
    idx: number;
    text: string;
    note: string;
    on: boolean;
    name: string;
  } | null>(null);
  const [error, setError] = useState("");
  const [newName, setNewName] = useState("");
  const monthsOf = (id: string) => Array.from({ length: 12 }, (_, i) => otherCents(other, id, monthOf(year, i)));
  const save = (next: OtherIncome, label: string) =>
    act(() => api.saveSetting({ key: OTHER_INCOME, value: JSON.stringify(next) }), {
      optimistic: (d) => patchSetting(d, OTHER_INCOME, JSON.stringify(next)),
      undoToast: label,
      failText: "Other income",
    });
  const edit = (row: { id: string; name: string }, idx: number) => {
    const v = otherCents(other, row.id, monthOf(year, idx));
    setError("");
    setEditing({
      row,
      idx,
      text: v ? String(v / 100) : "",
      note: otherNote(other, row.id, monthOf(year, idx)),
      // Stock is sold once; rent comes every month.
      on: !isOnce(row) && goesOn(monthsOf(row.id), idx),
      name: row.name,
    });
  };
  const commit = async () => {
    if (!editing) return;
    const cents = editing.text.trim() === "" ? 0 : parseAmountInput(editing.text);
    if (cents === null) return setError("Enter the amount as a number.");
    const on = editing.on && editing.idx < 11;
    const name = editing.name.trim() || editing.row.name;
    const next = renameOther(
      setOther(other, editing.row.id, monthOf(year, editing.idx), cents, on, editing.note.trim()),
      editing.row.id,
      name,
    );
    const when = on ? `${MONTH_SHORT[editing.idx]} to Dec` : MONTH_SHORT[editing.idx];
    const only = name !== editing.row.name && cents === otherCents(other, editing.row.id, monthOf(year, editing.idx));
    setEditing(null);
    await save(next, only ? `${editing.row.name} is now ${name}.` : `${name}, ${when}: ${formatMoney(cents)}.`);
  };
  return (
    <section className="card overflow-hidden" aria-label="Other income">
      <div className="border-b border-outline-variant bg-surface-subtle px-4 py-2.5">
        <span className="t-title text-on-surface">Other income</span>
        <span className="t-body-sm block text-on-surface-muted">
          Money that isn&apos;t a paycheck, after tax: rent you receive, stock you sell. It counts in the budget of its month. Tap an amount
          to change it, for one month or for all that follow, or a name to give it another.
        </span>
      </div>
      <div className="overflow-x-auto" data-no-swipe="true">
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="border-b border-outline-variant">
              <th scope="col" className="t-label sticky left-0 bg-surface px-3 py-2 text-on-surface-muted">
                {" "}
              </th>
              {MONTH_SHORT.map((m, i) => (
                <th
                  key={m}
                  scope="col"
                  className={`t-label-sm num px-2 py-2 text-right ${i === monthIdx ? "bg-primary-container/40 text-primary" : "text-on-surface-muted"}`}
                >
                  {m}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {other.rows.map((r) => (
              <tr key={r.id}>
                <th scope="row" className="t-body-sm sticky left-0 bg-surface px-3 py-1.5 font-normal text-on-surface">
                  <button
                    type="button"
                    aria-label={`Change ${r.name}`}
                    onClick={() => edit(r, monthIdx)}
                    className="inline-flex min-h-8 items-center gap-1.5 text-left hover:underline"
                  >
                    {r.name}
                    <Pencil size={12} aria-hidden className="shrink-0 text-on-surface-subtle" />
                  </button>
                </th>
                {monthsOf(r.id).map((v, i) => {
                  const note = otherNote(other, r.id, monthOf(year, i));
                  return (
                    // biome-ignore lint/suspicious/noArrayIndexKey: the twelve months
                    <td key={i} className={`px-1 py-1 text-right ${INPUT_CELL_BG}`}>
                      <button
                        type="button"
                        onClick={() => edit(r, i)}
                        className={`num t-body-sm min-h-8 min-w-8 text-right ${v === 0 ? "text-on-surface-subtle" : "text-on-surface"}`}
                        aria-label={`${r.name} in ${MONTH_SHORT[i]} ${year}: ${formatMoney(v)} — tap to change`}
                      >
                        {formatMoney(v)}
                        {note && <StickyNote size={11} aria-hidden className="ml-1 inline text-on-surface-muted" />}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <form
        className="flex flex-wrap items-end gap-2 px-4 py-3"
        onSubmit={(e) => {
          e.preventDefault();
          const name = newName.trim();
          if (!name) return;
          const row = { id: `oi_${Date.now()}`, name };
          setNewName("");
          void save({ ...other, rows: [...other.rows, row] }, `Added ${name}.`).then((ok) => {
            if (ok) edit(row, monthIdx);
          });
        }}
      >
        <label className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="t-label text-on-surface">Add another income</span>
          <input
            aria-label="New other-income row name"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Tax refund, child benefit"
            className="t-body min-h-11 rounded-control border border-outline-variant bg-surface px-3 text-on-surface"
          />
        </label>
        <Button type="submit" disabled={!newName.trim()}>
          Add
        </Button>
      </form>
      <Sheet title={editing?.row.name ?? ""} open={editing !== null} onClose={() => setEditing(null)}>
        {editing && (
          <div className="flex flex-col gap-4">
            <label className="block">
              <span className="t-label text-on-surface">Name</span>
              <input
                value={editing.name}
                maxLength={60}
                onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                className="t-body mt-1 min-h-11 w-full rounded-control border border-outline-variant bg-surface px-3 text-on-surface"
              />
            </label>
            <AmountField
              id="other-income-amount"
              label="Amount"
              value={editing.text}
              onChange={(text) => {
                setError("");
                setEditing({ ...editing, text });
              }}
              autoFocus
              onEnter={() => void commit()}
              currency={data.settings.currency}
            />
            <div className="flex flex-wrap items-end gap-3">
              <label className="flex flex-col">
                <span className="t-label text-on-surface">Month</span>
                <select
                  value={editing.idx}
                  onChange={(e) => {
                    const idx = Number(e.target.value);
                    setEditing({ ...editing, idx, on: !isOnce(editing.row) && goesOn(monthsOf(editing.row.id), idx) });
                  }}
                  className="t-body mt-1 min-h-11 rounded-control border border-outline-variant bg-surface px-3 text-on-surface"
                >
                  {MONTH_SHORT.map((m, i) => (
                    <option key={m} value={i}>
                      {m} {year}
                    </option>
                  ))}
                </select>
              </label>
              {editing.idx < 11 && <HowFar monthIdx={editing.idx} on={editing.on} onChange={(on) => setEditing({ ...editing, on })} />}
            </div>
            <label className="block">
              <span className="t-label text-on-surface">
                Note <span className="font-normal text-on-surface-muted">(optional)</span>
              </span>
              <input
                value={editing.note}
                onChange={(e) => setEditing({ ...editing, note: e.target.value })}
                className="t-body mt-1 min-h-11 w-full rounded-control border border-outline-variant bg-surface px-3 text-on-surface"
              />
            </label>
            <div>
              <Button
                look="danger"
                onClick={() => {
                  const { row } = editing;
                  setEditing(null);
                  void save(removeOther(other, row.id), `${row.name} is gone from every month.`);
                }}
              >
                Remove {editing.row.name}
              </Button>
            </div>
            <SheetFoot error={error}>
              <Button look="main" className="w-full" onClick={() => void commit()}>
                Save
              </Button>
            </SheetFoot>
          </div>
        )}
      </Sheet>
    </section>
  );
}

/** Bring in a payslip or a sheet (C134): a copied table, a CSV or
 *  pasted payslip text is read here and shown first — person, pay
 *  date, each line, where it will go, old and new amount. Unsure
 *  lines are marked and left out until chosen; nothing saves without
 *  a yes; the file itself is not kept after reading. PDF and
 *  Excel files are read here too; a picture goes to Muse's chat. */
function ImportSheet({
  open,
  onClose,
  sources,
  onApply,
}: {
  open: boolean;
  onClose: () => void;
  sources: IncomeSource[];
  onApply: (next: IncomeSource[], label: string) => Promise<void>;
}) {
  const data = useData();
  const [text, setText] = useState("");
  const [fileNote, setFileNote] = useState("");
  const [personId, setPersonId] = useState("");
  const [payDate, setPayDate] = useState("");
  const [targets, setTargets] = useState<Record<number, string>>({});
  const parsed = useMemo(() => (text.trim() ? parseIncomeImport(text) : { lines: [], droppedSensitive: 0 }), [text]);
  const person = sources.find((s) => s.id === personId) ?? sources[0];
  const imported = readJson<{ person: string; payDate: string; gross: number; takeHome: number }[]>(data, "planner_imported_payslips", []);
  const grossLine = parsed.lines.find((l) => /gross/i.test(l.label) || euGross(l.label));
  const takeHomeLine = parsed.lines.find((l) => /take.?home|net pay/i.test(l.label));
  const duplicate =
    person && payDate && grossLine?.cents != null && takeHomeLine?.cents != null
      ? isDuplicatePayslip(imported, { person: person.name, payDate, gross: grossLine.cents, takeHome: takeHomeLine.cents })
      : false;

  const [locked, setLocked] = useState<File | null>(null);
  const [password, setPassword] = useState("");
  const [slips, setSlips] = useState<Payslip[]>([]);
  const people = useMemo(() => peopleOf(slips), [slips]);
  const dayFirst = !/^(united-states|)$/.test(data.settings.country ?? "");
  const onFiles = async (files: File[]) => {
    setSlips([]);
    setText("");
    for (const f of files) await onFile(f);
  };
  const onFile = async (f: File, withPassword?: string) => {
    setFileNote("");
    setLocked(null);
    setTargets({});
    try {
      const bytes = new Uint8Array(await f.arrayBuffer());
      if (bytes[0] === 0x25 && bytes[1] === 0x50) {
        const pdf = await readPdf(bytes.slice(), withPassword);
        const found = pdf.problem ? [] : readPayslips(pdf.words, dayFirst);
        // Only what adds up is trusted; the rest goes the older way, line by line.
        if (found.some((s) => s.addsUp && s.netCents > 0)) {
          setPassword("");
          setSlips((now) => [...now, ...found]);
          return;
        }
      }
      const got = await payslipText(bytes, readPdf, withPassword);
      setPassword("");
      if (got.problem === "password" || got.problem === "wrong-password") {
        setLocked(f);
        setText("");
        setFileNote(
          got.problem === "password" ? "This PDF needs its password. It is used once and never saved." : "That password didn't open it.",
        );
      } else if (got.problem === "old-excel")
        setFileNote("This is the old Excel format. Save it as .xlsx first, or paste the table below.");
      else if (got.problem || !got.text.trim())
        setFileNote("This one is a picture, with no text to read. Attach it in the Muse chat, or paste its text below.");
      else setText(got.text);
    } catch (e) {
      setFileNote(e instanceof Error ? e.message : "That file couldn't be read.");
    }
  };

  // Where a line goes unless the person chooses otherwise. The menu shows this
  // same answer, so nothing is saved that wasn't on screen.
  const targetOf = (l: (typeof parsed.lines)[number], i: number, lines: PayslipLine[]): string => {
    if (targets[i]) return targets[i]!;
    return payslipTarget(l, lines);
  };

  const apply = async () => {
    if (!person) return;
    const filled = fillPayslip(
      parsed.lines,
      parsed.lines.map((l, i) => targetOf(l, i, person.lines)),
      person,
    );
    const next = sources.map((s) => (s.id === person.id ? { ...s, ...filled } : s));
    onClose();
    setText("");
    await onApply(next, "The payslip was brought in — one Undo takes it back.");
  };

  return (
    <Sheet title="Bring in a payslip or a sheet" open={open} onClose={onClose}>
      <div className="flex flex-col gap-3">
        <p className="t-body-sm text-on-surface-muted">
          The file is never kept. Tax numbers, account numbers and addresses are never saved or shown.
        </p>
        {people.length > 0 ? (
          <TextButton onClick={() => setSlips([])}>Choose other files</TextButton>
        ) : (
          <FileDrop
            label="Drop your payslips here, or choose files"
            hint="PDF, Excel, CSV or text, up to 8 MB each. One file can hold a whole year, or two people."
            accept=".pdf,.xlsx,.csv,.txt,.tsv,application/pdf,text/csv,text/plain"
            multiple
            onFiles={(files) => void onFiles(files)}
            onError={setFileNote}
          />
        )}
        {fileNote && (
          <p role="alert" className="t-body-sm rounded-control bg-warning-container px-3 py-2 text-on-warning-container">
            {fileNote}
          </p>
        )}
        {locked && (
          <form
            className="flex items-end gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              void onFile(locked, password);
            }}
          >
            <label className="flex flex-1 flex-col gap-1">
              <span className="t-label text-on-surface">Password</span>
              <input
                {...FIELDS.readPdf.password}
                type="password"
                autoComplete="off"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="t-body min-h-11 rounded-control border border-outline bg-surface px-3 text-on-surface"
              />
            </label>
            <Button look="main" type="submit" disabled={!password}>
              Open it
            </Button>
          </form>
        )}
        {people.length > 0 && (
          <PayslipsFound
            key={slips.length}
            people={people}
            sources={sources}
            onSave={(next, count) => {
              onClose();
              setSlips([]);
              void onApply(next, count > 1 ? `${count} paychecks saved.` : "The paycheck is saved.");
            }}
          />
        )}
        {people.length === 0 && <MuseInstead what="payslips" />}
        <label className={people.length > 0 ? "hidden" : "flex flex-col gap-1"}>
          <span className="t-label text-on-surface">Or paste the payslip or table</span>
          <textarea
            aria-label="Paste a payslip or table"
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={5}
            className="t-body rounded-control border border-outline bg-surface px-3 py-2 text-on-surface"
            placeholder={"Gross pay\t2,160.00\n401(k)\t150.00"}
          />
        </label>
        {parsed.droppedSensitive > 0 && (
          <p className="t-body-sm text-on-surface-muted">
            {parsed.droppedSensitive} line{parsed.droppedSensitive === 1 ? "" : "s"} that looked like a tax number, account number or
            address {parsed.droppedSensitive === 1 ? "was" : "were"} left out — never saved, never shown.
          </p>
        )}
        {parsed.lines.length > 0 && (
          <>
            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1">
                <span className="t-label text-on-surface">Person</span>
                <select
                  aria-label="Person"
                  value={person?.id ?? ""}
                  onChange={(e) => setPersonId(e.target.value)}
                  className="t-body min-h-11 rounded-control border border-outline bg-surface px-3 text-on-surface"
                >
                  {sources.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="t-label text-on-surface">Pay date</span>
                <input
                  type="date"
                  aria-label="Pay date"
                  value={payDate}
                  onChange={(e) => setPayDate(e.target.value)}
                  className="t-body min-h-11 rounded-control border border-outline bg-surface px-3 text-on-surface"
                />
              </label>
            </div>
            {duplicate && (
              <p role="alert" className="t-body-sm rounded-control bg-warning-container px-3 py-2 text-on-warning-container">
                This looks like the same payslip — same person, pay date, gross and take-home as one already brought in. Bringing it in
                again would count it twice.
              </p>
            )}
            <div className="flex flex-col divide-y divide-outline-variant rounded-control border border-outline-variant">
              {parsed.lines.map((l, i) => {
                const oldLine = person?.lines.find((x) => x.name.toLowerCase() === l.label.toLowerCase());
                const oldCents = /gross/i.test(l.label) ? person?.grossCents : oldLine?.amountCents;
                return (
                  <div key={i} className="flex flex-wrap items-center gap-2 px-3 py-2">
                    <span className="t-body w-full break-words text-on-surface">
                      {l.label}
                      {l.unsure && (
                        <span className="t-label-sm ml-2 rounded-full bg-warning-container px-2 py-0.5 text-on-warning-container">
                          Not sure — left out until you choose
                        </span>
                      )}
                    </span>
                    <span className="num t-body-sm flex-1 text-on-surface-muted">
                      {oldCents != null ? `${formatMoney(oldCents, { cents: true })} → ` : ""}
                      {l.cents != null ? formatMoney(l.cents, { cents: true }) : "couldn't be read"}
                    </span>
                    <select
                      aria-label={`Where ${l.label} goes`}
                      value={targetOf(l, i, person?.lines ?? [])}
                      onChange={(e) => setTargets((t) => ({ ...t, [i]: e.target.value }))}
                      className="t-body-sm min-h-9 rounded-control border border-outline bg-surface px-2 text-on-surface"
                    >
                      <option value="gross">Gross pay</option>
                      {(person?.lines ?? []).map((x) => (
                        <option key={x.id} value={`line:${x.id}`}>
                          {x.name}
                        </option>
                      ))}
                      <option value="out">Leave it out</option>
                    </select>
                  </div>
                );
              })}
            </div>
            <Button look="main" disabled={!person || duplicate} onClick={() => void apply()}>
              Yes — save what was found
            </Button>
            <p className="t-body-sm text-on-surface-muted">Nothing saves without this yes, and one Undo takes the whole import back.</p>
          </>
        )}
      </div>
    </Sheet>
  );
}
