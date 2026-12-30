// More seeds of the storm than storm.test.ts takes: docs/TESTING.md, "The storm".
//   LOCAL_SAVE=1 tools/local/run.sh bun tools/local/storm-run.ts MODE FROM TO STEPS
import { type Mode, storm } from "./storm";

const [mode = "plain", from = "1", to = "10", steps = "40"] = process.argv.slice(2);
const seen = new Set<string>();
const refused = new Map<string, number>();
let n = 0;
for (let seed = Number(from); seed <= Number(to); seed++)
  for (const f of await storm(process.env.LOCAL_APP_DIR!, mode as Mode, seed, Number(steps), refused)) {
    n++;
    // The same fault once, not for every seed that meets it.
    const same = `${f.kind}|${f.what.split(" ")[0]}|${f.why.replace(/[0-9a-f-]{8,}|\d+/g, "#").slice(0, 110)}`;
    if (!seen.has(same)) console.log(`${f.kind} seed ${f.seed} step ${f.step} ${f.what}\n    ${f.why}`);
    seen.add(same);
  }
console.log(`\n${n} faults. What the app refused, and why:`);
for (const [k, c] of [...refused].sort((a, b) => b[1] - a[1])) console.log(c, k);
