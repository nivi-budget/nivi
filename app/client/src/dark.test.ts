import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

test("charts take their colors from the theme, so that they can be read in the dark look", () => {
  const dir = join(import.meta.dir, "screens");
  const fixed = readdirSync(dir)
    .filter((f) => f.endsWith(".tsx"))
    .flatMap((f) =>
      [...readFileSync(join(dir, f), "utf8").matchAll(/(?:fill|stroke)=(?:"#[0-9a-f]{3,6}"|\{[^{}\n]*"#[0-9a-f]{3,6}"[^{}\n]*\})/gi)].map(
        (m) => `${f}: ${m[0]}`,
      ),
    );
  expect(fixed).toEqual([]);
});
