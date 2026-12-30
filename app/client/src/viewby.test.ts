// What a person chose about a page comes back; what can't be read doesn't break it.
import { afterEach, expect, test } from "bun:test";
import { keepReset, keepSet } from "./keep";
import { oneOf, readKept, readViewBy } from "./viewby";

afterEach(keepReset);
const percent = () => readKept("planner-percent", "takehome", oneOf("none", "income", "takehome"));

test("percentages start with take-home, and stay as they were left", () => {
  expect(percent()).toBe("takehome");
  keepSet("budget-kept-planner-percent", JSON.stringify("none"));
  expect(percent()).toBe("none");
});
test("a value from another version, or one that can't be read, is the start again", () => {
  keepSet("budget-kept-planner-percent", JSON.stringify("of gross"));
  expect(percent()).toBe("takehome");
  keepSet("budget-kept-planner-percent", "{");
  expect(percent()).toBe("takehome");
  keepSet("budget-kept-planner-notes", JSON.stringify("yes"));
  expect(readKept("planner-notes", false)).toBe(false);
});
test("group or type, for each page", () => {
  expect(readViewBy("planner")).toBe("group");
  keepSet("budget-viewby-planner", "type");
  expect([readViewBy("planner"), readViewBy("budget")]).toEqual(["type", "group"]);
});
