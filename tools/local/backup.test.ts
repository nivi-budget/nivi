// A backup has to bring everything back. The file here is made from the
// database's own columns, with a value in each, so a column added later and
// forgotten in the restore makes this fail.
import { beforeAll, describe, expect, test } from "bun:test";
import { getTableColumns } from "drizzle-orm";
import { makeHarness } from "./harness";

const appDir = process.env.LOCAL_APP_DIR!;
type H = Awaited<ReturnType<typeof makeHarness>>;
type Row = Record<string, string | number | null>;

async function settle(x: H) {
  for (let i = 0; i < 40; i++) {
    await x.run("drainWrites");
    if ((await x.run("getData")).sync.pending === 0) break;
  }
  await x.run("refreshData");
}

/** Name in the file, table in the schema, and what a column must look like. */
const TABLES: [string, string, Row][] = [
  ["transactions", "transactions", { date: "2026-11-03", month: "2026-11", needsReview: 1, reviewReason: "uncategorized", deletedAt: "" }],
  [
    "categories",
    "categoryMeta",
    { name: "Made-up bakery", type: "expense", annualType: "once", dueMonth: 4, entryBasis: "year", currency: "INR" },
  ],
  [
    "accounts",
    "accounts",
    { currency: "INR", endsOn: "2027-01-02", endedOn: "2027-01-03", paidDate: "2020-01-04", dueDay: 9, remindMonths: 3 },
  ],
  ["goals", "goals", { targetDate: "2027-06-01", currency: "INR" }],
  ["goalAccounts", "goalAccounts", { mode: "part" }],
  ["goalEntries", "goalEntries", { date: "2026-11-04", state: "set_aside" }],
  ["moves", "budgetMoves", {}],
  ["reviewItems", "reviewItems", { date: "2026-11-05", status: "open" }],
  [
    "recurring",
    "recurringItems",
    { lastDate: "2026-11-06", nextExpectedDate: "2026-12-06", category: "Made-up bakery", categoryId: "x-categoryId" },
  ],
  ["rules", "rules", {}],
  ["merchants", "merchantMappings", {}],
  ["tags", "tagDefs", {}],
  ["splitTemplates", "splitTemplates", {}],
  ["balanceSnapshots", "balanceSnapshots", { date: "2026-11-07" }],
  ["netWorthHoldings", "netWorthHoldings", { currency: "INR", asOf: "2026-11-08" }],
  ["netWorthSnapshots", "netWorthSnapshots", { date: "2026-11-09" }],
  ["budgetHistory", "budgetHistory", {}],
  ["statementImports", "statementImports", {}],
  ["budgetItems", "budgetItems", { period: "yearly", dueMonth: 5, firstMonth: "2026-01", lastMonth: "2026-12", currency: "INR" }],
  ["owedItems", "owedItems", { kind: "refund", currency: "INR", due: "2026-12-01", status: "arrived" }],
  ["fxRates", "fxRates", { month: "2026-11", currency: "INR" }],
  ["checkins", "checkins", { weekStart: "2026-11-30" }],
];
/** Kept on the device only, not in the sheet, so a backup cannot return it. */
const LOCAL_ONLY: Record<string, string[]> = { accounts: ["flipSigns"] };

describe("backup and restore", () => {
  let h: H;
  const file: Record<string, unknown> = { version: 2, settings: [], planLines: [], incomeLines: [] };
  beforeAll(async () => {
    h = await makeHarness(appDir);
    await h.run("createWorkbook", { name: "Made-up budget" });
    await settle(h);
    for (const [name, table, special] of TABLES) {
      const cols = getTableColumns((h.schema as Record<string, never>)[table]!) as Record<string, { dataType: string; columnType: string }>;
      let n = 2;
      file[name] = [
        Object.fromEntries(
          Object.entries(cols).map(([c, col]) => {
            if (c in special) return [c, special[c]!];
            if (col.dataType === "string") return [c, `x-${c}`];
            // Yes-or-no columns are whole numbers too; 1 fits both.
            return [c, col.columnType === "SQLiteReal" ? n++ + 0.5 : 1];
          }),
        ),
      ];
    }
  });

  test("every column of every list comes back", async () => {
    const r = await h.run("importBackup", { json: JSON.stringify(file) });
    for (const [name] of TABLES) expect(`${name} ${r.counts[name]}`).toBe(`${name} 1`);
    await settle(h);
    const after = JSON.parse((await h.run("exportBackup")).json) as Record<string, Row[]>;
    const lost: string[] = [];
    for (const [name] of TABLES) {
      const was = (file[name] as Row[])[0]!;
      const { id: _id, ...keys } = was;
      // Its own row, found by the first text column that names it.
      const key = Object.keys(keys).find((k) => /Id$/.test(k) && k !== "accountId") ?? Object.keys(keys)[0]!;
      const now = after[name]!.find((x) => x[key] === was[key]);
      if (!now) lost.push(`${name}: the whole row`);
      else for (const c of Object.keys(keys)) if (now[c] !== was[c]) lost.push(`${name}.${c}: ${was[c]} became ${now[c]}`);
    }
    const allowed = Object.entries(LOCAL_ONLY).flatMap(([t, cs]) => cs.map((c) => `${t}.${c}`));
    expect(lost.filter((x) => !allowed.some((a) => x.startsWith(`${a}:`)))).toEqual([]);
  });

  test("restoring the same file again adds nothing and says so", async () => {
    const before = (await h.run("getData")).transactions.length;
    const r = await h.run("importBackup", { json: JSON.stringify(file) });
    expect(Object.values(r.counts as Record<string, number>).reduce((a, b) => a + b, 0)).toBe(0);
    await settle(h);
    expect((await h.run("getData")).transactions.length).toBe(before);
  });

  test("a file that is not a backup is refused", async () => {
    for (const json of ["{}", "[]", "null", '{"hello":1}', "not json"])
      await expect(h.run("importBackup", { json })).rejects.toThrow(/Nothing was changed/);
  });
});
