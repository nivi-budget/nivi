import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

test("the pages of what is owned write no amount past the eye (U58)", () => {
  for (const page of ["Accounts", "NetWorthReport"]) {
    const text = readFileSync(join(import.meta.dir, "screens", `${page}.tsx`), "utf8");
    expect(text).not.toMatch(/import \{[^}]*formatMoney[^}]*\} from "\.\.\/money"/);
    expect(text).toContain("useWorthMoney()");
    expect(text).toContain("<WorthEye />");
  }
});

test("the shared design file pulls in no screen", () => {
  for (const file of ["design.tsx", "bell.tsx", "ui.tsx"])
    expect(readFileSync(join(import.meta.dir, file), "utf8")).not.toMatch(/from "\.\/screens\//);
});
