// A storm of random changes on a made-up budget: two people, a sheet that fails, answers
// late, and is edited by hand. Afterwards the app, the sheet and the other person's app
// must say the same. storm.test.ts runs a few seeds; docs/TESTING.md says how to try more.
import type { FakeSheets } from "./fake-sheets";
import { makeHarness } from "./harness";

// biome-ignore lint/suspicious/noExplicitAny: what the app answers, as a test reads it
type Any = any;
type H = Awaited<ReturnType<typeof makeHarness>>;

export const dice = (seed: number) => {
  let a = seed >>> 0;
  const next = (): number => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { next, int: (n: number) => Math.floor(next() * n), of: <T>(xs: T[]): T => xs[Math.floor(next() * xs.length)] as T };
};
type Dice = ReturnType<typeof dice>;

const SHOPS = ["Harbor Market", "Maple Diner", "Cedar Books", "Corner Bakery", "Night Market", "Pine Pharmacy", "Rent office"];
const live = (d: Any) => d.transactions.filter((t: Any) => !t.deletedAt && !t.parentTxnId);
const spend = (d: Any) => d.categories.filter((c: Any) => c.active && c.type === "expense");

/** One random change, as a tap or the chat would make it. Null: nothing to do it on. */
export function change(d: Any, r: Dice): [string, Any] | null {
  const month = d.today.slice(0, 7);
  const day = `${month}-${String(1 + r.int(Number(d.today.slice(8, 10)))).padStart(2, "0")}`;
  const t = r.of(live(d)) as Any;
  const c = r.of(spend(d)) as Any;
  const c2 = r.of(spend(d)) as Any;
  const a = r.of(d.accounts.filter((x: Any) => x.active)) as Any;
  const g = r.of(d.goals.filter((x: Any) => x.active)) as Any;
  const cents = 100 + r.int(20_000);
  const all: (() => [string, Any] | null)[] = [
    () => [
      "addTransaction",
      {
        date: day,
        merchant: r.of(SHOPS),
        amountCents: cents,
        direction: r.int(9) ? "spent" : "received",
        accountId: a.accountId,
        categoryId: r.int(3) ? c.categoryId : "",
      },
    ],
    () => [
      "addTransaction",
      { date: day, merchant: r.of(SHOPS), amountCents: cents, direction: "spent", accountId: a.accountId, categoryId: c.categoryId },
    ],
    () => t && ["categorize", { txnIds: [t.txnId], categoryId: c.categoryId, always: r.int(5) === 0 }],
    () => t && ["setTxnNote", { txnId: t.txnId, note: `note ${r.int(1000)}` }],
    () => t && ["setTxnTags", { txnIds: [t.txnId], tags: r.of(["", "trip", "trip, gift"]) }],
    () => t && ["setTxnExcluded", { txnId: t.txnId, excluded: r.int(2) === 0 }],
    () => (t && r.int(2) === 0 ? ["deleteTransaction", { txnId: t.txnId }] : null),
    () =>
      t && Math.abs(t.amount) > 2 && !t.isSplit
        ? [
            "splitTransaction",
            {
              txnId: t.txnId,
              parts: [
                { categoryId: c.categoryId, amountCents: 100, note: "" },
                { categoryId: c2.categoryId, amountCents: Math.round(Math.abs(t.amount) * 100) - 100, note: "" },
              ],
            },
          ]
        : null,
    () => {
      const s = d.transactions.find((x: Any) => x.isSplit && !x.deletedAt);
      return s ? ["unsplitTransaction", { txnId: s.txnId }] : null;
    },
    () => ["setPlan", { categoryId: c.categoryId, month, cents, scope: r.of(["month", "onwards"]) }],
    () => ["setPlan", { categoryId: c.categoryId, month, cents, scope: "onwards" }],
    () =>
      c !== c2
        ? [
            "setPlans",
            {
              changes: [c, c2].flatMap((x: Any) =>
                [7, 8, 9].map((m) => ({ categoryId: x.categoryId, month: `${month.slice(0, 5)}0${m}`, cents: cents + m })),
              ),
              label: "Filled 6 amounts",
            },
          ]
        : null,
    () => (c !== c2 ? ["moveBudget", { month, moves: [{ from: c.categoryId, to: c2.categoryId, cents }] }] : null),
    () => ["saveCategory", { name: `Hobby ${r.int(10_000)}`, kind: "everyday", monthlyCents: cents }],
    () => ["saveCategory", { id: c.categoryId, name: `${c.name.split(" ~")[0]} ~${r.int(99)}`, kind: "everyday" }],
    () => [
      "saveItem",
      {
        categoryId: c.categoryId,
        name: `Item ${r.int(99)}`,
        cents,
        period: r.of(["monthly", "yearly"]),
        dueMonth: 6,
        month,
        scope: "onwards",
      },
    ],
    () => {
      const i = r.of(d.items ?? []) as Any;
      return i ? ["removeItem", { itemId: i.itemId, month, scope: "onwards" }] : null;
    },
    () => [
      "saveGoal",
      {
        name: `Goal ${r.int(999)}`,
        targetCents: 500_000,
        monthlyCents: r.int(2) ? cents : null,
        accounts: [{ accountId: a.accountId, mode: "part" }],
      },
    ],
    () => g && ["addGoalMoney", { goalId: g.goalId, accountId: a.accountId, cents: 500 }],
    () => (g && r.int(3) === 0 ? ["setGoalStatus", { goalId: g.goalId, status: r.of(["complete", "archived"]) }] : null),
    () => ["saveBill", { name: `Bill ${r.int(999)}`, cents, dueDay: 1 + r.int(28), categoryId: c.categoryId, accountId: a.accountId }],
    () => ["updateAccountBalance", { accountId: a.accountId, cents: 100_000 + cents, asOf: day }],
    () => ["bulkUpdateBalances", { asOf: day, entries: [{ accountId: a.accountId, cents: 90_000 + cents }] }],
    () => {
      const b = r.of(d.balanceSnapshots) as Any;
      return b ? ["removeBalanceSnapshot", { accountId: b.accountId, date: b.date }] : null;
    },
    () => ["saveRate", { month, currency: r.of(["INR", "EUR"]), rate: 1 + r.int(90) }],
    () => ["saveCheckinStep", { weekStart: `${month}-01`, step: r.of(["one", "two"]), done: r.int(2) === 0 }],
    () => {
      const old = r.of(d.actionLog.filter((l: Any) => l.canUndo)) as Any;
      return old ? ["undo", { actionId: old.actionId }] : null;
    },
    () => {
      const b = r.of(d.bills ?? d.recurring ?? []) as Any;
      return b ? ["markBillPaid", { billId: b.recurringId ?? b.billId }] : null;
    },
    () => ["addOwed", { kind: "person", name: "Sam", what: "Tickets", cents }],
    () => {
      const o = r.of((d.owed ?? []).filter((x: Any) => x.status === "open")) as Any;
      return o ? ["setOwedStatus", { owedId: o.owedId, status: "arrived" }] : null;
    },
    () => ["saveMerchantDefault", { merchant: r.of(SHOPS), categoryId: c.categoryId }],
    () => ["saveRule", { name: `Rule ${r.int(999)}`, matchValue: r.of(SHOPS), actionCategory: c.name }],
    () => {
      const x = r.of(d.rules ?? []) as Any;
      return x ? ["deleteRule", { id: x.ruleId }] : null;
    },
    () => ["setAccountNote", { accountId: a.accountId, note: `n ${r.int(99)}` }],
    () => ["saveSetting", { key: "expected_income_other", value: "" }],
  ];
  return r.of(all)();
}

/** What a person can see: without what was taken out, and what says only when or by which copy. */
export function facts(d: Any): Record<string, Any> {
  const goals = new Set(d.goals.filter((g: Any) => g.active).map((g: Any) => g.goalId));
  const cats = new Set(d.categories.filter((c: Any) => c.active).map((c: Any) => c.categoryId));
  const sum = (xs: Any[], key: (x: Any) => string, n: (x: Any) => number) => {
    const m: Record<string, number> = {};
    for (const x of xs) m[key(x)] = (m[key(x)] ?? 0) + n(x);
    return Object.fromEntries(
      Object.entries(m)
        .filter(([, v]) => Math.abs(v) > 0.004)
        .sort(),
    );
  };
  const moved: Record<string, number> = {};
  for (const m of d.moves)
    for (const [c, sign] of [
      [m.fromCategory, -1],
      [m.toCategory, 1],
    ] as const)
      moved[`${m.effectiveMonth} ${c}`] = (moved[`${m.effectiveMonth} ${c}`] ?? 0) + sign * m.amount;
  const keep: Record<string, (x: Any) => boolean> = {
    transactions: (t) => !t.deletedAt,
    goals: (g) => g.active,
    goalAccounts: (l) => goals.has(l.goalId),
    categories: (c) => c.active,
    planLines: (p) => cats.has(p.categoryId),
    rules: (x) => x.ruleId && x.active !== false,
    // Section is worked out from the kind; what a deleted purchase asked is asked no more.
    reviewItems: (q) => q.status === "open" && d.transactions.some((t: Any) => t.txnId === q.txnId && !t.deletedAt),
    owed: (o) => o.status !== "dropped",
    merchants: (m) => m.defaultCategory !== "" && m.categoryId !== "",
  };
  const key = (x: Any): string =>
    [
      "txnId",
      "categoryId",
      "goalId",
      "accountId",
      "ruleId",
      "itemId",
      "billId",
      "owedId",
      "entryId",
      "merchant",
      "name",
      "month",
      "date",
      "key",
      "step",
      "currency",
    ]
      .map((k) => x[k] ?? "")
      .join("|");
  const out: Record<string, Any> = {
    goalMoney: sum(
      d.goalEntries.filter((e: Any) => goals.has(e.goalId)),
      (e) => `${e.goalId} ${e.accountId}`,
      (e) => e.amount,
    ),
    moved: Object.fromEntries(
      Object.entries(moved)
        .filter(([, v]) => Math.abs(v) > 0.004)
        .sort(),
    ),
  };
  for (const [k, v] of Object.entries(d)) {
    if (
      [
        "sync",
        "savedAt",
        "actionLog",
        "history",
        "changes",
        "notes",
        "release",
        "view",
        "syncVersions",
        "batches",
        "goalEntries",
        "moves",
        "today",
      ].includes(k)
    )
      continue;
    out[k] =
      Array.isArray(v) && v.length && typeof v[0] === "object"
        ? Object.fromEntries(
            (v as Any[])
              .filter(keep[k] ?? (() => true))
              .map((x, i, all) => [`${key(x)}${all.findIndex((y) => key(y) === key(x)) === i ? "" : `#${i}`}`, x])
              .sort(),
          )
        : v;
  }
  return out;
}
/** The first few places where two answers differ. */
export function differ(a: Any, b: Any, path = "", out: string[] = []): string[] {
  if (out.length > 7 || Object.is(a, b)) return out;
  if (a && b && typeof a === "object" && typeof b === "object") {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) differ(a[k], b[k], `${path}.${k}`, out);
    return out;
  }
  if (typeof a === "number" && typeof b === "number" && Math.abs(a - b) < 0.005) return out;
  out.push(`${path}: ${JSON.stringify(a)?.slice(0, 90)} against ${JSON.stringify(b)?.slice(0, 90)}`);
  return out;
}

export async function drain(x: H): Promise<Any> {
  for (let i = 0; i < 40; i++) {
    const { sync } = await x.run("getData");
    if (sync.pending + sync.failed === 0) return sync;
    x.sqlite.run("update pending_writes set next_retry_at = 0 where next_retry_at > 0");
    for (const w of sync.items) if (w.status === "failed") await x.run("retryWrite", { writeId: w.writeId }).catch(() => 0);
    await x.run("drainWrites").catch(() => 0);
  }
  return (await x.run("getData")).sync;
}

export async function household(appDir: string, name = "Storm"): Promise<{ me: H; partner: H; sheets: FakeSheets }> {
  const me = await makeHarness(appDir);
  await me.run("createWorkbook", { name, country: "united-states", currency: "USD" }).catch(() => me.run("createWorkbook", { name }));
  const today = (await me.run("getData")).today;
  for (const [n, c] of [
    ["Checking", 420_000],
    ["Card", 0],
  ] as const)
    await me.run("createManualAccount", {
      name: n,
      kind: "bank",
      currency: "USD",
      cents: c,
      asOf: `${today.slice(0, 7)}-01`,
      showInBudget: true,
    });
  await drain(me);
  const partner = await makeHarness(appDir, { source: "local", isOwner: true }, me.sheets);
  await partner.run("saveDeploymentConfig", { workbook: `https://docs.google.com/spreadsheets/d/${[...me.sheets.books.keys()][0]}/edit` });
  return { me, partner, sheets: me.sheets };
}

export type Mode = "plain" | "fail" | "hand" | "two";
/** What went wrong: which kind, at which step, doing what, and why. */
export type Finding = { kind: string; seed: number; step: number; what: string; why: string };

/** One household through `steps` random changes. An empty answer: the app, the sheet and the
 *  other person's app say the same, every Undo took its change back, and nothing is stuck.
 *  plain: Google answers; fail: it fails or answers late; hand: somebody also sorts the sheet;
 *  two: both change things at once. */
export async function storm(
  appDir: string,
  mode: Mode,
  seed: number,
  steps: number,
  refused = new Map<string, number>(),
): Promise<Finding[]> {
  const found: Finding[] = [];
  // The part of the budget a line stands in is worked out from its kind, so it may be told apart later.
  const say = (kind: string, seed: number, step: number, what: string, why: string) => {
    if (/section: /.test(why) && !why.split("\n").some((l) => !/section: /.test(l))) return;
    found.push({ kind, seed, step, what: what.slice(0, 260), why: why.slice(0, 700) });
  };
  const r = dice(seed);

  const { me, partner, sheets } = await household(appDir);
  const real = sheets.call.bind(sheets);
  let bad = false;
  if (mode !== "plain")
    sheets.call = async (name: string, a: unknown) => {
      const write = /append|update|batchUpdate|clear/i.test(name) && !/batchGet/.test(name);
      if (bad && write && r.int(5) === 0) throw new Error("Google Sheets call failed: the service is unavailable.");
      const out = await real(name, a);
      if (bad && write && r.int(6) === 0) throw new Error("Google Sheets call failed: timed out waiting for the answer.");
      return out;
    };
  const done: string[] = [];
  for (let i = 0; i < steps; i++) {
    const who = mode === "two" && r.int(2) ? partner : me;
    const before = await who.run("getData");
    const c = change(before, r);
    if (!c) continue;
    let ans: { actionId?: string };
    try {
      ans = await who.run(c[0], c[1]);
      done.push(c[0]);
    } catch (e) {
      const m = String((e as Error).message);
      if (/no line in the plan/.test(m)) say("NO-PLAN-LINE", seed, i, `${c[0]} ${JSON.stringify(c[1])} after ${done.slice(-9)}`, m);
      refused.set(`${c[0]}: ${m.slice(0, 110)}`, (refused.get(`${c[0]}: ${m.slice(0, 110)}`) ?? 0) + 1);
      continue;
    }
    if (ans?.actionId && r.int(3) === 0) {
      if (r.int(2)) await who.run("drainWrites").catch(() => 0);
      const can = (await who.run("getData")).actionLog.find((l: { actionId: string }) => l.actionId === ans.actionId);
      if (can?.canUndo) {
        try {
          await who.run("undo", { actionId: ans.actionId });
          if (mode === "fail" || mode === "hand") {
            bad = false;
            const now = differ(facts(before), facts(await who.run("getData")));
            const st = await drain(who);
            if (st.pending + st.failed)
              say(
                "STUCK-AFTER-UNDO",
                seed,
                i,
                `${c[0]} ${JSON.stringify(c[1])}`,
                JSON.stringify(st.items.map((w: { label: string; error: string }) => [w.label, w.error])),
              );
            await who.run("refreshData");
            const d = differ(facts(before), facts(await who.run("getData"))).filter((l) => !/section: /.test(l));
            if (d.length) say("UNDO-LOST", seed, i, `${c[0]} ${JSON.stringify(c[1])}`, d.join("\n    "));
            else if (now.filter((l) => !/section: /.test(l)).length)
              say("UNDO-LATE", seed, i, `${c[0]} ${JSON.stringify(c[1])}`, now.join("\n    "));
          } else if (mode !== "two") {
            const d = differ(facts(before), facts(await who.run("getData")));
            if (d.length) say("UNDO", seed, i, `${c[0]} ${JSON.stringify(c[1])}`, d.join("\n    "));
          }
        } catch (e) {
          if (mode !== "two" || !/has not saved to the sheet yet/.test((e as Error).message))
            say("UNDO-REFUSED", seed, i, `${c[0]} ${JSON.stringify(c[1])}`, String((e as Error).message));
        }
      }
    }
    bad = mode !== "plain";
    if (r.int(4) === 0) await who.run("drainWrites").catch((e: Error) => say("DRAIN-THROWS", seed, i, c[0], e.message));
    if (mode === "two" && r.int(6) === 0) await who.run("refreshData").catch(() => 0);
    if (mode === "hand" && r.int(8) === 0) {
      const t = [...sheets.books.values()][0]!.tabs.find((x) => x.title === "Transactions")!;
      const [head, ...rows] = t.rows;
      const full = rows.filter((x) => x.some((v) => v !== ""));
      t.rows = [head!, ...full.sort(() => r.next() - 0.5)];
    }
    bad = false;
    if (r.int(5) === 0 && mode === "plain") {
      const s = await drain(me);
      if (s.pending + s.failed) say("STUCK", seed, i, c[0], JSON.stringify(s.items?.[0]).slice(0, 400));
      const a = facts(await me.run("getData"));
      await me.run("refreshData");
      const d = differ(a, facts(await me.run("getData")));
      if (d.length) say("SHEET-DIFFERS", seed, i, `${c[0]} after ${done.slice(-6).join(",")}`, d.join("\n    "));
    }
  }
  let stuck = 0;
  for (const x of [me, partner]) {
    const s = await drain(x);
    stuck += s.pending + s.failed;
    // Both changed the same thing: the later one is told and decides, and what depends on it waits.
    const asked = (w: { error: string }) => /^The sheet has a different value now|^That record is no longer in the sheet/.test(w.error);
    const left = s.items.filter((w: { error: string }) => mode !== "two" || !(asked(w) || (w.error === "" && s.items.some(asked))));
    if (left.length) say("STUCK", seed, 999, "end", JSON.stringify(left.map((w: { label: string; error: string }) => [w.label, w.error])));
  }
  const mine = facts(await me.run("getData"));
  await me.run("refreshData");
  await partner.run("refreshData");
  const again = facts(await me.run("getData"));
  const theirs = facts(await partner.run("getData"));
  if (mode !== "two") {
    const d = differ(mine, again).filter((l) => !/section: /.test(l));
    if (d.length) say("END-SHEET-DIFFERS", seed, 999, `x ${done.slice(-8).join(",")}`, d.join("\n    "));
  }
  const d2 = differ(again, theirs);
  if (d2.length && !stuck) say("PARTNER-DIFFERS", seed, 999, `x ${done.slice(-8).join(",")}`, d2.join("\n    "));
  for (const t of [...sheets.books.values()][0]!.tabs) {
    const head = (t.rows[0] ?? []).map(String);
    const k = head.findIndex((x) => /_id$/i.test(x));
    if (
      k < 0 ||
      (/entry|snapshot|goal_id|category_id/i.test(head[k]!) && !["GOALS", "CATEGORIES", "GOAL_ENTRIES"].includes(t.title)) ||
      t.title === "BALANCE_SNAPSHOTS"
    )
      continue;
    const ids = t.rows
      .slice(1)
      .map((x) => String(x[k] ?? ""))
      .filter(Boolean);
    const twice = ids.filter((x, j) => ids.indexOf(x) !== j);
    if (twice.length) say("TWICE", seed, 999, t.title, `${head[k]} ${twice.slice(0, 3)}`);
  }
  return found;
}
