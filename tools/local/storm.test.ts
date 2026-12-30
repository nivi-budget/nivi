// Random changes, a sheet that fails or is sorted by hand, two people at once: afterwards
// everybody and the sheet must say the same (docs/TESTING.md, "The storm").
import { expect, mock, test } from "bun:test";
import { type Mode, storm } from "./storm";

const appDir = process.env.LOCAL_APP_DIR!;
mock.module(`${appDir}/client/src/build.ts`, () => ({ VERSION: "1.0.0", BUILD: "", REPOSITORY: "" }));

const WHAT: Record<Mode, string> = {
  plain: "every change reaches the sheet as it is on the screen, and every Undo takes it back",
  fail: "nothing is lost or doubled when Google fails or answers too late",
  hand: "nothing is written to the wrong row when somebody sorts the sheet meanwhile",
  two: "two people changing things at once end up with the same budget",
};
for (const mode of Object.keys(WHAT) as Mode[])
  for (const seed of [1, 2])
    test(`storm, ${WHAT[mode]} (${mode}, seed ${seed})`, async () => {
      expect(await storm(appDir, mode, seed, 25)).toEqual([]);
    }, 60_000);
