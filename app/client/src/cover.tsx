// Moving money between categories for one month: the form that covers a category
// that is over, and the list of what was moved. Used by Home, the Budget page and
// a category's own page, so that all three say and do the same.
import { useState } from "react";
import type { AppData } from "./adapter";
import { api } from "./api";
import { useAct, useData, useMonth } from "./data";
import { type CategoryLine, formatMoney } from "./money";
import { type MoveLine, movesOf, savedTogether, takeFrom, UNASSIGNED, undoWords } from "./moves";
import { patchMoves } from "./optimistic";
import { localDay, whenText } from "./say";
import { Button, parseAmountInput, TextButton } from "./ui";

interface Part {
  from: { id: string; name: string };
  cents: number;
}

/** Saves a cover as one change with one Undo. */
export function useCover(month: string) {
  const act = useAct();
  return async (parts: Part[], to: CategoryLine): Promise<void> => {
    const total = parts.reduce((s, p) => s + p.cents, 0);
    const moves = parts.map((p) => ({ from: p.from.id, to: to.id, cents: p.cents }));
    await act(() => api.moveBudget({ month, moves }), {
      undoToast:
        parts.length === 1
          ? `Moved ${formatMoney(total)} from ${parts[0]!.from.name} to ${to.name}.`
          : `Moved ${formatMoney(total)} from ${parts.length} places to ${to.name}.`,
      optimistic: (d) => patchMoves(d, month, moves),
    });
  };
}

/** Where the money for a category that is over comes from: one place or a bit from
 *  each. Everyday categories with the most left are filled in first; money without a
 *  place comes before them. Bills and saving stand under "More choices". */
export function CoverSheet({
  to,
  lines,
  free = 0,
  onSave,
  onClose,
}: {
  to: CategoryLine;
  lines: CategoryLine[];
  /** Money of this month that has no place yet, in cents. */
  free?: number;
  onSave: (parts: Part[]) => void;
  onClose: () => void;
}) {
  const need = -to.left;
  const most = (a: { left: number }, b: { left: number }): number => b.left - a.left;
  const first = [
    ...(free > 0 ? [{ id: UNASSIGNED, name: "Money without a place yet", left: free }] : []),
    ...lines.filter((l) => l.id !== to.id && l.kind === "everyday" && l.left > 0).sort(most),
  ];
  const more = lines
    .filter((l) => l.id !== to.id && !["everyday", "income", "transfer"].includes(l.kind) && l.id !== "paycheck_saving" && l.left > 0)
    .sort(most);
  const filled = (): Record<string, string> =>
    Object.fromEntries(
      [...takeFrom(first, need)].map(([id, cents]) => [id, cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2)]),
    );
  const [amounts, setAmounts] = useState<Record<string, string>>(filled);
  const [showMore, setShowMore] = useState(first.length === 0);
  const parts = [...first, ...(showMore ? more : [])]
    .map((l) => ({ from: l, cents: parseAmountInput(amounts[l.id] ?? "") ?? 0 }))
    .filter((p) => p.cents > 0);
  const total = parts.reduce((s, p) => s + p.cents, 0);
  const tooMuch = parts.find((p) => p.cents > p.from.left);
  const row = (l: { id: string; name: string; left: number }, lowers: boolean) => (
    <li key={l.id} className="flex min-h-12 items-center justify-between gap-3 border-b border-outline-variant py-1.5">
      <span className="min-w-0">
        <span className="t-body block truncate text-on-surface">{l.name}</span>
        <span className="t-body-sm num block text-on-surface-muted">
          {formatMoney(l.left)} left{lowers ? ". This lowers it for this month." : ""}
        </span>
      </span>
      <input
        aria-label={`Amount from ${l.name}`}
        inputMode="decimal"
        placeholder="0"
        className="num t-body min-h-11 w-24 rounded-control border border-outline bg-surface px-3 text-right text-on-surface outline-none focus:border-primary"
        value={amounts[l.id] ?? ""}
        onChange={(e) => setAmounts((a) => ({ ...a, [l.id]: e.target.value }))}
      />
    </li>
  );

  return (
    <div>
      <p className="t-body text-on-surface">
        {to.name} is <span className="num font-semibold">{formatMoney(need)}</span> over. Where should it come from? This changes the budget
        of this month only. Nothing moves in the bank.
      </p>
      {first.length === 0 && more.length === 0 && (
        <p className="t-body mt-3 text-on-surface-muted">No other category has money left this month.</p>
      )}
      <ul className="mt-3">{first.map((l) => row(l, false))}</ul>
      {more.length > 0 && !showMore && <TextButton onClick={() => setShowMore(true)}>More choices</TextButton>}
      {showMore && <ul>{more.map((l) => row(l, true))}</ul>}
      {/* The line keeps its place while it is empty, so that the form doesn't jump. */}
      {tooMuch ? (
        <p role="alert" className="t-body mt-2 min-h-6 text-error">
          {tooMuch.from.name} only has {formatMoney(tooMuch.from.left)} left.
        </p>
      ) : (
        <p role="status" className="t-body mt-2 min-h-6 text-on-surface-muted">
          {total < need
            ? `${formatMoney(need - total)} stays over.`
            : total > need
              ? `${formatMoney(total - need)} more than needed. That much is left in ${to.name}.`
              : ""}
        </p>
      )}
      <div className="mt-3 flex gap-3">
        <Button look="main" disabled={tooMuch !== undefined || total === 0} onClick={() => onSave(parts)}>
          Move {formatMoney(total)}
        </Button>
        <Button onClick={onClose}>Not now</Button>
      </div>
    </div>
  );
}

const placeName = (data: AppData, id: string): string =>
  id === UNASSIGNED ? "money without a place" : (data.categories.find((c) => c.categoryId === id)?.name ?? "a category that is gone");

/** What was moved in a month, each with Undo. For one category when `only` is given. */
export function MovesList({ month, only, limit }: { month: string; only?: string; limit?: number }) {
  const data = useData();
  const act = useAct();
  const { today } = useMonth();
  const [all, setAll] = useState(false);
  const every = movesOf(data, month);
  const moves = every.filter((m) => !only || m.from === only || m.to === only);
  const shown = limit && !all ? moves.slice(0, limit) : moves;
  // Several moves saved together are undone together: one button, on the last of them.
  // In one category's list the others may not show, so they are named: Undo takes them too.
  const together = (m: MoveLine): MoveLine[] => savedTogether(every, m);
  const unseen = (m: MoveLine): MoveLine[] => together(m).filter((x) => !moves.includes(x));
  const lastOf = (m: MoveLine, i: number): boolean => m.undo !== "" && !shown.slice(i + 1).some((x) => x.undo === m.undo);
  if (moves.length === 0) return <p className="t-body text-on-surface-muted">Nothing was moved this month.</p>;
  return (
    <>
      <ul className="divide-y divide-outline-variant">
        {shown.map((m, i) => (
          <li key={m.id} className="flex items-center justify-between gap-3 py-2.5">
            <span className="min-w-0">
              <span className="t-body block text-on-surface">
                <span className="num font-semibold">{formatMoney(m.cents)}</span> from {placeName(data, m.from)} to {placeName(data, m.to)}
              </span>
              <span className="t-body-sm block text-on-surface-muted">
                {whenText(localDay(m.at), today)}
                {m.by ? ` · ${m.by}` : ""}
              </span>
              {lastOf(m, i) && unseen(m).length > 0 && (
                <span className="t-body-sm num block text-on-surface-muted">
                  Together with{" "}
                  {unseen(m)
                    .map((x) => `${formatMoney(x.cents)} from ${placeName(data, x.from)}`)
                    .join(" and ")}
                </span>
              )}
            </span>
            {lastOf(m, i) && (
              <TextButton onClick={() => void act(() => api.undo({ actionId: m.undo }), { toast: "Undone." })}>
                {undoWords(together(m).length)}
              </TextButton>
            )}
          </li>
        ))}
      </ul>
      {limit !== undefined && moves.length > limit && (
        <TextButton onClick={() => setAll((v) => !v)}>{all ? "Show less" : `Show all ${moves.length}`}</TextButton>
      )}
    </>
  );
}
