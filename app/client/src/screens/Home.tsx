import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleArrowRight, Eye, EyeOff, Info, Plus, TriangleAlert } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  type AppData,
  accountBalancesMain,
  allTxns,
  billViews,
  convertBetweenCents,
  convertCents,
  goalEntriesMain,
  goalLinks,
  goalMonthlyCents,
  goalObjects,
  goalTargetMainCents,
  hasSampleData,
  incomeSources,
  itemsForTotals,
  kindOf,
  largePurchaseLine,
  mainCurrencyOf,
  monthCategories,
  netWorthForMonth,
  netWorthLikeForLikeChangeCents,
  netWorthSeries,
  openGoals,
  plannedIncomeCents,
  secondCurrencyOf,
} from "../adapter";
import { api } from "../api";
import { Bell } from "../bell";
import { ChartFrame, type Readout } from "../chart-readout";
import { CoverSheet, useCover } from "../cover";
import { useAct, useData, useMonth, useSync } from "../data";
import { CatTile, Pill, PrimaryButton, ShopCircle } from "../design";
import { totalsByGroup } from "../groups";
import { dateLocale } from "../household-style";
import { promisedHoldback } from "../items";
import { homeGoalsStack, useMeasuredWidth } from "../layout";
import {
  type CategoryLine,
  formatMoney,
  formatMoneyCcy,
  goalPlan,
  goalProgress,
  goalSaved,
  hasNoBudget,
  isOver,
  type MonthSummary,
  summarizeMonth,
  toCents,
} from "../money";
import { useNav } from "../nav";
import { problemsOf, SAMPLE_GONE, sheetSilent } from "../notices";
import { nextExtraPaycheck } from "../paychecks";
import { monthLabel, shortDate, whenText } from "../say";
import { Sheet, useElementWidth } from "../ui";
import { showWorth as worthEverywhere } from "../worth";
import { Messages } from "./Messages";
import { AddTransaction } from "./Transactions";

interface Attention {
  id: string;
  text: string;
  amount: number;
  action: string;
  cover?: { from: CategoryLine; to: CategoryLine };
  open?:
    | { page: "budget" }
    | { page: "category"; id: string }
    | { page: "review" }
    | { page: "goals" }
    | { page: "transactions" }
    | { page: "bills" };
}

function needsAttention(data: AppData, s: MonthSummary, today: string): Attention[] {
  const out: Attention[] = [];
  // No bills-due alert here: the Upcoming bills card below already shows
  // what is due and when, and the alert only repeated it.
  for (const line of s.lines.filter((l) => l.status === "over" && l.kind !== "irregular")) {
    const from = s.lines
      .filter((l) => l.kind === "everyday" && l.id !== line.id && l.status === "ok" && l.left >= -line.left)
      .sort((a, b) => b.left - a.left)[0];
    out.push({
      id: `over-${line.id}`,
      text: `${line.name} is ${formatMoney(-line.left)} over.`,
      amount: -line.left,
      action: from ? `Cover from ${from.name}` : "See category",
      cover: from ? { from, to: line } : undefined,
      open: { page: "category", id: line.id },
    });
  }
  for (const line of s.lines.filter((l) => l.status === "fast")) {
    out.push({
      id: `fast-${line.id}`,
      text: `${line.name} is going fast.`,
      amount: line.spent,
      action: "See category",
      open: { page: "category", id: line.id },
    });
  }
  for (const line of s.lines.filter((l) => l.kind === "irregular" && l.status === "over")) {
    out.push({
      id: `irr-${line.id}`,
      text: `${line.name} cost more than planned this month.`,
      amount: -line.left,
      action: "See category",
      open: { page: "category", id: line.id },
    });
  }
  for (const g of openGoals(data)) {
    const plan = goalStatus(data, g, today);
    if (plan?.status === "behind" && plan.short > 0) {
      out.push({
        id: `goal-${g.goalId}`,
        text: `${g.name} needs ${formatMoney(plan.short)} more a month to stay on track.`,
        amount: plan.short,
        action: "See goal",
        open: { page: "goals" },
      });
    }
  }
  if (s.leftToAssign > 0) {
    out.push({
      id: "assign",
      text: `${formatMoney(s.leftToAssign)} doesn't have a place yet.`,
      amount: s.leftToAssign,
      action: "Give it a place",
      open: { page: "budget" },
    });
  }
  // Only unusual spending earns a place here (Part 4): a purchase at or
  // over the household's large-purchase line, transfers and excluded rows
  // never count.
  const largeThreshold = largePurchaseLine(data, today.slice(0, 7));
  const currencyOf = new Map(data.accounts.map((a) => [a.accountId, a.currency || mainCurrencyOf(data)]));
  for (const t of data.transactions) {
    if (
      !t.deletedAt &&
      t.date.slice(0, 7) === today.slice(0, 7) &&
      (convertCents(data, toCents(t.amount), currencyOf.get(t.accountId) ?? "", t.date.slice(0, 7)) ?? 0) >= toCents(largeThreshold) &&
      !t.isTransfer &&
      !t.excludeFromReports
    ) {
      out.push({
        id: `large-${t.txnId}`,
        text: `${t.merchant || "A purchase"} was ${formatMoneyCcy(toCents(t.amount), currencyOf.get(t.accountId) ?? "")} — over the ${formatMoney(toCents(largeThreshold))} line you set for large purchases.`,
        amount: toCents(t.amount),
        action: "See transactions",
        open: { page: "transactions" },
      });
    }
  }
  const reviewOpen = data.reviewItems.filter((r) => r.status === "open").length;
  if (reviewOpen > 0) {
    out.push({
      id: "review",
      text: reviewOpen === 1 ? "One purchase is waiting for a category." : `${reviewOpen} purchases are waiting for a category.`,
      amount: 0,
      action: "Review",
      open: { page: "review" },
    });
  }
  return out;
}

export function goalStatus(data: AppData, g: AppData["goals"][number], today: string) {
  const goal = goalObjects(data).get(g.goalId);
  if (!goal) return null;
  const entries = goalEntriesMain(data);
  const saved = goalSaved(g.goalId, entries, goalLinks(data), accountBalancesMain(data, today.slice(0, 7)));
  const progress = goalProgress(goal, saved, entries);
  return goalPlan(goal, progress, goalMonthlyCents(data, g, today.slice(0, 7)), today);
}

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const cap = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

/** Cumulative everyday spending by day, for this month and for a usual
 *  month: the average cumulative spending by day of month over the
 *  earlier months. A month only counts toward "usual" when it has real
 *  day-by-day history — everyday spending spread over at least five
 *  different days. A month whose spending sits on one or two days (a
 *  monthly summary row, say) would make the average jump in one step and
 *  then run flat, which says nothing about a usual pace; and with fewer
 *  than two such months there is not enough history, so no usual line is
 *  drawn at all. */
function paceSeries(data: AppData, month: string, today: string) {
  const txns = allTxns(data);
  const kindById = new Map(data.categories.map((c) => [c.categoryId, kindOf(c)]));
  const [y = 1970, m = 1] = month.split("-").map(Number);
  const daysInMonth = new Date(y, m, 0).getDate();
  const todayDay = month === today.slice(0, 7) ? Number(today.slice(8, 10)) : daysInMonth;
  const dailyFor = (mo: string) => {
    const daily = new Array<number>(daysInMonth + 1).fill(0);
    const daysUsed = new Set<number>();
    for (const t of txns) {
      if (t.date.slice(0, 7) !== mo || t.hidden || t.splitParent || t.paidFromGoalId) continue;
      if (!t.categoryId || kindById.get(t.categoryId) !== "everyday") continue;
      const d = Number(t.date.slice(8, 10));
      if (d >= 1 && d <= daysInMonth) {
        daily[d] = (daily[d] ?? 0) + t.amount;
        if (t.amount !== 0) daysUsed.add(d);
      }
    }
    return { daily, daysUsed: daysUsed.size };
  };
  const cumulate = (daily: number[]) => {
    const out = [0];
    let run = 0;
    for (let d = 1; d <= daysInMonth; d++) {
      run += daily[d] ?? 0;
      out.push(run);
    }
    return out;
  };
  const thisMonth = cumulate(dailyFor(month).daily);
  const earlier = [...new Set(txns.map((t) => t.date.slice(0, 7)))].filter((mo) => mo < month).filter((mo) => dailyFor(mo).daysUsed >= 5);
  let usual: number[] | null = null;
  if (earlier.length >= 2) {
    const sums = new Array<number>(daysInMonth + 1).fill(0);
    for (const mo of earlier) {
      const c = cumulate(dailyFor(mo).daily);
      for (let d = 0; d <= daysInMonth; d++) sums[d] = (sums[d] ?? 0) + (c[d] ?? 0);
    }
    usual = sums.map((v) => Math.round(v / earlier.length));
  }
  return { thisMonth, usual, todayDay, daysInMonth };
}

function PaceChart({ pace, month, budget }: { pace: ReturnType<typeof paceSeries>; month: string; budget: number }) {
  const { thisMonth, usual, todayDay, daysInMonth } = pace;
  // Drawn for the width it gets (C52): the viewBox matches the rendered
  // width, so the 11px labels are 11px on a phone too, not a desktop
  // chart shrunk down. The plot's headroom (20px) keeps the dashed
  // budget line clear of its label (C54): the label sits above the
  // line with the line's top at y=20 at the highest.
  const [wrapRef, width] = useElementWidth<HTMLDivElement>(540);
  const W = width,
    H = 128,
    base = 108;
  const max = Math.max(1, ...thisMonth, ...(usual ?? []), budget);
  const x = (d: number) => (d / daysInMonth) * W;
  const yv = (v: number) => base - (v / max) * (base - 20);
  const path = (series: number[], upto: number) =>
    series
      .slice(0, upto + 1)
      .map((v, d) => `${d === 0 ? "M" : "L"} ${x(d).toFixed(1)} ${yv(v).toFixed(1)}`)
      .join(" ");
  const midDay = Math.round(daysInMonth / 2);
  const on = (day: number): string => shortDate(`${month}-${String(day).padStart(2, "0")}`);
  const spentNow = thisMonth[todayDay] ?? 0;
  // C130: the shared readout — spent by that day, and the budget, from
  // the same cumulative series the line draws.
  const readouts: Readout[] = [];
  for (let d = 0; d <= todayDay; d++) {
    const lines: Readout["lines"] = [{ label: "Spent by then", value: formatMoney(thisMonth[d] ?? 0) }];
    if (budget > 0) lines.push({ label: "Budget", value: formatMoney(budget) });
    if (usual) lines.push({ label: "Usual by then", value: formatMoney(usual[d] ?? 0) });
    readouts.push({
      title: on(d === 0 ? 1 : d),
      lines,
      note: d === todayDay ? "so far" : undefined,
    });
  }
  return (
    <div ref={wrapRef}>
      <ChartFrame readouts={readouts} label="Everyday spending by day" xPctFor={(d) => (d / daysInMonth) * 100}>
        {(active) => (
          <svg
            viewBox={`0 0 ${W} ${H}`}
            className="block h-auto w-full overflow-visible"
            role="img"
            aria-label={`Spent so far this month: ${formatMoney(spentNow)}${budget > 0 ? `, against a budget of ${formatMoney(budget)} shown as a reference line` : ""}, compared to a usual month`}
          >
            {[24, 64, 108].map((yy) => (
              <line key={yy} x1="0" y1={yy} x2={W} y2={yy} stroke="var(--color-outline-variant)" strokeWidth="1" />
            ))}
            {budget > 0 && (
              <>
                <line
                  x1="0"
                  y1={yv(budget)}
                  x2={W}
                  y2={yv(budget)}
                  stroke="var(--color-on-surface-subtle)"
                  strokeWidth="1.5"
                  strokeDasharray="6 4"
                />
                <text
                  x={W}
                  y={yv(budget) - 6}
                  textAnchor="end"
                  fill="var(--color-on-surface-subtle)"
                  fontSize="11"
                  fontFamily="Lato, sans-serif"
                >
                  Budget {formatMoney(budget)}
                </text>
              </>
            )}
            {usual && (
              <path
                d={path(usual, daysInMonth)}
                fill="none"
                stroke="var(--color-on-surface-subtle)"
                strokeWidth="1.75"
                strokeDasharray="4 4"
                strokeLinecap="round"
              />
            )}
            <path
              d={path(thisMonth, todayDay)}
              fill="none"
              stroke="var(--color-primary)"
              strokeWidth="2.25"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {active !== null && active <= todayDay && (
              <>
                <line x1={x(active)} y1="14" x2={x(active)} y2={base} stroke="var(--color-primary)" strokeWidth="1" opacity="0.45" />
                <circle
                  cx={x(active)}
                  cy={yv(thisMonth[active] ?? 0)}
                  r="6"
                  fill="var(--color-primary)"
                  stroke="var(--color-surface)"
                  strokeWidth="2"
                />
              </>
            )}
            <circle cx={x(todayDay)} cy={yv(spentNow)} r="4.5" fill="var(--color-primary)" stroke="var(--color-surface)" strokeWidth="2" />
            <text
              x={Math.max(0, x(todayDay) - 10)}
              y={Math.max(12, yv(spentNow) - 10)}
              textAnchor="end"
              fill="var(--color-primary)"
              fontSize="11"
              fontWeight="700"
              fontFamily="Lato, sans-serif"
              stroke="var(--color-surface)"
              strokeWidth="4"
              paintOrder="stroke"
            >
              Spent so far
            </text>
            {x(todayDay) > 50 && (
              <text x="0" y="124" fill="var(--color-on-surface-subtle)" fontSize="11" fontFamily="Lato, sans-serif">
                {on(1)}
              </text>
            )}
            {Math.abs(x(midDay) - x(todayDay)) > 40 && (
              <text x={x(midDay) - 14} y="124" fill="var(--color-on-surface-subtle)" fontSize="11" fontFamily="Lato, sans-serif">
                {on(midDay)}
              </text>
            )}
            <text
              x={Math.min(W - 32, Math.max(0, x(todayDay) - 12))}
              y="124"
              fill="var(--color-primary)"
              fontSize="11"
              fontWeight="700"
              fontFamily="Lato, sans-serif"
            >
              Today
            </text>
            {W - 30 - x(todayDay) > 32 && (
              <text x={W - 30} y="124" fill="var(--color-on-surface-subtle)" fontSize="11" fontFamily="Lato, sans-serif">
                {on(daysInMonth)}
              </text>
            )}
          </svg>
        )}
      </ChartFrame>
    </div>
  );
}

/** The design's net-worth trend line for the Home card, plotted from the
 *  same shared series the Accounts chart uses (netWorthSeries — counted
 *  accounts, month by month), so the line always ends at the headline
 *  figure beside it. */
function NetWorthChart({ data, month }: { data: AppData; month: string }) {
  const points = useMemo(() => netWorthSeries(data, month).slice(-6), [data, month]);
  // Drawn for the width it gets (C52), like the pace chart: viewBox
  // width = rendered width, so the month labels stay 11px on a phone.
  const [wrapRef, width] = useElementWidth<HTMLDivElement>(380);
  if (points.length < 2) return null;
  const W = width,
    H = 92,
    base = 76;
  const values = points.map((p) => p.cents);
  const min = Math.min(...values),
    max = Math.max(...values);
  const span = Math.max(1, max - min);
  const x = (i: number) => (i / (points.length - 1)) * W;
  const yv = (v: number) => 8 + (1 - (v - min) / span) * (base - 14);
  const line = points.map((p, i) => `${i === 0 ? "M" : "L"} ${x(i).toFixed(1)} ${yv(p.cents).toFixed(1)}`).join(" ");
  const monthShort = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString(dateLocale(), { month: "short" });
  // C130: the shared readout — the amount at that month, and the
  // change from the point before, in the currency being shown.
  const mainCcy = mainCurrencyOf(data);
  const readouts: Readout[] = points.map((p, i) => {
    const prev = i > 0 ? points[i - 1] : undefined;
    const lines: Readout["lines"] = [{ label: "Net worth", value: formatMoneyCcy(p.cents, mainCcy) }];
    if (prev) {
      const diff = p.cents - prev.cents;
      lines[0]!.sub = diff === 0 ? "no change" : `${diff > 0 ? "+" : "−"}${formatMoneyCcy(Math.abs(diff), mainCcy)}`;
    }
    return {
      title: monthLabel(p.date.slice(0, 7)),
      lines,
      note: i === points.length - 1 && p.date.slice(0, 7) === month ? "so far" : undefined,
    };
  });
  return (
    <div ref={wrapRef}>
      <ChartFrame readouts={readouts} label="Net worth by month">
        {(active) => (
          <svg
            viewBox={`0 0 ${W} ${H}`}
            className="block h-auto w-full overflow-visible"
            role="img"
            aria-label="Net worth over the past months"
          >
            <path d={`${line} L ${W} ${base} L 0 ${base} Z`} fill="var(--color-primary-container)" stroke="none" />
            <path d={line} fill="none" stroke="var(--color-primary)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            {active !== null && points[active] && (
              <>
                <line x1={x(active)} y1="6" x2={x(active)} y2={base} stroke="var(--color-primary)" strokeWidth="1" opacity="0.45" />
                <circle
                  cx={x(active)}
                  cy={yv(points[active]!.cents)}
                  r="5"
                  fill="var(--color-primary)"
                  stroke="var(--color-surface)"
                  strokeWidth="1.5"
                />
              </>
            )}
            <circle
              cx={W}
              cy={yv(values[values.length - 1] ?? 0)}
              r="3.5"
              fill="var(--color-primary)"
              stroke="var(--color-surface)"
              strokeWidth="1.5"
            />
            <text x="0" y="90" fill="var(--color-on-surface-subtle)" fontSize="11" fontFamily="Lato, sans-serif">
              {monthShort(points[0]!.date)}
            </text>
            <text x={W / 2 - 10} y="90" fill="var(--color-on-surface-subtle)" fontSize="11" fontFamily="Lato, sans-serif">
              {monthShort(points[Math.floor(points.length / 2)]!.date)}
            </text>
            <text x={W - 24} y="90" fill="var(--color-on-surface-subtle)" fontSize="11" fontFamily="Lato, sans-serif">
              {monthShort(points[points.length - 1]!.date)}
            </text>
          </svg>
        )}
      </ChartFrame>
    </div>
  );
}

/** Something the household can do now, or a note to read. */
interface Step {
  id: string;
  text: string;
  /** Makes the numbers wrong or old. */
  problem?: boolean;
  action?: string;
  run?: () => void;
  onDismiss?: () => void;
}

/** One thing at a time (U24): the most useful step, with its button. The rest is
 *  one tap away and counted, so nothing hides without a word. */
function NextStep({ steps }: { steps: Step[] }) {
  const [all, setAll] = useState(false);
  const first = steps[0];
  if (!first) return null;
  const row = (s: Step, big: boolean) => (
    <div key={s.id} className="flex items-start gap-3 py-3">
      {s.problem ? (
        <TriangleAlert size={20} aria-label="Needs fixing" className="mt-0.5 shrink-0 text-on-warning-container" />
      ) : s.onDismiss ? (
        <Info size={20} aria-label="Good to know" className="mt-0.5 shrink-0 text-on-surface-muted" />
      ) : (
        <CircleArrowRight size={20} aria-hidden className="mt-0.5 shrink-0 text-primary" />
      )}
      <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <span className="t-body min-w-0 flex-1 basis-44 break-words text-on-surface">{s.text}</span>
        <span className="flex items-center gap-4">
          {s.action &&
            (big ? (
              <PrimaryButton className="shrink-0" onClick={s.run}>
                {s.action}
              </PrimaryButton>
            ) : (
              <button type="button" onClick={s.run} className="t-label min-h-9 text-primary hover:underline">
                {s.action}
              </button>
            ))}
          {s.onDismiss && (
            <button type="button" onClick={s.onDismiss} className="t-label min-h-9 text-primary hover:underline">
              Dismiss
            </button>
          )}
        </span>
      </div>
    </div>
  );
  return (
    <section aria-label="Next step" className="card mt-4 divide-y divide-outline-variant px-4 min-[900px]:mt-5 min-[900px]:px-5">
      {row(first, true)}
      {all && steps.slice(1).map((s) => row(s, false))}
      {steps.length > 1 && (
        <button
          type="button"
          aria-expanded={all}
          onClick={() => setAll(!all)}
          className="t-label flex min-h-10 w-full items-center text-left text-on-surface-muted hover:text-on-surface"
        >
          {all ? "Show less" : `${steps.length - 1} more`}
        </button>
      )}
    </section>
  );
}

const OPENED_AT = Date.now();

export function Home() {
  const data = useData();
  const sync = useSync();
  const checkStale = sheetSilent(data.lastCheckAt, OPENED_AT, Date.now());
  const [addOpen, setAddOpen] = useState(false);
  const { month, today } = useMonth();
  const nav = useNav();
  const act = useAct();
  const [coverFor, setCoverFor] = useState<Attention | null>(null);
  // C127 points 4+6: tight-or-not is decided by this page's measured
  // grid width (the app's width where it lands), not the screen —
  // when it is tight, a goal's amount goes on its own second line.
  const { ref: homeGridRef, width: homeGridW } = useMeasuredWidth<HTMLDivElement>();
  const goalStack = homeGoalsStack(homeGridW);

  const txns = useMemo(() => allTxns(data), [data]);
  const cats = useMemo(() => monthCategories(data, month, txns), [data, month, txns]);
  const summary = useMemo(
    () => summarizeMonth(cats, txns, plannedIncomeCents(data, month), month, today),
    [data, cats, txns, month, today],
  );
  const attention = useMemo(() => needsAttention(data, summary, today), [data, summary, today]);

  // What makes the numbers wrong or old: every one of them, with its fix.
  const bank = useQuery({ queryKey: ["bank-accounts"], queryFn: () => api.getNewBankAccounts({}) }).data;
  const problems = problemsOf({
    failed: sync.failed,
    stale: checkStale,
    openLink: data.settings.sheet_anyone_link === "Yes",
    bank: bank?.trouble ?? null,
    newAccounts: bank?.accounts.length ?? 0,
    unpriced: useMemo(() => txns.filter((t) => t.unpriced && !t.hidden).length, [txns]),
    sample: hasSampleData(data),
    now: Date.now(),
  });

  // Notes from Muse or the app itself. Asked for now and then: they come from outside.
  const qc = useQueryClient();
  const notes = useQuery({ queryKey: ["notes"], queryFn: () => api.getNotes({}), refetchInterval: 60_000 }).data?.notes ?? [];
  const release = useQuery({ queryKey: ["release"], queryFn: () => api.getRelease({}) }).data;
  // On for every household from the start; it only waits for one message.
  const muse = useQuery({ queryKey: ["muse-help"], queryFn: () => api.getMuseHelp({}) }).data;
  const updated = release?.before ? release.version : "";
  const dismiss = (id: string): void => {
    if (id === "updated") {
      void act(() => api.chooseRelease({ seen: true }), {}).then(() => qc.invalidateQueries({ queryKey: ["release"] }));
      return;
    }
    void act(() => api.dismissNote({ id }), {}).then(() => qc.invalidateQueries({ queryKey: ["notes"] }));
  };

  const takeSampleOut = () => act(() => api.removeSampleData({}), { toast: SAMPLE_GONE });
  const reviewOpen = data.reviewItems.filter((r) => r.status === "open");
  const extra = nextExtraPaycheck(incomeSources(data), today, 14);
  // In the order they help: what makes the numbers wrong, purchases to file,
  // money that needs a place, then notes.
  const steps: Step[] = [
    ...problems.map((p) => ({
      id: p.id,
      text: p.text,
      problem: true,
      action: p.action,
      run: () => (p.id === "sample" ? void takeSampleOut() : nav.go(p.open)),
    })),
    ...(reviewOpen.length > 0
      ? [
          {
            id: "review",
            text: `${reviewOpen.length} ${reviewOpen.length === 1 ? "purchase" : "purchases"} to check${
              summary.uncategorized > 0 ? `. ${formatMoney(summary.uncategorized)} has no category yet` : ""
            }.`,
            action: "Review",
            run: () => nav.go({ page: "review" }),
          },
        ]
      : []),
    ...(data.ideas.length > 0
      ? [
          {
            id: "ideas",
            text:
              data.ideas.length === 1
                ? `Muse has a suggestion for ${data.ideas[0]!.txnIds.length} ${data.ideas[0]!.txnIds.length === 1 ? "purchase" : "purchases"}: ${data.ideas[0]!.title}.`
                : `Muse has ${data.ideas.length} suggestions for your purchases.`,
            action: "Look",
            run: () => nav.go({ page: "review" }),
          },
        ]
      : []),
    ...(extra
      ? [
          {
            id: "extra-paycheck",
            text: `Extra paycheck coming ${shortDate(extra.date)}: ${formatMoney(extra.amountCents)} from ${extra.sourceName}.`,
            action: "Give it a place",
            run: () => nav.go({ page: "income" }),
          },
        ]
      : []),
    ...attention
      .filter((a) => a.id !== "review")
      .slice(0, 5)
      .map((a) => ({
        id: a.id,
        text: a.text,
        action: a.action,
        run: () => (a.cover ? setCoverFor(a) : a.open && nav.go(a.open)),
      })),
    ...(muse?.state === "new" && data.transactions.length > 0
      ? [
          {
            id: "muse-help",
            text: "Muse can suggest where new purchases belong. It needs a yes from you to start.",
            action: "Set it up",
            run: () => nav.go({ page: "settings", section: "muse" }),
            onDismiss: () =>
              void act(() => api.setMuseHelp({ on: false }), { toast: "Turned off. Settings, Help from Muse turns it on again." }).then(
                () => qc.invalidateQueries({ queryKey: ["muse-help"] }),
              ),
          },
        ]
      : []),
    ...(updated
      ? [
          {
            id: "updated",
            text: `The app is now version ${updated}.`,
            action: "What's new",
            run: () => nav.go({ page: "settings", section: "about" }),
            onDismiss: () => dismiss("updated"),
          },
        ]
      : []),
    ...notes.map((n) => {
      const page = n.page;
      return {
        id: n.id,
        text: n.text,
        ...(page === "none" ? {} : { action: "Open", run: () => nav.go({ page }) }),
        onDismiss: () => dismiss(n.id),
      };
    }),
  ];

  const pace = useMemo(() => paceSeries(data, month, today), [data, month, today]);

  // The same groups as the Budget page, the same totals: what is over first, then
  // the biggest. Spending without a category rides in Other, as it does there.
  const groups = useMemo(() => {
    const all = [...totalsByGroup(data, summary.lines).values()].map((b) => {
      const spent = b.spent + (b.group.id === "other" ? summary.uncategorized : 0);
      return {
        id: b.group.id,
        name: b.group.name,
        color: b.group.color,
        spent,
        budget: b.planned,
        left: b.left - (spent - b.spent),
        unplanned: b.lines.every(hasNoBudget),
      };
    });
    if (summary.uncategorized > 0 && !all.some((g) => g.id === "other"))
      all.push({
        id: "other",
        name: "Not sorted yet",
        color: "#73736E",
        spent: summary.uncategorized,
        budget: 0,
        left: 0,
        unplanned: true,
      });
    const over = (g: (typeof all)[number]): number => (!g.unplanned && isOver(g.left) ? 1 : 0);
    return all
      .filter((g) => g.budget > 0 || g.spent > 0)
      .map((g) => ({ ...g, over: over(g) === 1 }))
      .sort((a, b) => over(b) - over(a) || b.budget - a.budget || b.spent - a.spent);
  }, [summary, data]);
  const GROUPS_SHOWN = 5;

  const [y = 1970, m = 1] = month.split("-").map(Number);
  const daysInMonth = new Date(y, m, 0).getDate();
  const todayDay = month === today.slice(0, 7) ? Number(today.slice(8, 10)) : month < today.slice(0, 7) ? daysInMonth : 0;
  const elapsed = daysInMonth > 0 ? todayDay / daysInMonth : 0;

  const everydayStatus = summary.lines.filter((l) => l.kind === "everyday");
  /** The everyday budget for the pace chart's reference line: the
   *  everyday lines' available (budget + carried in), the same total
   *  the Budget card's Everyday row shows as "of $X". */
  const everydayBudget = everydayStatus.reduce((s, l) => s + l.available, 0);
  const everydaySpent = everydayStatus.reduce((s, l) => s + l.spent, 0) + summary.uncategorized;
  // The pill judges the everyday total only (everydayLeft — bill and
  // non-monthly overspend never nets into it): "Over" only when the
  // everyday total itself is over by a real dollar. A fast pace warns.
  // Before any amount is planned there is nothing to be over: the card says
  // what was spent and offers to set a budget.
  const everydayUnplanned = everydayStatus.every(hasNoBudget);
  const pacePill = everydayUnplanned
    ? { tone: "muted" as const, text: "No budget" }
    : isOver(summary.everydayLeft)
      ? { tone: "error" as const, text: "Over" }
      : everydayStatus.some((l) => l.status === "fast")
        ? { tone: "warning" as const, text: "Spending fast" }
        : { tone: "primary" as const, text: "On pace" };

  // Out of sight until somebody asks, each time Home opens (U43).
  const [showWorth, setShowWorth] = useState(false);
  useEffect(() => worthEverywhere(false), []);
  const nw = useMemo(() => netWorthForMonth(data, month), [data, month]);
  // C104: the same net worth in the second currency, when one is set.
  const secondCcy = secondCurrencyOf(data);
  const nwSecond = secondCcy !== "" ? convertBetweenCents(data, Math.round(nw.total * 100), mainCurrencyOf(data), secondCcy, month) : null;
  // The change pill reads the same shared series the chart draws: this
  // month's point against the previous month's, like-for-like (C45) —
  // only accounts present at both points are compared, so an account
  // added this month does not read as a gain.
  const nwChange = useMemo(() => {
    const series = netWorthSeries(data, month);
    const last = series[series.length - 1];
    const prev = series[series.length - 2];
    return last && prev ? netWorthLikeForLikeChangeCents(data, month, prev, last) : null;
  }, [data, month]);

  const goals = useMemo(() => {
    const entries = goalEntriesMain(data);
    const links = goalLinks(data);
    const balances = accountBalancesMain(data, month);
    return openGoals(data).map((g) => {
      const saved = goalSaved(g.goalId, entries, links, balances);
      const target = goalTargetMainCents(data, g);
      return { id: g.goalId, name: g.name, saved, target, pct: target > 0 ? Math.min(100, Math.round((saved / target) * 100)) : 0 };
    });
  }, [data]);
  const goalsSavedTotal = goals.reduce((s, g) => s + g.saved, 0);

  const upcoming = useMemo(
    () =>
      billViews(data, today)
        .filter((b) => !b.paid && b.due >= today && b.due <= addDays(today, 14))
        .slice(0, 3),
    [data, today],
  );
  const upcomingTotal = upcoming.reduce((s, b) => s + b.amount, 0);

  const splitParents = useMemo(() => {
    const s = new Set<string>();
    for (const t of data.transactions) if (t.splitParentId && !t.deletedAt) s.add(t.splitParentId);
    return s;
  }, [data]);
  const catById = useMemo(() => new Map(data.categories.map((c) => [c.categoryId, c])), [data]);
  const recent = useMemo(
    () => data.transactions.filter((t) => !t.deletedAt && !t.isTransfer && !splitParents.has(t.txnId)).slice(0, 4),
    [data, splitParents],
  );

  const dateLine = new Date(`${today}T12:00:00`).toLocaleDateString(dateLocale(), { weekday: "long", month: "long", day: "numeric" });
  // The everyday card's number is the everyday-only left; a bill or
  // non-monthly category that is over is named separately, underneath.
  // C131: money promised to a switched-on item inside an everyday
  // category (Yoga, due on the 28th) is not free to spend — it is held
  // back from this card's figure and from the amount a day, while the
  // category's own row on Budget still shows its full left.
  const holdback = useMemo(() => {
    const kindById = new Map(data.categories.map((c) => [c.categoryId, kindOf(c)]));
    const txnsByCategory = new Map<string, { merchant: string; amount: number; date: string }[]>();
    for (const t of data.transactions) {
      if (t.deletedAt || t.isTransfer || t.isSplitChild || !t.date.startsWith(month)) continue;
      const list = txnsByCategory.get(t.categoryId) ?? [];
      list.push({ merchant: t.merchant, amount: toCents(t.amount), date: t.date });
      txnsByCategory.set(t.categoryId, list);
    }
    const leftByCategory = new Map(summary.lines.map((l) => [l.id, l.left]));
    return promisedHoldback({
      items: itemsForTotals(data, month, mainCurrencyOf(data)),
      kindById,
      txnsByCategory,
      leftByCategory,
      recurring: data.recurring,
      month,
    });
  }, [data, month, summary]);
  const left = summary.everydayLeft - holdback.total;
  const perDay = summary.daysLeft > 0 ? Math.max(0, Math.floor(Math.max(0, left) / summary.daysLeft)) : 0;
  const overFirst = summary.overLines[0];
  const overNote = overFirst ? `${overFirst.name} is ${formatMoney(overFirst.over)} over.` : "";

  const cover = useCover(month);

  return (
    <>
      {/* Header — desktop row, phone stacked (the shell draws the bars). */}
      <header className="flex items-center justify-between gap-4">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-3">
          <h1 className="t-headline-lg line-clamp-2 min-w-0 break-words text-on-surface">
            {data.settings.household_name?.trim() || "Home"}
          </h1>
          <span className="t-body-sm hidden text-on-surface-muted min-[900px]:inline">{dateLine}</span>
          <span className="t-body-sm text-on-surface-muted min-[900px]:hidden">
            {new Date(`${month}-02T12:00:00`).toLocaleDateString(dateLocale(), { month: "long", year: "numeric" })}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <PrimaryButton onClick={() => setAddOpen(true)}>
            <Plus size={18} aria-hidden /> Add<span className="max-[899px]:sr-only"> transaction</span>
          </PrimaryButton>
          <Bell onPhone />
        </div>
      </header>
      <AddTransaction open={addOpen} onClose={() => setAddOpen(false)} />

      <Messages />
      <NextStep steps={steps} />

      <div
        ref={homeGridRef}
        className="mt-3 flex flex-col gap-3 min-[900px]:mt-5 min-[900px]:grid min-[900px]:grid-cols-12 min-[900px]:items-start min-[900px]:gap-5"
      >
        {/* Left column */}
        <div className="contents min-[900px]:col-span-7 min-[900px]:flex min-[900px]:flex-col min-[900px]:gap-5">
          {/* Everyday spending */}
          <article className="card order-1 flex flex-col gap-4 p-4 min-[900px]:p-5">
            <div className="flex items-start justify-between gap-x-4 gap-y-2 min-[900px]:flex-wrap">
              <div className="flex min-w-0 flex-col gap-1">
                <p className="t-body text-on-surface-muted">
                  <span className="hidden min-[900px]:inline">
                    {everydayUnplanned ? "Everyday spending" : "Left for everyday spending"}
                  </span>
                  <span className="min-[900px]:hidden">Everyday spending</span>
                </p>
                <div className="flex flex-wrap items-baseline gap-x-2.5">
                  <span className={`t-display num ${left === 0 ? "text-on-surface-subtle" : "text-on-surface"}`}>
                    {everydayUnplanned ? (
                      `${formatMoney(everydaySpent)} spent`
                    ) : isOver(summary.everydayLeft) ? (
                      `${formatMoney(-summary.everydayLeft)} over`
                    ) : (
                      <>
                        {formatMoney(Math.max(0, left))}
                        <span className="min-[900px]:hidden"> left</span>
                      </>
                    )}
                  </span>
                  <span className="t-body hidden text-on-surface-muted min-[900px]:inline">
                    {everydayUnplanned
                      ? ""
                      : left > 0
                        ? `about ${formatMoney(perDay)} a day`
                        : isOver(summary.everydayLeft)
                          ? "covered from another part of the budget"
                          : ""}
                    {overNote && !isOver(summary.everydayLeft) ? `${left > 0 ? "." : ""} ${overNote}` : ""}
                  </span>
                </div>
                <p className="t-body-sm text-on-surface-muted min-[900px]:hidden">
                  {everydayUnplanned
                    ? "No monthly amounts are set yet."
                    : left > 0
                      ? `About ${formatMoney(perDay)} a day for ${summary.daysLeft} ${summary.daysLeft === 1 ? "day" : "days"}`
                      : isOver(summary.everydayLeft)
                        ? "Some other part of the budget can cover it."
                        : "Everyday money is used up."}
                  {overNote && !isOver(summary.everydayLeft) ? `${left > 0 ? "." : ""} ${overNote}` : ""}
                </p>
                {everydayUnplanned && (
                  <button
                    type="button"
                    onClick={() => nav.go({ page: "budget" })}
                    className="t-label min-h-9 self-start text-primary hover:underline"
                  >
                    Set your monthly amounts
                  </button>
                )}
                {holdback.entries.map((e) => (
                  <p key={e.itemId} className="t-body-sm text-on-surface-muted">
                    {formatMoney(e.cents)} kept for {e.name}, due {shortDate(e.due)}
                  </p>
                ))}
              </div>
              <span className="min-[900px]:hidden">
                <Pill tone={pacePill.tone}>{pacePill.text}</Pill>
              </span>
              <div className="hidden flex-wrap items-center gap-x-4 gap-y-1 whitespace-nowrap pt-1 min-[900px]:flex">
                <span className="t-label-sm inline-flex items-center gap-1.5 text-on-surface-muted">
                  <span className="h-0.5 w-3 rounded-full bg-primary" /> Spent so far
                </span>
                <span className="t-label-sm inline-flex items-center gap-1.5 text-on-surface-muted">
                  <span className="h-0.5 w-3 border-t border-dashed border-on-surface-subtle" /> Budget
                </span>
                {pace.usual && (
                  <span className="t-label-sm inline-flex items-center gap-1.5 text-on-surface-subtle">
                    <span className="h-0.5 w-3 border-t border-dashed border-on-surface-subtle" /> Usual
                  </span>
                )}
              </div>
            </div>
            <div className="w-full pt-1">
              <PaceChart pace={pace} month={month} budget={everydayBudget} />
            </div>
          </article>

          {/* Budget groups */}
          <article className="card order-3 flex flex-col gap-4 p-4 min-[900px]:p-5">
            <header className="flex items-center justify-between">
              <h2 className="t-title text-on-surface">Budget</h2>
              <button type="button" onClick={() => nav.go({ page: "budget" })} className="t-label min-h-8 text-primary hover:underline">
                <span className="hidden min-[900px]:inline">Open budget</span>
                <span className="min-[900px]:hidden">See all</span>
              </button>
            </header>
            <div className="flex flex-col gap-3.5">
              {groups.slice(0, GROUPS_SHOWN).map((g) => (
                <div key={g.id} className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-3">
                    <span className="flex min-w-0 items-center gap-2.5">
                      <span aria-hidden className="size-3 shrink-0 rounded-full" style={{ backgroundColor: g.color }} />
                      <span className="t-body-strong truncate text-on-surface">{g.name}</span>
                    </span>
                    <span className="num shrink-0">
                      <span className={`t-body ${g.over ? "text-error" : g.spent === 0 ? "text-on-surface-subtle" : "text-on-surface"}`}>
                        {formatMoney(g.spent)}
                      </span>{" "}
                      <span className="t-body-sm text-on-surface-subtle">
                        {g.unplanned ? "spent, no budget" : `of ${formatMoney(g.budget)}`}
                      </span>
                    </span>
                  </div>
                  <div className="relative h-2 w-full rounded-full bg-surface-muted">
                    <div
                      className={`h-full rounded-full ${g.over ? "bg-error" : "bg-primary"}`}
                      style={{
                        width: `${g.unplanned ? 0 : g.budget > 0 ? Math.min(100, Math.max(0, (g.spent / g.budget) * 100)) : g.spent > 0 ? 100 : 0}%`,
                      }}
                    />
                    {todayDay > 0 && !g.unplanned && (
                      <span
                        aria-hidden
                        className="absolute -top-0.5 h-3 w-0.5 bg-on-surface-muted"
                        style={{ left: `${elapsed * 100}%` }}
                        title="Today"
                      />
                    )}
                  </div>
                </div>
              ))}
              {groups.length > GROUPS_SHOWN && (
                <button
                  type="button"
                  onClick={() => nav.go({ page: "budget" })}
                  className="t-label min-h-8 self-start text-primary hover:underline"
                >
                  {groups.length - GROUPS_SHOWN} more groups
                </button>
              )}
            </div>
          </article>

          {/* Recent transactions — the rows run the card's full width,
              edge to edge, like the account rows on Accounts. */}
          {/* On a phone Transactions is one tap away at the top. */}
          <article className="card hidden flex-col gap-1 overflow-hidden py-5 min-[900px]:order-3 min-[900px]:flex">
            <header className="flex items-center justify-between px-4 min-[900px]:px-5">
              <h2 className="t-title text-on-surface">Recent transactions</h2>
              <button
                type="button"
                onClick={() => nav.go({ page: "transactions" })}
                className="t-label min-h-8 text-primary hover:underline"
              >
                <span className="hidden min-[900px]:inline">See all</span>
                <span className="min-[900px]:hidden">All</span>
              </button>
            </header>
            {recent.length === 0 ? (
              <p className="t-body px-4 text-on-surface-muted min-[900px]:px-5">No purchases yet this month.</p>
            ) : (
              <div className="divide-y divide-outline-variant">
                {recent.map((t) => {
                  const cat = t.categoryId ? catById.get(t.categoryId) : undefined;
                  const cents = toCents(t.amount);
                  return (
                    <div
                      key={t.txnId}
                      role="button"
                      tabIndex={0}
                      aria-label={`${t.merchant || "Purchase"}, ${formatMoney(-cents, { plus: true, cents: true })} — see the purchase`}
                      onClick={() => nav.go({ page: "transaction", id: t.txnId })}
                      onKeyDown={(e) => {
                        if (e.target !== e.currentTarget) return;
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          nav.go({ page: "transaction", id: t.txnId });
                        }
                      }}
                      className="flex min-h-12 w-full cursor-pointer items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors hover:bg-surface-subtle min-[900px]:px-5"
                    >
                      <span className="flex min-w-0 items-center gap-3">
                        <ShopCircle name={t.merchant || "Purchase"} />
                        <span className="min-w-0">
                          {t.merchant ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                nav.go({ page: "merchant", name: t.merchant });
                              }}
                              aria-label={`See everything from ${t.merchant}`}
                              className="t-body-strong block max-w-full truncate text-left text-on-surface hover:underline"
                            >
                              {t.merchant}
                            </button>
                          ) : (
                            <span className="t-body-strong block truncate text-on-surface">Purchase</span>
                          )}
                          <span className="t-label-sm block truncate text-on-surface-subtle">
                            {cap(whenText(t.date, today))} · {t.accountName}
                          </span>
                        </span>
                      </span>
                      <span className="flex shrink-0 items-center gap-4">
                        {cat ? (
                          <span className="t-body-sm hidden items-center gap-1.5 text-on-surface-muted min-[500px]:inline-flex min-[900px]:hidden min-[1150px]:inline-flex">
                            <CatTile name={cat.name} kind={kindOf(cat)} size={20} iconSize={13} />
                            {cat.name}
                          </span>
                        ) : (
                          <span className="t-body-sm hidden text-on-surface-subtle min-[500px]:inline">No category yet</span>
                        )}
                        <span className={`t-body-strong num w-16 text-right ${cents === 0 ? "text-on-surface-subtle" : "text-on-surface"}`}>
                          {formatMoney(-cents, { plus: true, cents: true })}
                        </span>
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </article>
        </div>

        {/* Right column */}
        <div className="contents min-[900px]:col-span-5 min-[900px]:flex min-[900px]:flex-col min-[900px]:gap-5">
          {/* Net worth */}
          <article className="card order-4 flex flex-col gap-3 p-4 min-[900px]:order-2 min-[900px]:p-5">
            <header className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-1">
                  <p className="t-body text-on-surface-muted">Net worth</p>
                  <button
                    type="button"
                    onClick={() => setShowWorth(!showWorth)}
                    aria-pressed={showWorth}
                    aria-label="Show net worth"
                    className="-my-2 inline-flex h-11 w-11 items-center justify-center rounded-control text-on-surface-muted hover:text-on-surface"
                  >
                    {showWorth ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
                  </button>
                </div>
                <div className="mt-0.5 flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                  <span className="t-display num text-on-surface">{showWorth ? formatMoney(Math.round(nw.total * 100)) : "••••"}</span>
                  {showWorth && nwChange != null && nwChange !== 0 && (
                    <Pill tone={nwChange > 0 ? "primary" : "error"}>{formatMoney(nwChange, { plus: true })}</Pill>
                  )}
                </div>
                {showWorth && secondCcy !== "" && nwSecond != null && (
                  <p className="t-body-sm text-on-surface-muted">
                    {formatMoneyCcy(nwSecond, secondCcy)} in {secondCcy}
                  </p>
                )}
                {(showWorth ? nw.unpriced : []).map((u) => (
                  <p key={u.currency} className="t-body-sm text-on-surface-muted">
                    {formatMoneyCcy(u.cents, u.currency)} in {u.currency} is not in this total — no exchange rate for {u.currency}.
                  </p>
                ))}
              </div>
              <button
                type="button"
                onClick={() => nav.go({ page: "reports", tab: "networth" })}
                className="shrink-0 whitespace-nowrap t-label min-h-8 text-primary hover:underline"
              >
                Report
              </button>
            </header>
            {showWorth && (
              <div className="hidden w-full pt-1 min-[900px]:block">
                <NetWorthChart data={data} month={month} />
              </div>
            )}
          </article>

          {/* Goals + Upcoming bills: one card on phones, two on desktop. */}
          <div className="card order-5 flex flex-col gap-3 p-4 min-[900px]:contents">
            <article className="flex flex-col gap-3.5 min-[900px]:order-3 min-[900px]:rounded-card min-[900px]:border min-[900px]:border-outline-variant min-[900px]:bg-surface min-[900px]:p-5 min-[900px]:shadow-[0_1px_2px_rgba(24,24,23,0.04)]">
              <header className="flex items-center justify-between">
                <h2 className="t-title text-on-surface">Goals</h2>
                <span className="t-body-sm num text-on-surface-muted">{formatMoney(goalsSavedTotal)} saved</span>
              </header>
              {goals.length === 0 ? (
                <p className="t-body text-on-surface-muted">No goals yet.</p>
              ) : (
                <div className="flex flex-col gap-3.5">
                  {goals.slice(0, 3).map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => nav.go({ page: "goal", id: g.id })}
                      className="flex flex-col gap-1.5 text-left"
                    >
                      {/* C127 point 4: when the page is tight (measured,
                          above), the amount drops to its own second
                          line — the goal's name never touches it. */}
                      <span className={goalStack ? "flex flex-col items-start gap-1" : "flex items-center justify-between"}>
                        <span className="flex items-center gap-2.5">
                          <CatTile name={g.name} kind="saving" />
                          <span className="t-body-strong text-on-surface">{g.name}</span>
                        </span>
                        <span className={`num flex items-center gap-2 ${goalStack ? "w-full justify-between" : ""}`}>
                          <span className="t-body-sm text-on-surface-muted">
                            {g.target > 0
                              ? `${formatMoney(g.saved)} / ${formatMoney(g.target)}`
                              : g.saved > 0
                                ? formatMoney(g.saved)
                                : "Set a target"}
                          </span>
                          {g.target > 0 && <span className="t-label text-primary">{g.pct}%</span>}
                        </span>
                      </span>
                      {g.target > 0 && (
                        <span className="h-2 w-full overflow-hidden rounded-full bg-surface-muted">
                          <span className="block h-full rounded-full bg-primary" style={{ width: `${g.pct}%` }} />
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              )}
              <button
                type="button"
                onClick={() => nav.go({ page: "goals" })}
                className="t-label min-h-8 self-start text-primary hover:underline"
              >
                See all goals
              </button>
            </article>

            <article className="flex flex-col gap-3 border-t border-outline-variant pt-3 min-[900px]:order-4 min-[900px]:rounded-card min-[900px]:border min-[900px]:border-outline-variant min-[900px]:bg-surface min-[900px]:p-5 min-[900px]:shadow-[0_1px_2px_rgba(24,24,23,0.04)]">
              <header className="flex items-center justify-between">
                <h2 className="t-title text-on-surface">Coming up</h2>
                {upcoming.length > 0 && <span className="t-body-sm num text-on-surface-muted">{formatMoney(upcomingTotal)} due</span>}
              </header>
              {upcoming.length === 0 ? (
                <p className="t-body text-on-surface-muted">No recurring charges due in the next two weeks.</p>
              ) : (
                <div className="divide-y divide-outline-variant">
                  {upcoming.map((b) => (
                    <div key={b.id} className="flex items-center justify-between gap-3 py-2.5">
                      <span className="flex items-center gap-2.5">
                        <CatTile name={b.name} kind="bill" size={28} iconSize={16} />
                        <span>
                          <span className="t-body-strong block text-on-surface">{b.name}</span>
                          <span className="t-label-sm block text-on-surface-subtle">
                            {cap(whenText(b.due, today))}
                            {b.isItem && b.categoryName ? ` · ${b.categoryName}` : ""}
                          </span>
                        </span>
                      </span>
                      <span className={`t-body-strong num ${b.amount === 0 ? "text-on-surface-subtle" : "text-on-surface"}`}>
                        {formatMoney(b.amount)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
              <button
                type="button"
                onClick={() => nav.go({ page: "bills" })}
                className="t-label min-h-8 self-start text-primary hover:underline"
              >
                See Recurring
              </button>
            </article>
          </div>
        </div>
      </div>

      <Sheet
        title={coverFor ? `Cover ${coverFor.cover?.to.name ?? ""}` : "Cover"}
        open={coverFor !== null}
        onClose={() => setCoverFor(null)}
      >
        {coverFor?.cover && (
          <CoverSheet
            key={coverFor.id}
            to={coverFor.cover.to}
            lines={summary.lines}
            free={Math.max(0, summary.leftToAssign)}
            onSave={(moves) => void cover(moves, coverFor.cover!.to).then(() => setCoverFor(null))}
            onClose={() => setCoverFor(null)}
          />
        )}
      </Sheet>
    </>
  );
}
