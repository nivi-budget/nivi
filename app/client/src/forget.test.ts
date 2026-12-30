import { expect, test } from "bun:test";
import { forgetCopy } from "./data";

test("deleting the data takes the copy in the browser along, and minds no missing storage", () => {
  const had = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const kept = new Map([
    ["budget-last-data-v1", "{}"],
    ["other", "1"],
  ]);
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { removeItem: (k: string) => kept.delete(k) } });
  forgetCopy();
  expect([...kept.keys()]).toEqual(["other"]);
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: undefined });
  expect(forgetCopy).not.toThrow();
  if (had) Object.defineProperty(globalThis, "localStorage", had);
  else delete (globalThis as { localStorage?: unknown }).localStorage;
});
