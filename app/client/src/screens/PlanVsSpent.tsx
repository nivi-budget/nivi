// Planned against spent, a bar for each group (SPEC N5).
import { useMemo } from "react";
import { type AppData, allTxns, monthCategories, plannedIncomeCents } from "../adapter";
import { useData, useMonth } from "../data";
import { totalsByGroup } from "../groups";
import { formatMoney, isOver, summarizeMonth } from "../money";
import { monthName } from "../say";

/** Money put aside is saved, not spent, so saving stays out: what is left adds
 *  up to the month's spending, the same as the ring above it. */
export function planVsSpentRows(data: AppData, month: string, today: string) {
  const txns = allTxns(data);
  const summary = summarizeMonth(monthCategories(data, month, txns), txns, plannedIncomeCents(data, month), month, today);
  const lines = summary.lines.filter((l) => l.kind !== "saving");
  const all = [...totalsByGroup(data, lines).values()].map((b) => ({
    id: b.group.id,
    name: b.group.name,
    planned: b.planned,
    spent: b.spent + (b.group.id === "other" ? summary.uncategorized : 0),
    // Spending without a plan is over, as on the Budget page. Not sorted yet is not.
    over: isOver(b.budget > 0 ? b.budget - b.spent - (b.group.id === "other" ? summary.uncategorized : 0) : b.left),
  }));
  if (summary.uncategorized > 0 && !all.some((g) => g.id === "other"))
    all.push({ id: "other", name: "Not sorted yet", planned: 0, spent: summary.uncategorized, over: false });
  return all.filter((g) => g.planned > 0 || g.spent > 0).sort((a, b) => b.planned - a.planned || b.spent - a.spent);
}

export function PlanVsSpent() {
  const data = useData();
  const { month, today } = useMonth();
  const rows = useMemo(() => planVsSpentRows(data, month, today), [data, month, today]);
  if (!rows.some((r) => r.planned > 0)) return null;
  const most = Math.max(...rows.map((r) => Math.max(r.planned, r.spent)));
  const at = (cents: number): string => `${Math.max(0, Math.min(100, (cents / most) * 100))}%`;
  const words = (r: (typeof rows)[number]): string =>
    r.planned === 0
      ? "nothing planned"
      : r.over
        ? `${formatMoney(r.spent - r.planned)} over`
        : `${formatMoney(Math.max(0, r.planned - r.spent))} left`;
  return (
    <section
      className="card mt-4 flex flex-col gap-4 p-4 min-[900px]:mt-5 min-[900px]:p-5"
      aria-label={`Planned against spent in ${monthName(month)}`}
    >
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2 className="t-title text-on-surface">Planned against spent</h2>
        <span className="t-label-sm flex flex-wrap items-center gap-x-4 gap-y-1 text-on-surface-muted">
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden className="h-2.5 w-4 rounded-sm bg-primary" /> Spent
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden className="h-2.5 w-4 rounded-sm bg-error" /> Over the plan
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden className="h-3.5 w-0.5 bg-on-surface" /> Planned
          </span>
        </span>
      </header>
      <ul className="flex flex-col gap-3.5">
        {rows.map((r) => {
          const over = r.over;
          const inPlan = over ? r.planned : r.spent;
          return (
            <li key={r.id}>
              <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                <span className="t-body text-on-surface">{r.name}</span>
                <span className="t-body-sm num text-on-surface-muted">
                  <span className="font-semibold text-on-surface">{formatMoney(r.spent)}</span>
                  {r.planned > 0 ? ` of ${formatMoney(r.planned)}` : ""} ·{" "}
                  <span className={over ? "font-semibold text-error" : ""}>{words(r)}</span>
                </span>
              </div>
              <div aria-hidden className="relative mt-1.5 h-2.5">
                <div className="absolute inset-y-0 left-0 rounded-sm bg-surface-muted" style={{ width: at(r.planned) }} />
                <div className="absolute inset-y-0 left-0 rounded-sm bg-primary" style={{ width: at(inPlan) }} />
                {over && (
                  <div
                    className="absolute inset-y-0 rounded-r-sm bg-error"
                    style={{ left: `calc(${at(r.planned)} + 2px)`, width: `max(3px, calc(${at(r.spent - r.planned)} - 2px))` }}
                  />
                )}
                {r.planned > 0 && (
                  <div className="absolute -inset-y-0.5 w-0.5 bg-on-surface" style={{ left: `calc(${at(r.planned)} - 1px)` }} />
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
