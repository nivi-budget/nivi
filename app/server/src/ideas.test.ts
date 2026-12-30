import { describe, expect, test } from "bun:test";
import { addIdeas, answerIdeas, type IdeaPurchase, type IdeaStore, readIdeas, stillOpen, wordingProblem } from "./ideas";

const buy = (txnId: string, more: Partial<IdeaPurchase> = {}): IdeaPurchase => ({
  txnId,
  date: "2026-12-21",
  merchant: "Harbor Kitchen",
  amount: 42,
  categoryId: "food",
  categorySource: "rule",
  confirmedBy: "",
  isTransfer: 0,
  isSplitChild: 0,
  splitParentId: "",
  paidFromGoalId: "",
  pending: 0,
  deletedAt: "",
  ...more,
});
const books = [
  buy("a"),
  buy("b"),
  buy("hand", { categorySource: "manual" }),
  buy("rent", { merchant: "Rent Co" }),
  buy("back", { amount: -5 }),
  buy("move", { isTransfer: 1 }),
  buy("part", { isSplitChild: 1, splitParentId: "whole" }),
  buy("whole"),
  buy("new", { pending: 1 }),
  buy("there", { categoryId: "travel" }),
];
const map = new Map(books.map((b) => [b.txnId, b]));
const parents = new Set(["whole"]);
const cats = new Set(["food", "travel"]);
const none: IdeaStore = { open: [], answers: [] };
let n = 0;
const add = (store: IdeaStore, ids: string[], more = {}) =>
  addIdeas(
    store,
    [{ title: "Trip, Dec 20 to 27", reason: "You were away then.", categoryId: "travel", purchaseIds: ids, ...more }],
    map,
    parents,
    ["rent co"],
    cats,
    "2026-12-27",
    () => `i${++n}`,
  );

describe("suggestions from Muse", () => {
  test("only purchases nobody decided about are taken; the rest is named", () => {
    const r = add(none, [...books.map((b) => b.txnId), "gone"]);
    expect(r.store.open.length).toBe(1);
    expect(r.store.open[0]!.txnIds).toEqual(["a", "b"]);
    expect(r.added).toBe(2);
    expect(r.left.map((l) => l.id).sort()).toEqual(["back", "gone", "hand", "move", "new", "part", "rent", "there", "whole"]);
  });
  test("a no stays a no for that category, and a yes is remembered", () => {
    const one = add(none, ["a", "b"]).store;
    const after = answerIdeas(one, one.open[0]!.id, ["a"], () => "Harbor Kitchen", "2026-12-27");
    expect(after.open).toEqual([]);
    expect(after.answers.map((x) => [x.yes, x.txnIds])).toEqual([
      [true, ["a"]],
      [false, ["b"]],
    ]);
    expect(add(after, ["b"]).left).toEqual([{ id: "b", why: "the answer was no" }]);
    expect(add(after, ["b"], { categoryId: "food" }).left[0]!.why).toBe("it is there already");
  });
  test("more of the same trip joins the suggestion that waits", () => {
    const two = add(add(none, ["a"]).store, ["a", "b"]);
    expect(two.store.open.length).toBe(1);
    expect(two.store.open[0]!.txnIds).toEqual(["a", "b"]);
    expect(two.left).toEqual([{ id: "a", why: "a suggestion for it is waiting" }]);
  });
  test("long numbers and addresses are refused", () => {
    expect(wordingProblem("Booking 4711 0815 99")).not.toBe("");
    expect(wordingProblem(`From someone${"@"}shop.example`)).not.toBe("");
    expect(wordingProblem("Trip to the coast, Dec 20 to 27")).toBe("");
    expect(add(none, ["a"], { reason: "Booking 123456789" }).added).toBe(0);
  });
  test("a purchase filed by hand meanwhile drops off", () => {
    const { open } = add(none, ["a", "b"]).store;
    const now = new Map(map).set("a", buy("a", { categorySource: "manual" }));
    expect(stillOpen(open, now, parents, cats)[0]!.txnIds).toEqual(["b"]);
    expect(stillOpen(open, map, parents, new Set(["food"]))).toEqual([]);
  });
  test("a damaged store is an empty one", () => {
    expect(readIdeas("oops")).toEqual(none);
    expect(readIdeas("")).toEqual(none);
  });
});
