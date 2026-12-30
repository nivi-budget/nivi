import { afterEach, expect, test } from "bun:test";
import { readDemoAsOf, writeDemoAsOf } from "./demo-date";
import { readDemoHousehold, writeDemoHousehold } from "./demo-household";
import { keepDrop, keepGet, keepReset, keepSet, keepStart } from "./keep";

afterEach(keepReset);
const soon = () => new Promise((r) => setTimeout(r, 350));

test("what a person left is there at once, and goes to the database in one piece", async () => {
  const sent: Record<string, string>[] = [];
  keepStart({ "budget-look": "dark" }, async (v) => sent.push(v));
  expect(keepGet("budget-look")).toBe("dark");
  keepSet("budget-look", "dark");
  keepSet("budget-hide-amounts", "Yes");
  keepSet("budget-viewby-budget", "type");
  expect(keepGet("budget-hide-amounts")).toBe("Yes");
  await soon();
  expect(sent).toEqual([{ "budget-hide-amounts": "Yes", "budget-viewby-budget": "type" }]);
  keepDrop("budget-look");
  expect(keepGet("budget-look")).toBeNull();
});
test("the copy of the data and the first answers stay on the device", async () => {
  const sent: Record<string, string>[] = [];
  keepStart({}, async (v) => sent.push(v));
  keepSet("budget-last-data-v1", "{}");
  keepSet("budget-country-choice", "{}");
  await soon();
  expect(sent).toEqual([]);
  expect(keepGet("budget-country-choice")).toBe("{}");
});
test("the demo's household and date hold where the browser keeps nothing", () => {
  writeDemoHousehold("india");
  writeDemoAsOf("2027-03-20");
  expect([readDemoHousehold(), readDemoAsOf()]).toEqual(["india", "2027-03-20"]);
  writeDemoHousehold("us");
  writeDemoAsOf(null);
  expect([readDemoHousehold(), readDemoAsOf()]).toEqual(["us", null]);
});
