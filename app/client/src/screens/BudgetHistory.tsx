// Who changed a category's amount, when, and from what to what (SPEC B13).
// Money moved between categories stands in the same list.
import { useMemo, useState } from "react";
import type { AppData } from "../adapter";
import { storedCurrencyOf } from "../adapter";
import { useData, useMonth } from "../data";
import { formatMoneyCcy, toCents } from "../money";
import { localDay, monthLabel, whenText } from "../say";
import { Section, TextButton } from "../ui";

export interface HistoryLine {
  id: string;
  at: string;
  text: string;
  by: string;
  why: string;
  undone: boolean;
}

export function historyLines(data: AppData, categoryId: string, nameOf: (id: string) => string): HistoryLine[] {
  const cat = data.categories.find((c) => c.categoryId === categoryId);
  if (!cat) return [];
  const ccy = storedCurrencyOf(cat.currency);
  const amount = (n: number | null): string => (n === null ? "nothing" : formatMoneyCcy(toCents(n), ccy));
  const changes = data.history
    .filter((h) => h.category === cat.name && h.before !== h.after)
    .map((h) => ({
      id: h.id,
      at: h.at,
      text: `${amount(h.before)} to ${amount(h.after)} ${h.onwards ? `a month, from ${monthLabel(h.month)}` : `for ${monthLabel(h.month)} only`}`,
      by: h.by,
      why: h.why,
      undone: h.undone,
    }));
  const moves = data.moves
    .filter((m) => (m.fromCategory === categoryId || m.toCategory === categoryId) && m.status !== "reversed" && !m.reversesMoveId)
    .map((m) => {
      const out = m.fromCategory === categoryId;
      const other = nameOf(out ? m.toCategory : m.fromCategory);
      return {
        id: m.moveId,
        at: m.createdAt,
        text: `${formatMoneyCcy(toCents(m.amount), ccy)} moved ${out ? "to" : "in from"} ${other}, ${monthLabel(m.effectiveMonth)}`,
        by: m.requestedBy,
        why: m.reason,
        undone: data.moves.some((x) => x.reversesMoveId === m.moveId),
      };
    });
  return [...changes, ...moves].sort((a, b) => b.at.localeCompare(a.at));
}

export function BudgetHistory({ categoryId }: { categoryId: string }) {
  const data = useData();
  const { today } = useMonth();
  const [all, setAll] = useState(false);
  const lines = useMemo(
    () =>
      historyLines(data, categoryId, (id) =>
        id === "unassigned"
          ? "money not assigned yet"
          : (data.categories.find((c) => c.categoryId === id)?.name ?? "a category that is gone"),
      ),
    [data, categoryId],
  );
  if (lines.length === 0) return null;
  return (
    <Section title="Changes to this budget">
      <ul className="divide-y divide-outline-variant">
        {(all ? lines : lines.slice(0, 5)).map((l) => (
          <li key={l.id} className="py-2">
            <p className={`t-body num ${l.undone ? "text-on-surface-muted line-through" : "text-on-surface"}`}>{l.text}</p>
            <p className="t-body-sm text-on-surface-muted">
              {whenText(localDay(l.at), today)}
              {l.by ? ` · ${l.by}` : ""}
              {l.why ? ` · ${l.why}` : ""}
              {l.undone ? " · undone" : ""}
            </p>
          </li>
        ))}
      </ul>
      {lines.length > 5 && <TextButton onClick={() => setAll((v) => !v)}>{all ? "Show less" : `Show all ${lines.length}`}</TextButton>}
    </Section>
  );
}
