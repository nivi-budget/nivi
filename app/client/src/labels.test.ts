import { expect, test } from "bun:test";
import { totalGuardError } from "./items";
import { labelSpots } from "./layout";

test("labels under a chart never lie over each other, nor stick out of it", () => {
  const spots = labelSpots(
    [
      { x: 0, text: "House added" },
      { x: 40, text: "Gold added" },
      { x: 200, text: "Car added" },
      { x: 398, text: "Checking added" },
    ],
    400,
  );
  // The second has no room beside the first; the last ends with the chart.
  expect(spots).toEqual([{ x: 0, anchor: "start" }, null, { x: 200, anchor: "middle" }, { x: 400, anchor: "end" }]);
  expect(labelSpots([], 400)).toEqual([]);
});

test("a total below its items is refused in the budget's own currency", () => {
  const rupees = (c: number) => `₹${c / 100}`;
  expect(totalGuardError(5_000, 10_000, rupees)).toBe("Your items already add up to ₹100. Lower or remove one first.");
  expect(totalGuardError(10_000, 10_000, rupees)).toBeNull();
});
