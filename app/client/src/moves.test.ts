import { expect, test } from "bun:test";
import { apartColors } from "./design";
import { pageMaxWidth } from "./layout";
import { hasGivers, movesOf, netByCategory, savedTogether, takeFrom, undoWords } from "./moves";
import { localDay } from "./say";
import { pctOfIncome } from "./screens/Budget";

const move = (moveId: string, fromCategory: string, toCategory: string, amount: number, more = {}) => ({
  moveId,
  createdAt: `2026-12-1${moveId.length}T10:00:00.000Z`,
  effectiveMonth: "2026-12",
  fromCategory,
  toCategory,
  amount,
  moveType: "move",
  reason: "",
  requestedBy: "Alex",
  status: "applied",
  reversesMoveId: "",
  ...more,
});
const action = (actionId: string, moveIds: string[], canUndo = true) => ({ actionId, moveIds, canUndo });

test("B18: what was moved this month, without what was undone and what undid it", () => {
  const data = {
    moves: [
      move("a", "food", "fun", 15),
      move("bb", "unassigned", "food", 20),
      move("ccc", "food", "gifts", 7),
      move("dddd", "gifts", "food", 7, { reversesMoveId: "ccc" }),
      move("eeeee", "food", "fun", 99, { effectiveMonth: "2026-11" }),
    ],
    actionLog: [action("A1", ["a"]), action("A2", ["bb"], false)],
    // biome-ignore lint/suspicious/noExplicitAny: only the fields that count here
  } as any;
  const moves = movesOf(data, "2026-12");
  expect(moves.map((m) => [m.id, m.cents, m.undo])).toEqual([
    ["bb", 2000, ""],
    ["a", 1500, "A1"],
  ]);
  // Food gave 15 and got 20. Money without a place is no category.
  expect([...netByCategory(moves)].sort()).toEqual([
    ["food", 500],
    ["fun", 1500],
  ]);
});

test("B16: a gap is filled from the first places, and no more than each has", () => {
  const pool = [
    { id: "a", left: 1000 },
    { id: "b", left: 0 },
    { id: "c", left: 5000 },
  ];
  expect([...takeFrom(pool, 1840)]).toEqual([
    ["a", 1000],
    ["c", 840],
  ]);
  expect([...takeFrom(pool, 9000)].reduce((s, [, v]) => s + v, 0)).toBe(6000);
  expect(takeFrom(pool, 0).size).toBe(0);
  // Nothing planned anywhere: there is nothing to cover it with.
  const over = { id: "x", kind: "everyday", left: -500 };
  expect(hasGivers([over, { id: "y", kind: "everyday", left: 0 }], "x", 0)).toBe(false);
  expect(hasGivers([over, { id: "y", kind: "bill", left: 100 }], "x", 0)).toBe(true);
  expect(hasGivers([over], "x", 100)).toBe(true);
});

test("E30: a change made in the evening is of today, not of tomorrow", () => {
  const evening = new Date(2026, 11, 28, 21, 30);
  expect(localDay(evening.toISOString())).toBe("2026-12-28");
  expect(localDay("2026-12-28")).toBe("2026-12-28");
  expect(localDay("")).toBe("");
});

test("U40: wide pages stop growing, the year's table last", () => {
  expect(["planner", "transactions", "reports", "home", "budget"].map(pageMaxWidth)).toEqual([1680, 1440, 1320, 1200, 1200]);
});

test("E33: two lines of one chart never look the same", () => {
  const map = new Map([
    ["Entertainment", "#6B46C1"],
    ["Restaurants", "#553C9A"],
    ["Groceries", "#B7791F"],
  ]);
  const got = apartColors(["Groceries", "Entertainment", "Restaurants"], map);
  expect(got.get("Groceries")).toBe("#B7791F");
  expect(got.get("Entertainment")).toBe("#6B46C1");
  expect(got.get("Restaurants")).not.toBe("#553C9A");
  const names = Array.from({ length: 8 }, (_, i) => `n${i}`);
  expect(new Set(apartColors(names, new Map(names.map((n) => [n, "#6B46C1"]))).values()).size).toBe(8);
});

test("E36: moves saved in one step are undone in one step, and the button says so", () => {
  const line = (id: string, undo: string) => ({ id, from: "a", to: "b", cents: 100, at: "", by: "", undo });
  const all = [line("1", "A"), line("2", "A"), line("3", "B"), line("4", "")];
  expect(all.map((m) => undoWords(savedTogether(all, m).length))).toEqual(["Undo both", "Undo both", "Undo", "Undo"]);
  expect(undoWords(3)).toBe("Undo all 3");
});

test("E36: a little more than the income is never called 100% of it", () => {
  expect([pctOfIncome(201_000, 200_500), pctOfIncome(200_000, 200_000), pctOfIncome(204_000, 200_000)]).toEqual([">100%", "100%", "102%"]);
});
