import { expect, test } from "bun:test";
import { compareVersions, readReleases, updateFor, versionName } from "./release";

const r = (version: string, more = {}) => ({
  version,
  date: "2027-01-01",
  sheetFormat: 3,
  reads: [2, 3],
  new: ["Something"],
  fixed: [],
  ...more,
});
const list = (...v: ReturnType<typeof r>[]) => readReleases({ releases: v });

test("versions are ordered as numbers, and a try-out version comes before its release", () => {
  const sorted = ["1.10.0", "1.2.0", "1.2.0-alpha.2", "1.2.0-alpha.10", "0.9.0"].sort(compareVersions);
  expect(sorted).toEqual(["0.9.0", "1.2.0-alpha.2", "1.2.0-alpha.10", "1.2.0", "1.10.0"]);
});

test("from 3 to 5 is one step, and says what 4 brought too", () => {
  const u = updateFor(list(r("4.0.0"), r("5.0.0"), r("3.0.0")), "3.0.0", "stable", 3)!;
  expect(u.to.version).toBe("5.0.0");
  expect(u.includes.map((x) => x.version)).toEqual(["5.0.0", "4.0.0"]);
});

test("try-out versions are offered on the early channel only, and nothing older ever", () => {
  const l = list(r("1.1.0-alpha.1"), r("1.0.0"));
  expect(updateFor(l, "1.0.0", "stable", 3)).toBeNull();
  expect(updateFor(l, "1.0.0", "early", 3)?.to.version).toBe("1.1.0-alpha.1");
  expect(updateFor(l, "2.0.0", "early", 3)).toBeNull();
});

test("a copy built from main is offered nothing", () => {
  expect(updateFor(list(r("9.0.0")), "main", "early", 3)).toBeNull();
  expect([versionName("main"), versionName("1.0.0")]).toEqual(["Test build", "Version 1.0.0"]);
});

test("a version that can't read this sheet is passed over for the newest one that can", () => {
  const l = list(r("3.0.0", { reads: [5] }), r("2.0.0", { reads: [3, 4] }));
  expect(updateFor(l, "1.0.0", "stable", 3)?.to.version).toBe("2.0.0");
});

test("a broken line is left out, a broken list is refused", () => {
  expect(list(r("1.0.0"), r("one"), r("1.0.0"), r("1.1.0", { reads: "3" })).map((x) => x.version)).toEqual(["1.0.0"]);
  expect(() => readReleases({ releases: [r("x")] })).toThrow();
  expect(() => readReleases("<html>")).toThrow();
});
