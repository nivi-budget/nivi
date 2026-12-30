// Money moved between categories for one month: who gave what to whom, what still
// stands, and what a category has gained or given.
import type { AppData } from "./adapter";
import { toCents } from "./money";

/** The end of a move that is no category: money that has no place yet. */
export const UNASSIGNED = "unassigned";

export interface MoveLine {
  id: string;
  from: string;
  to: string;
  cents: number;
  /** ISO time. */
  at: string;
  by: string;
  /** The change it was part of, while that can be undone; "" otherwise. */
  undo: string;
}

/** What was moved in a month and still stands, newest first. A move that was
 *  undone, and the one that undid it, are both left out. */
export function movesOf(data: Pick<AppData, "moves" | "actionLog">, month: string): MoveLine[] {
  const undone = new Set(data.moves.map((m) => m.reversesMoveId).filter(Boolean));
  const open = new Map<string, string>();
  for (const a of data.actionLog) if (a.canUndo) for (const id of a.moveIds ?? []) open.set(id, a.actionId);
  return data.moves
    .filter((m) => m.effectiveMonth === month && m.status === "applied" && !m.reversesMoveId && !undone.has(m.moveId))
    .map((m) => ({
      id: m.moveId,
      from: m.fromCategory,
      to: m.toCategory,
      cents: toCents(m.amount),
      at: m.createdAt,
      by: m.requestedBy,
      undo: open.get(m.moveId) ?? "",
    }))
    .sort((a, b) => b.at.localeCompare(a.at));
}

/** Per category: more than zero came in, less than zero went out. */
export function netByCategory(moves: MoveLine[]): Map<string, number> {
  const net = new Map<string, number>();
  for (const m of moves) {
    net.set(m.to, (net.get(m.to) ?? 0) + m.cents);
    net.set(m.from, (net.get(m.from) ?? 0) - m.cents);
  }
  net.delete(UNASSIGNED);
  for (const [k, v] of net) if (v === 0) net.delete(k);
  return net;
}

/** Can another place give something to a category that is over? */
export function hasGivers(lines: { id: string; kind: string; left: number }[], to: string, free: number): boolean {
  return free > 0 || lines.some((l) => l.id !== to && l.left > 0 && !["income", "transfer"].includes(l.kind) && l.id !== "paycheck_saving");
}

/** Fills a gap from a list of places, the first ones first. */
export function takeFrom(pool: { id: string; left: number }[], need: number): Map<string, number> {
  const out = new Map<string, number>();
  let gap = need;
  for (const p of pool) {
    const take = Math.min(p.left, gap);
    if (take > 0) out.set(p.id, take);
    gap -= Math.max(0, take);
  }
  return out;
}

/** The moves saved in one step with this one, itself included: one Undo takes them all. */
export const savedTogether = (all: MoveLine[], m: MoveLine): MoveLine[] => (m.undo ? all.filter((x) => x.undo === m.undo) : [m]);

export const undoWords = (n: number): string => (n > 2 ? `Undo all ${n}` : n === 2 ? "Undo both" : "Undo");
