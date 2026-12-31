// Saving, end to end: the app's real actions, a throw-away database and an
// in-memory sheet. Run with: LOCAL_SAVE=1 tools/local/run.sh bun test tools/local
import { beforeAll, describe, expect, mock, test } from "bun:test";
import { makeHarness } from "./harness";

const appDir = process.env.LOCAL_APP_DIR!;
// The code on main has no version; the tests of updates need a copy that has one.
mock.module(`${appDir}/client/src/build.ts`, () => ({ VERSION: "1.0.0", BUILD: "", REPOSITORY: "" }));
type H = Awaited<ReturnType<typeof makeHarness>>;
let h: H;

async function drain(x: H) {
  for (let i = 0; i < 20; i++) {
    await x.run("drainWrites");
    const { sync } = await x.run("getData");
    if (sync.pending === 0) return sync;
  }
  return (await x.run("getData")).sync;
}
const tab = (x: H, name: string) => [...x.sheets.books.values()][0]!.tabs.find((t) => t.title === name)!.rows;
const find = (x: H, name: string, text: string) => tab(x, name).filter((r) => r.some((c) => String(c).includes(text)));

beforeAll(async () => {
  h = await makeHarness(appDir);
  await h.run("createWorkbook", { name: "Made-up budget" });
});

describe("a new household", () => {
  test("setup makes one workbook with every tab, and running it again makes no second one", async () => {
    expect(h.sheets.books.size).toBe(1);
    await h.run("createWorkbook", { name: "Made-up budget" });
    await h.run("saveSetting", { key: "time_zone", value: "UTC" });
    expect(h.sheets.books.size).toBe(1);
    expect((await h.run("getBootstrap")).configured).toBe(true);
  });
  test("starts with no invented income or budget", async () => {
    const d = await h.run("getData");
    const sum = (rows: { planned?: number; monthly?: number }[]) => rows.reduce((n, r) => n + (r.planned ?? r.monthly ?? 0), 0);
    expect(sum(d.incomeLines)).toBe(0);
    expect(sum(d.planLines)).toBe(0);
    expect(d.transactions.length).toBe(0);
  });
  test("setup stays short: few Google calls, so it fits in one chat call", async () => {
    const x = await makeHarness(appDir);
    await x.run("createWorkbook", { name: "Another made-up budget" });
    expect(x.sheets.log.length).toBeLessThan(12);
  });
  test("a stranger cannot read or change anything", async () => {
    await expect(h.run("getData", {}, null)).rejects.toThrow(/private/i);
    const readOnly = { source: "peer", isOwner: false, role: "view", name: "Guest" };
    await expect(h.run("saveSetting", { key: "budget_mode", value: "simple" }, readOnly)).rejects.toThrow();
  });
});

describe("everyday saving", () => {
  let catId = "";
  let acct = "";
  let txn = "";
  test("an account, a category and a purchase all reach the sheet", async () => {
    await h.run("createManualAccount", {
      name: "Everyday card",
      kind: "bank",
      country: "US",
      currency: "USD",
      cents: 100_000,
      showInBudget: true,
      asOf: "2026-12-01",
      owner: "Alex",
    });
    await drain(h);
    acct = (await h.run("getData")).accounts.find((a: { name: string }) => a.name === "Everyday card").accountId;
    await h.run("saveCategory", { name: "Bakery", kind: "everyday", monthlyCents: 4_000 });
    await drain(h);
    catId = (await h.run("getData")).categories.find((c: { name: string }) => c.name === "Bakery").categoryId;
    await h.run("addTransaction", {
      date: "2026-12-05",
      merchant: "Corner Bakery",
      amountCents: 1_250,
      direction: "spent",
      accountId: acct,
      categoryId: catId,
    });
    const s = await drain(h);
    expect(s.pending + s.failed).toBe(0);
    expect(find(h, "CATEGORIES", "Bakery").length).toBe(1);
    expect(find(h, "Transactions", "Corner Bakery").length).toBe(1);
    txn = (await h.run("getData")).transactions.find((t: { merchant: string }) => t.merchant === "Corner Bakery").txnId;
  });

  test("a full refresh right after a change keeps the change", async () => {
    await h.run("setTxnNote", { txnId: txn, note: "for the party" });
    await h.run("refreshData");
    expect((await h.run("getData")).transactions.find((t: { txnId: string }) => t.txnId === txn).note).toBe("for the party");
    expect(find(h, "Transactions", "for the party").length).toBe(1);
  });

  test("undo puts the old note back in the sheet too", async () => {
    const r = await h.run("setTxnNote", { txnId: txn, note: "second note" });
    await drain(h);
    await h.run("undo", { actionId: r.actionId });
    await drain(h);
    expect(find(h, "Transactions", "second note").length).toBe(0);
    expect(find(h, "Transactions", "for the party").length).toBe(1);
  });

  test("nothing is lost, doubled or hidden while Sheets is unreachable", async () => {
    const before = find(h, "Transactions", "Night Market").length;
    await h.run("addTransaction", {
      date: "2026-12-06",
      merchant: "Night Market",
      amountCents: 900,
      direction: "spent",
      accountId: acct,
      categoryId: catId,
    });
    h.sheets.down = true;
    await h.run("drainWrites").catch(() => undefined);
    const waiting = (await h.run("getData")).sync;
    expect(waiting.pending + waiting.failed).toBeGreaterThan(0);
    await h.run("refreshData").catch(() => undefined);
    expect((await h.run("getData")).transactions.some((t: { merchant: string }) => t.merchant === "Night Market")).toBe(true);
    h.sheets.down = false;
    for (const w of (await h.run("getData")).sync.items) await h.run("retryWrite", { writeId: w.writeId });
    await drain(h);
    expect(find(h, "Transactions", "Night Market").length).toBe(before + 1);
  });

  test("a change made in a tap still works while Sheets is unreachable", async () => {
    h.sheets.down = true;
    let error = "";
    await h.run("setTxnNote", { txnId: txn, note: "written offline" }).catch((e: Error) => {
      error = e.message;
    });
    h.sheets.down = false;
    expect(error).toBe("");
    await drain(h);
    expect(find(h, "Transactions", "written offline").length).toBe(1);
  });

  test("text that looks like a formula stays text", async () => {
    await h.run("setTxnNote", { txnId: txn, note: "=IMPORTXML(1)" });
    await drain(h);
    expect(find(h, "Transactions", "=IMPORTXML(1)").length).toBe(1);
  });
});

describe("quick work", () => {
  let x: H;
  let acct = "";
  let txn = "";
  const cat: Record<string, string> = {};
  const data = () => x.run("getData");
  const calls = async (f: () => Promise<unknown>) => {
    const n = x.sheets.log.length;
    await f();
    return x.sheets.log.length - n;
  };
  const landed = async () => {
    const s = await drain(x);
    expect(s.items.map((i: { label: string; error: string }) => `${i.label}: ${i.error}`)).toEqual([]);
  };

  beforeAll(async () => {
    x = await makeHarness(appDir);
    await x.run("createWorkbook", { name: "Made-up budget" });
    await x.run("saveSetting", { key: "time_zone", value: "UTC" });
    await x.run("createManualAccount", {
      name: "Card",
      kind: "bank",
      country: "US",
      currency: "USD",
      cents: 5_000,
      asOf: "2026-12-01",
      showInBudget: true,
    });
    for (const name of ["Bakery", "Books"]) await x.run("saveCategory", { name, kind: "everyday", monthlyCents: 4_000 });
    const d = await data();
    acct = d.accounts[0].accountId;
    for (const c of d.categories) cat[c.name] = c.categoryId;
  });

  test("a new category has its amount in the plan, also after a refresh", async () => {
    await landed();
    await x.run("refreshData");
    const month = new Date().toISOString().slice(0, 7);
    const line = (await data()).planLines.find(
      (l: { categoryId: string; month: string }) => l.categoryId === cat.Bakery && l.month === month,
    );
    expect(line?.monthly).toBe(40);
  });

  test("one purchase can be deleted and brought back; its question goes and returns with it", async () => {
    const add = { date: "2026-12-04", merchant: "Twice", amountCents: 250, direction: "spent", accountId: acct };
    await x.run("addTransaction", add);
    await landed();
    await x.run("refreshData");
    const row = async () => {
      const d = await data();
      const t = d.transactions.find((r: { merchant: string }) => r.merchant === "Twice");
      const open = d.reviewItems.filter((r: { txnId: string; status: string }) => r.txnId === t.txnId && r.status === "open").length;
      return { id: t.txnId as string, gone: t.deletedAt !== "", open };
    };
    const before = await row();
    expect([before.gone, before.open]).toEqual([false, 1]);
    await expect(x.run("deleteTransaction", { txnId: before.id }, null)).rejects.toThrow(/private/i);
    const done = await x.run("deleteTransaction", { txnId: before.id });
    expect(await row()).toMatchObject({ gone: true, open: 0 });
    await landed();
    await x.run("refreshData");
    expect(await row()).toMatchObject({ gone: true, open: 0 });
    await expect(x.run("deleteTransaction", { txnId: before.id })).rejects.toThrow(/isn't here/);
    await x.run("undo", { actionId: done.actionId });
    await landed();
    await x.run("refreshData");
    expect(await row()).toMatchObject({ gone: false, open: 1 });
    // A split purchase says what to do first.
    const parts = [cat.Bakery, cat.Books].map((categoryId) => ({ categoryId, amountCents: 125 }));
    await x.run("splitTransaction", { txnId: before.id, parts });
    await expect(x.run("deleteTransaction", { txnId: before.id })).rejects.toThrow(/back together/);
    await x.run("unsplitTransaction", { txnId: before.id });
    await x.run("deleteTransaction", { txnId: before.id });
    await landed();
    await x.run("refreshData");
  });

  test("a purchase can be added and changed again and again before anything has saved", async () => {
    const n = await calls(async () => {
      await x.run("addTransaction", {
        date: "2026-12-05",
        merchant: "Shop",
        amountCents: 100,
        direction: "spent",
        accountId: acct,
        categoryId: cat.Bakery,
      });
      txn = (await data()).transactions.find((t: { merchant: string }) => t.merchant === "Shop").txnId;
      await x.run("setTxnNote", { txnId: txn, note: "first" });
      await x.run("setTxnNote", { txnId: txn, note: "second" });
      await x.run("categorize", { txnIds: [txn], categoryId: cat.Books });
      await x.run("categorize", { txnIds: [txn], categoryId: cat.Bakery });
      await x.run("setTxnTags", { txnIds: [txn], tags: "gift" });
    });
    expect(n).toBe(0); // no tap waited for Google
    await landed();
    const rows = find(x, "Transactions", "Shop");
    expect(rows.length).toBe(1);
    expect(rows[0]).toContain("second");
    expect(rows[0]).toContain("Bakery");
    expect(rows[0]).toContain("gift");
  });

  test("the budget amount can be changed twice in a row", async () => {
    const month = new Date().toISOString().slice(0, 7);
    await x.run("setPlan", { categoryId: cat.Bakery, month, cents: 5_000, scope: "onwards" });
    await x.run("setPlan", { categoryId: cat.Bakery, month, cents: 6_000, scope: "month" });
    await landed();
    await x.run("refreshData");
    const line = (await data()).planLines.find(
      (l: { categoryId: string; month: string }) => l.categoryId === cat.Bakery && l.month === month,
    );
    expect(line.override).toBe(60);
    expect(line.monthly).toBe(50);
  });

  test("change, change, undo: the undo wins even when nothing had saved yet", async () => {
    await x.run("setTxnNote", { txnId: txn, note: "third" });
    const r = await x.run("setTxnNote", { txnId: txn, note: "fourth" });
    await x.run("undo", { actionId: r.actionId });
    await landed();
    expect(find(x, "Transactions", "Shop")[0]).toContain("third");
    expect(find(x, "Changes", r.actionId).some((row) => String(row[6] ?? "") !== "")).toBe(true);
  });

  test("someone sorting the sheet does not send a change to the wrong purchase", async () => {
    await x.run("addTransaction", {
      date: "2026-12-07",
      merchant: "Other",
      amountCents: 200,
      direction: "spent",
      accountId: acct,
      categoryId: cat.Books,
    });
    await landed();
    await x.run("setTxnNote", { txnId: txn, note: "after the sort" });
    const rows = tab(x, "Transactions");
    rows.splice(1, rows.length - 1, ...rows.slice(1).reverse());
    await landed();
    expect(find(x, "Transactions", "after the sort")[0]).toContain("Shop");
    expect(find(x, "Transactions", "Other")[0]).not.toContain("after the sort");
  });

  test("a partner's change to the same cell is never overwritten, and mine stays on screen", async () => {
    await x.run("refreshData");
    await x.run("setTxnNote", { txnId: txn, note: "mine" });
    const row = find(x, "Transactions", "Shop")[0]!;
    row[row.indexOf("after the sort")] = "partner's";
    await x.run("drainWrites");
    let d = await data();
    expect(d.sync.failed).toBe(1);
    expect(find(x, "Transactions", "partner's").length).toBe(1);
    await x.run("refreshData");
    d = await data();
    expect(d.transactions.find((t: { txnId: string }) => t.txnId === txn).note).toBe("mine");
    await x.run("discardWrite", { writeId: d.sync.items[0].writeId });
    expect((await data()).transactions.find((t: { txnId: string }) => t.txnId === txn).note).toBe("partner's");
  });
});

describe("statements", () => {
  test("a statement is checked, saved without doubles, and one Undo takes it all back", async () => {
    await h.run("createManualAccount", {
      name: "Statement account",
      kind: "bank",
      country: "US",
      currency: "USD",
      cents: 100_000,
      showInBudget: true,
      asOf: "2026-11-30",
      owner: "Alex",
    });
    await drain(h);
    const { accounts, categories } = await h.run("getData");
    const accountId = accounts.find((a: { name: string }) => a.name === "Statement account").accountId;
    const categoryId = categories.find((c: { name: string }) => c.name === "Bakery").categoryId;
    await h.run("addTransaction", {
      date: "2026-12-03",
      merchant: "Print Shop",
      amountCents: 2_000,
      direction: "spent",
      accountId,
      categoryId,
    });
    await drain(h);
    const text =
      "Date,Description,Debit,Credit,Balance\n12/02/2026,Garden Center,30.00,,970.00\n12/03/2026,PRINT SHOP 44,20.00,,950.00\n12/04/2026,Refund,,5.00,955.00\n";
    const look = await h.run("previewImport", { accountId, fileName: "made-up.csv", text });
    expect([look.newCount, look.duplicateCount, look.balanceCheck]).toEqual([2, 1, "match"]);
    const done = await h.run("commitImport", {
      accountId,
      fileName: "made-up.csv",
      periodStart: "2026-12-02",
      periodEnd: "2026-12-04",
      openingBalanceCents: 100_000,
      closingBalanceCents: 95_500,
      closingDate: "2026-12-04",
      monthEnds: [
        { date: "2026-10-31", cents: 90_000 },
        { date: "2026-11-30", cents: 7 }, // typed by hand already: that one stays
        { date: "2026-12-05", cents: 1 }, // after the end: not a month before
      ],
      rows: look.rows.map((r: { date: string; description: string; amountCents: number; duplicate: boolean }) => ({
        date: r.date,
        description: r.description,
        amountCents: r.amountCents,
        skip: r.duplicate,
      })),
    });
    expect(done.committed).toBe(2);
    expect((await drain(h)).failed).toBe(0);
    expect(find(h, "Transactions", "Garden Center").length).toBe(1);
    // The balances of the months before are kept once each, for the net worth by year.
    const kept = find(h, "BALANCE_SNAPSHOTS", "statement").map((r) => String(r[0]));
    expect(kept).toEqual(["2026-10-31", "2026-12-04"]);
    // The row left out as a double still counts in the statement's own sum.
    expect(find(h, "STATEMENT_IMPORTS", done.importId)[0]!.includes("tie")).toBe(true);
    const again = await h.run("previewImport", { accountId, fileName: "made-up.csv", text });
    expect(again.newCount).toBe(0);
    await h.run("undoImport", { importId: done.importId, force: false });
    expect((await drain(h)).failed).toBe(0);
    const after = await h.run("previewImport", { accountId, fileName: "made-up.csv", text });
    expect([after.newCount, after.duplicateCount]).toEqual([2, 1]);
  });
  test("rows read elsewhere, such as from a photo in the chat, pass the same check", async () => {
    const accountId = (await h.run("getData")).accounts.find((a: { name: string }) => a.name === "Statement account").accountId;
    const look = await h.run("previewImport", {
      accountId,
      fileName: "photo.jpg",
      rows: [{ date: "2026-12-10", description: "Florist", amountCents: 1_000 }],
      openingBalanceCents: 95_500,
      closingBalanceCents: 94_000,
    });
    expect([look.balanceCheck, look.offByCents]).toEqual(["off", -500]);
  });
});

describe("changes made outside this screen", () => {
  const partner = { source: "peer", isOwner: false, role: "edit", name: "Sam" };
  test("U60. a partner changes the budget, never which sheet the app uses or what its makers say", async () => {
    const no = "Only the person who installed this app can do that.";
    const books = h.sheets.books.size;
    for (const [action, args] of [
      ["disconnectAndDelete", {}],
      ["createWorkbook", { name: "Another", replaceExisting: true }],
      ["saveDeploymentConfig", { workbook: "x".repeat(44) }],
      ["goBackToSheet", {}],
      ["setReleases", { list: '{"releases":[]}', messages: '{"messages":[]}' }],
    ] as const)
      await expect(h.run(action, args, partner)).rejects.toThrow(no);
    expect(h.sheets.books.size).toBe(books);
    expect((await h.run("getBootstrap", {}, partner)).mine).toBe(false);
    expect(await h.run("getBootstrap")).toMatchObject({ mine: true, configured: true });
  });
  test("U60. a signed-in person who is not the owner is refused too, on any source", async () => {
    // The platform marks the owner with isOwner; the source only says how a
    // person arrives. A non-owner who is not a peer (their own Muse acting
    // for somebody else, or a shared link) must not pass as the owner.
    const no = "Only the person who installed this app can do that.";
    for (const stranger of [
      { source: "local", isOwner: false },
      { source: "cloudflare", isOwner: false },
    ]) {
      await expect(h.run("disconnectAndDelete", {}, stranger)).rejects.toThrow(no);
      await expect(h.run("setReleases", { list: '{"releases":[]}', messages: '{"messages":[]}' }, stranger)).rejects.toThrow(no);
      expect((await h.run("getBootstrap", {}, stranger)).mine).toBe(false);
    }
  });
  test("U61. nobody can lock the household out by a setting", async () => {
    for (const key of ["schema_version", " Schema_Version"])
      await expect(h.run("saveSetting", { key, value: "99" })).rejects.toThrow("format can't be changed");
  });
  test("are seen at once by the open app and saved to the sheet like a tap", async () => {
    const accountId = (await h.run("getData")).accounts.find((a: { name: string }) => a.name === "Everyday card").accountId;
    const before = (await h.run("getData")).sync.mark;
    expect((await h.run("changeMark")).mark).toBe(before);
    const calls = h.sheets.log.length;
    await h.run(
      "addTransaction",
      { date: "2026-12-12", merchant: "Second Bakery", amountCents: 700, direction: "spent", accountId, categoryId: "" },
      partner,
    );
    expect((await h.run("changeMark")).mark).not.toBe(before);
    expect((await h.run("getData")).transactions.some((t: { merchant: string }) => t.merchant === "Second Bakery")).toBe(true);
    expect(h.sheets.log.length).toBe(calls);
    expect((await drain(h)).failed).toBe(0);
    expect(find(h, "Transactions", "Second Bakery").length).toBe(1);
  });
  // The platform presents the owner when the owner's Muse chat acts. A direct
  // or scheduled call has no identity and can neither read nor change anything.
  test("a call that nobody vouches for is refused", async () => {
    const accountId = (await h.run("getData")).accounts[0].accountId;
    await expect(
      h.run(
        "addTransaction",
        { date: "2026-12-12", merchant: "Nobody", amountCents: 700, direction: "spent", accountId, categoryId: "" },
        null,
      ),
    ).rejects.toThrow(/private/i);
    await expect(h.run("previewImport", { accountId, fileName: "a.csv", text: "x" }, null)).rejects.toThrow(/private/i);
  });
});

describe("rules on purchases the bank sync brings", () => {
  // What the Python engine does: append rows by header name, then move its own
  // line in the Sync tab.
  const day = new Date(Date.now() - 2 * 86_400_000).toISOString().slice(0, 10);
  let version = 0;
  const put = (name: string, rows: Record<string, string | number>[]) => {
    const t = tab(h, name);
    const heads = t[0]!.map(String);
    for (const r of rows) t.push(heads.map((k) => r[k] ?? ""));
  };
  const bankBrings = async (rows: Record<string, string | number>[]) => {
    put(
      "Transactions",
      rows.map((r) => ({
        date: day,
        source: "plaid",
        category: "Uncategorized",
        category_source: "none",
        needs_review: "uncategorized",
        reviewed: "No",
        is_split_child: "No",
        exclude_from_reports: "Yes",
        ...r,
      })),
    );
    put(
      "REVIEW_QUEUE",
      rows.map((r) => ({
        item_id: `RQ-${r.txn_id}`,
        created_at: day,
        txn_id: r.txn_id!,
        date: day,
        merchant: r.merchant_clean!,
        amount: r.amount!,
        issue: "uncategorized",
        status: "open",
      })),
    );
    version++;
    const sync = tab(h, "Sync");
    const line = sync.find((r) => r[0] === "made-up-bank");
    if (line) line[2] = version;
    else for (const name of ["Transactions", "REVIEW_QUEUE"]) sync.push(["made-up-bank", name, version, "", ""]);
    for (const r of sync) if (r[0] === "made-up-bank") r[2] = version;
    await h.run("checkChanges");
    expect((await drain(h)).failed).toBe(0);
  };
  const txn = async (id: string) => (await h.run("getData")).transactions.find((t: { txnId: string }) => t.txnId === id);
  let bakery = "";
  let accountId = "";

  test("a rule made in the builder files a new purchase, closes its question, and one Undo takes it back", async () => {
    const d = await h.run("getData");
    bakery = d.categories.find((c: { name: string }) => c.name === "Bakery").categoryId;
    accountId = d.accounts.find((a: { name: string }) => a.name === "Everyday card").accountId;
    await h.run("saveRuleV2", {
      name: "Small bread",
      conditionsJson: JSON.stringify({
        combine: "all",
        startsOn: "",
        endsOn: "",
        conditions: [
          { kind: "merchant", op: "contains", values: ["bread"] },
          { kind: "amount", op: "lt", cents: 2000, cents2: 0, pct: 0 },
        ],
      }),
      actionsJson: JSON.stringify([
        { kind: "category", categoryId: bakery },
        { kind: "labels", labels: ["treat"] },
      ]),
    });
    await drain(h);
    await bankBrings([
      { txn_id: "pl_bread1", account_id: accountId, merchant_clean: "Bread House", description_raw: "BREAD HOUSE 12", amount: 6.5 },
      { txn_id: "pl_bread2", account_id: accountId, merchant_clean: "Bread Machine Store", description_raw: "BREAD MACHINE", amount: 150 },
    ]);
    const small = await txn("pl_bread1");
    expect([small.category, small.categorySource, small.tags, small.needsReview]).toEqual(["Bakery", "rule", "treat", false]);
    expect((await txn("pl_bread2")).category).toBe("Uncategorized");
    expect(find(h, "Transactions", "pl_bread1")[0]!.includes("Bakery")).toBe(true);
    const open = (await h.run("getData")).reviewItems
      .filter((r: { status: string }) => r.status === "open")
      .map((r: { txnId: string }) => r.txnId);
    expect([open.includes("pl_bread1"), open.includes("pl_bread2")]).toEqual([false, true]);
    const log =
      (await h.run("getData")).actionLog?.find((a: { summary: string }) => /Rules filed 1 new purchase/.test(a.summary)) ??
      h.sqlite.query("select action_id as actionId from action_log where summary like 'Rules filed 1 new%'").get();
    await h.run("undo", { actionId: log.actionId });
    expect((await drain(h)).failed).toBe(0);
    expect((await txn("pl_bread1")).category).toBe("Uncategorized");
  });
  test("a change made by hand is never filed again by the next sync", async () => {
    await bankBrings([{ txn_id: "pl_other", account_id: accountId, merchant_clean: "Hardware", description_raw: "HARDWARE", amount: 12 }]);
    expect((await txn("pl_bread1")).category).toBe("Uncategorized");
  });
  test("a split is made once, also when another copy of the app files the same purchase", async () => {
    await h.run("saveRuleV2", {
      name: "Market split",
      conditionsJson: JSON.stringify({
        combine: "all",
        startsOn: "",
        endsOn: "",
        conditions: [{ kind: "merchant", op: "is", values: ["Big Market"] }],
      }),
      actionsJson: JSON.stringify([
        {
          kind: "split_pct",
          parts: [
            { categoryId: bakery, pct: 40 },
            {
              categoryId: (await h.run("getData")).categories.find(
                (c: { name: string; categoryId: string }) => c.categoryId && c.name !== "Bakery" && c.name !== "Uncategorized",
              ).categoryId,
              pct: 60,
            },
          ],
        },
      ]),
    });
    await drain(h);
    // The other copy got there first with the first part.
    const heads = tab(h, "Transactions")[0]!.map(String);
    tab(h, "Transactions").push(
      heads.map(
        (k) =>
          (
            ({
              txn_id: "TX_pl_market_1",
              date: day,
              amount: 4,
              category: "Bakery",
              is_split_child: "Yes",
              split_parent_id: "pl_market",
              source: "split",
            }) as Record<string, string | number>
          )[k] ?? "",
      ),
    );
    await bankBrings([
      { txn_id: "pl_market", account_id: accountId, merchant_clean: "Big Market", description_raw: "BIG MARKET", amount: 10 },
    ]);
    expect(find(h, "Transactions", "TX_pl_market_1").length).toBe(1);
  });
  test("two sides of a transfer stay a transfer when only an old-format rule matches", async () => {
    await h.run("saveRule", {
      id: "",
      name: "Old",
      matchType: "statement_contains",
      matchValue: "online move",
      actionCategory: "Bakery",
      active: true,
    });
    await drain(h);
    await bankBrings([
      {
        txn_id: "pl_move",
        account_id: accountId,
        merchant_clean: "Move",
        description_raw: "ONLINE MOVE",
        amount: 50,
        category: "Transfer",
        category_source: "transfer_pair",
        transfer_pair_id: "TP-1",
        needs_review: "",
      },
    ]);
    expect((await txn("pl_move")).category).toBe("Transfer");
  });
});

describe("what a caller without an identity gets", () => {
  test("a count of things to look at, never the words", async () => {
    const accountId = (await h.run("getData")).accounts.find((a: { name: string }) => a.name === "Everyday card").accountId;
    const day = new Date().toISOString().slice(0, 10);
    await h.run("addTransaction", {
      date: day,
      merchant: "Secret Jeweller",
      amountCents: 500_000,
      direction: "spent",
      accountId,
      categoryId: "",
    });
    expect((await h.run("getDailyMessage")).text).toContain("Secret Jeweller");
    const seen = await h.run("getDailyMessage", {}, null);
    expect(seen.count).toBeGreaterThan(0);
    expect(seen.text).not.toMatch(/Jeweller|\$/);
    // The waiting list names shops too.
    expect((await h.run("getBootstrap")).sync.items.length).toBeGreaterThan(0);
    expect((await h.run("getBootstrap", {}, null)).sync.items).toEqual([]);
    await drain(h);
  });
  test("no way to point a fresh copy at another sheet, or to make one", async () => {
    const x = await makeHarness(appDir);
    await expect(x.run("saveDeploymentConfig", { workbook: "some-other-made-up-sheet" }, null)).rejects.toThrow(/private/i);
    await expect(x.run("createWorkbook", { name: "Mine" }, null)).rejects.toThrow(/private/i);
    expect((await x.run("getBootstrap", {}, null)).configured).toBe(false);
  });
});

describe("which copy is a demo", () => {
  test("follows from the name of the space, and only from that", async () => {
    const { isDemoSpace } = await import(`${appDir}/server/src/demo.ts`);
    expect(["nivi-demo", "budget-demo"].map(isDemoSpace)).toEqual([true, true]);
    expect(["budget-v2", "nivi", "budget", "budget-chat-test", "demo-budget"].map(isDemoSpace)).toEqual([
      false,
      false,
      false,
      false,
      false,
    ]);
  });
});

describe("the bank feed inside the app", () => {
  const back = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);
  const money = (id: string, mask: string, type: string, subtype: string, currentCents: number) => ({
    id,
    name: `Bank ${mask}`,
    mask,
    type,
    subtype,
    currentCents,
    limitCents: null,
    currency: "USD",
  });
  const buy = (id: string, p: Record<string, unknown> = {}) => ({
    id,
    pendingId: "",
    accountId: "b1",
    date: back(3),
    name: "SHOP",
    merchant: "",
    amountCents: 1_000,
    pending: false,
    primary: "",
    detailed: "",
    ...p,
  });
  let x: H;
  const rowOf = async (id: string) => (await x.run("getData")).transactions.find((t: { txnId: string }) => t.txnId === id);
  const sheetRow = (id: string) => find(x, "Transactions", id);
  const later = () => x.sqlite.run("delete from app_state where key = 'bank_sync'");
  beforeAll(async () => {
    x = await makeHarness(appDir);
    await x.run("createWorkbook", { name: "Made-up budget with a bank" });
    await x.run("saveSetting", { key: "time_zone", value: "UTC" });
  });

  test("no bank connected: says so and changes nothing", async () => {
    expect(await x.run("syncBank", { asked: true })).toMatchObject({ connected: false, note: "no bank is connected in Muse" });
    expect((await x.run("getData")).transactions.length).toBe(0);
    x.sqlite.run("delete from app_state where key = 'bank_wanted'");
  });
  test("a new account waits for an answer; its purchases come in with the answer", async () => {
    x.sheets.bank.accounts = [
      money("b1", "1111", "depository", "checking", 250_000),
      money("b2", "2222", "credit", "credit card", 40_000),
      money("b3", "3333", "depository", "savings", 1_000),
    ];
    x.sheets.bank.transactions = [
      buy("t1", { merchant: "Fresh Supermarket", detailed: "FOOD_AND_DRINK_GROCERIES", primary: "FOOD_AND_DRINK" }),
      buy("t2", { merchant: "Zyx", pending: true, amountCents: 2_000 }),
    ];
    later();
    // The banks belong to the person's Muse. A budget that nobody wants a bank in doesn't ask.
    expect(await x.run("syncBank")).toMatchObject({ connected: false, note: "this budget has no bank account" });
    expect(await x.run("getNewBankAccounts")).toEqual({ accounts: [], trouble: null, checkedAt: 0 });
    expect(await x.run("syncBank", { asked: true })).toMatchObject({ connected: true, added: 0, newAccounts: 3 });
    const { accounts, checkedAt } = await x.run("getNewBankAccounts");
    expect(Date.now() - checkedAt).toBeLessThan(60_000);
    expect(accounts.map((a: { kind: string }) => a.kind)).toEqual(["bank", "card", "bank"]);
    await expect(x.run("getNewBankAccounts", {}, null)).rejects.toThrow(/private/i);
    expect((await x.run("answerBankAccount", { bankId: "b1", choice: "add", name: "Everyday" })).added).toBe(2);
    await x.run("answerBankAccount", { bankId: "b3", choice: "ignore" });
    expect((await x.run("getNewBankAccounts")).accounts.map((a: { id: string }) => a.id)).toEqual(["b2"]);
    expect((await drain(x)).failed).toBe(0);
    const t1 = await rowOf("pl_t1");
    expect([t1.category, t1.accountName, t1.amount]).toEqual(["Groceries", "Everyday", 10]);
    expect(
      (await x.run("getData")).reviewItems.filter((r: { status: string }) => r.status === "open").map((r: { txnId: string }) => r.txnId),
    ).toEqual(["pl_t2"]);
    const acct = (await x.run("getData")).accounts.find((a: { name: string }) => a.name === "Everyday");
    expect([acct.currentBalance, acct.balanceAsOf >= back(1)]).toEqual([2500, true]);
    expect(sheetRow("pl_t1").length).toBe(1);
  });
  test("asking again changes nothing, and the result survives reading the sheet again", async () => {
    later();
    expect(await x.run("syncBank")).toMatchObject({ added: 0, updated: 0 });
    await drain(x);
    await x.run("refreshData");
    expect((await x.run("getData")).transactions.length).toBe(2);
    expect((await rowOf("pl_t1")).category).toBe("Groceries");
  });
  test("a category set while it was pending stays when the final version comes", async () => {
    const d = await x.run("getData");
    const fun = d.categories.find((c: { name: string }) => c.name === "Entertainment").categoryId;
    await x.run("categorize", { txnIds: ["pl_t2"], categoryId: fun });
    x.sheets.bank.transactions = [
      x.sheets.bank.transactions[0],
      buy("t2final", { pendingId: "t2", merchant: "Zyx", amountCents: 2_400, date: back(1) }),
    ];
    later();
    expect(await x.run("syncBank")).toMatchObject({ added: 0, updated: 1 });
    expect((await drain(x)).failed).toBe(0);
    await x.run("refreshData");
    const t = await rowOf("pl_t2");
    expect([t.category, t.amount, t.pending, t.date]).toEqual(["Entertainment", 24, false, back(1)]);
    expect((await x.run("getData")).transactions.filter((r: { deletedAt: string }) => !r.deletedAt).length).toBe(2);
  });
  test("linking an account kept by hand does not double what was typed in", async () => {
    await x.run("createManualAccount", {
      name: "Old card",
      kind: "debt",
      acctType: "credit card",
      country: "US",
      currency: "USD",
      cents: 40_000,
      showInBudget: true,
      asOf: back(5),
      owner: "Alex",
      isDebt: true,
    });
    const card = (await x.run("getData")).accounts.find((a: { name: string }) => a.name === "Old card").accountId;
    await x.run("addTransaction", {
      date: back(4),
      merchant: "Garden Center",
      amountCents: 3_000,
      direction: "spent",
      accountId: card,
      categoryId: "",
    });
    x.sheets.bank.transactions.push(
      buy("g1", { accountId: "b2", merchant: "Garden Center", name: "GARDEN CENTER 9", amountCents: 3_000 }),
      buy("p1", { name: "ONLINE PAYMENT CARD", amountCents: 9_000 }),
      buy("p2", { accountId: "b2", name: "PAYMENT THANK YOU", amountCents: -9_000, date: back(2) }),
    );
    const other = { country: "US", showInBudget: false, asOf: back(5), owner: "", cents: 1_000 };
    const wallet = await x.run("createManualAccount", { ...other, name: "Wallet", kind: "bank", acctType: "cash", currency: "USD" });
    const rupees = await x.run("createManualAccount", { ...other, name: "Rupees", kind: "bank", acctType: "bank", currency: "INR" });
    const linked = (await x.run("getData")).accounts.find((a: { name: string }) => a.name === "Everyday").accountId;
    const join = (accountId: string) => x.run("answerBankAccount", { bankId: "b2", choice: "link", accountId });
    await expect(join(wallet.accountId)).rejects.toThrow(/Cash can't be joined/);
    await expect(join(rupees.accountId)).rejects.toThrow(/INR.*USD/);
    await expect(join(linked)).rejects.toThrow(/updates from a bank already/);
    const r = await join(card);
    expect(r.added).toBe(2);
    expect((await drain(x)).failed).toBe(0);
    await x.run("refreshData");
    // Read from the sheet again, the account knows when it was added and joined.
    const now = (await x.run("getData")).accounts.find((a: { accountId: string }) => a.accountId === card);
    expect([now.ingestionMode, now.addedOn, now.joinedOn]).toEqual(["plaid", back(0), back(0)]);
    const live = (await x.run("getData")).transactions.filter((t: { deletedAt: string; merchant: string }) => !t.deletedAt);
    expect(live.filter((t: { merchant: string }) => t.merchant === "Garden Center").length).toBe(1);
    const pay = live.filter((t: { transferPairId: string }) => t.transferPairId !== "");
    expect(pay.map((t: { category: string; excludeFromReports: boolean }) => [t.category, t.excludeFromReports])).toEqual([
      ["Credit card payment", true],
      ["Credit card payment", true],
    ]);
  });
  test("the household's rule files a new purchase from the bank, without anybody signed in", async () => {
    const care = (await x.run("getData")).categories.find((c: { name: string }) => c.name === "Personal care").categoryId;
    await x.run("saveRuleV2", {
      name: "Soap",
      conditionsJson: JSON.stringify({
        combine: "all",
        startsOn: "",
        endsOn: "",
        conditions: [{ kind: "merchant", op: "contains", values: ["soap"] }],
      }),
      actionsJson: JSON.stringify([{ kind: "category", categoryId: care }]),
    });
    x.sheets.bank.transactions.push(buy("s1", { merchant: "Soap Works", date: back(0) }));
    later();
    expect(await x.run("syncBank", {}, null)).toMatchObject({ added: 1, filed: 1 });
    expect(sheetRow("pl_s1").some((r) => r.includes("Personal care"))).toBe(true);
    expect(
      (await x.run("getData")).reviewItems.filter((r: { txnId: string; status: string }) => r.txnId === "pl_s1" && r.status === "open")
        .length,
    ).toBe(0);
  });
  test("two at once: the second one steps aside; a shop name that looks like a formula stays text", async () => {
    x.sheets.bank.transactions.push(buy("f1", { merchant: '=IMPORTXML("http://bad.example")', date: back(0) }));
    later();
    const [a, b] = await Promise.all([x.run("syncBank"), x.run("syncBank")]);
    expect(a.added + b.added).toBe(1);
    expect((await drain(x)).failed).toBe(0);
    expect(sheetRow("pl_f1").length).toBe(1);
    expect(x.sqlite.query("select count(*) as n from app_state where key = 'bank_sync'").get()).toEqual({ n: 1 });
  });
  test("one bank of several doesn't answer: the others come in, and the silent accounts are named", async () => {
    const { accounts, transactions } = x.sheets.bank;
    x.sheets.bank = {
      accounts: accounts.filter((a) => a.id === "b2"),
      transactions: [buy("part1", { accountId: "b2", merchant: "Partly Books", date: back(0) })],
      trouble: "a bank wants you to sign in again",
    };
    const before = (await x.run("getData")).transactions.filter((t: { deletedAt: string }) => !t.deletedAt).length;
    later();
    const r = await x.run("syncBank");
    expect(r).toMatchObject({ connected: true, added: 1, trouble: "a bank wants you to sign in again" });
    expect((await x.run("getData")).transactions.filter((t: { deletedAt: string }) => !t.deletedAt).length).toBe(before + 1);
    const { trouble } = await x.run("getNewBankAccounts");
    expect(trouble.why).toContain("sign in again");
    expect(trouble.accounts).toEqual(["Everyday"]);
    expect((await x.run("getDailyMessage")).text).toContain("A bank wants you to sign in again.");
    later();
    await x.run("syncBank");
    expect((await x.run("getNewBankAccounts")).trouble.since).toBe(trouble.since);
    // Everything back: the note goes away.
    x.sheets.bank = { accounts, transactions };
    later();
    await x.run("syncBank");
    expect((await x.run("getNewBankAccounts")).trouble).toBeNull();
  });
  test("the bank doesn't answer: an error that says what to do, and nothing changed", async () => {
    const before = (await x.run("getData")).transactions.length;
    const { checkedAt } = await x.run("getNewBankAccounts");
    x.sheets.down = true;
    later();
    await expect(x.run("syncBank")).rejects.toThrow();
    expect((await x.run("getNewBankAccounts")).checkedAt).toBe(checkedAt);
    x.sheets.down = false;
    expect((await x.run("getData")).transactions.length).toBe(before);
    later();
    expect((await x.run("syncBank")).connected).toBe(true);
  });
});

describe("an account and a category in another currency", () => {
  let x: Harness;
  let us = "";
  let india = "";
  let food = "";
  let home = "";
  const month = new Date().toISOString().slice(0, 7);
  const day = new Date().toISOString().slice(0, 10);
  const data = () => x.run("getData");
  beforeAll(async () => {
    x = await makeHarness(appDir);
    await x.run("createWorkbook", { name: "Made-up budget" });
    await x.run("saveSetting", { key: "time_zone", value: "UTC" });
    await x.run("createManualAccount", {
      name: "Card",
      kind: "bank",
      country: "US",
      currency: "USD",
      cents: 5_000,
      asOf: "2026-12-01",
      showInBudget: true,
    });
    await x.run("createManualAccount", {
      name: "Bank in India",
      kind: "bank",
      country: "India",
      currency: "INR",
      cents: 9_000_000,
      asOf: "2026-12-01",
      showInBudget: true,
    });
    for (const [name, monthlyCents] of [
      ["Food", 10_000],
      ["House", 5_000],
    ] as const)
      await x.run("saveCategory", { name, kind: "everyday", monthlyCents });
    const d = await data();
    us = d.accounts.find((a: { currency: string }) => a.currency === "USD").accountId;
    india = d.accounts.find((a: { currency: string }) => a.currency === "INR").accountId;
    food = d.categories.find((c: { name: string }) => c.name === "Food").categoryId;
    home = d.categories.find((c: { name: string }) => c.name === "House").categoryId;
  });
  const rate = async (ccy: string) =>
    (await data()).rates.find((r: { month: string; currency: string }) => r.currency === ccy && r.month === month)?.rate;

  test("today's rate comes once a day; a new currency doesn't wait until tomorrow; one without a rate stops nothing", async () => {
    expect((await x.run("refreshFxRates")).fetched).toBe(1);
    expect(await rate("INR")).toBe(90);
    expect((await x.run("refreshFxRates")).skipped).toBe(true);
    for (const currency of ["AED", "EUR"])
      await x.run("createManualAccount", {
        name: currency,
        kind: "bank",
        country: "US",
        currency,
        cents: 100,
        asOf: "2026-12-01",
        showInBudget: true,
      });
    expect((await x.run("refreshFxRates")).fetched).toBe(1);
    expect(await rate("EUR")).toBe(1.1);
    expect(await rate("AED")).toBeUndefined();
  });
  test("rupees are converted before they are added to dollars, also when money is moved", async () => {
    // ₹1,800 is $20, so $80 of the $100 is left. Unconverted it would be far over.
    await x.run("addTransaction", {
      date: day,
      merchant: "Delhi Market",
      amountCents: 180_000,
      direction: "spent",
      accountId: india,
      categoryId: food,
    });
    expect((await x.run("getDailyMessage")).text).not.toContain("Food");
    await expect(x.run("moveBudget", { month, moves: [{ from: food, to: home, cents: 8_100 }] })).rejects.toThrow("$80.00");
    await x.run("moveBudget", { month, moves: [{ from: food, to: home, cents: 1_000 }] });
  });
  test("the daily message names each amount in its own currency, and measures it in the main one", async () => {
    expect((await x.run("getDailyMessage")).text).not.toContain("Delhi Market");
    await x.run("addTransaction", {
      date: day,
      merchant: "Gold Shop",
      amountCents: 18_000_000,
      direction: "spent",
      accountId: india,
      categoryId: "",
    });
    expect((await x.run("getDailyMessage")).text).toContain("Gold Shop for ₹1,80,000.00");
  });
  test("with rupees as the main currency the sums are in rupees", async () => {
    await x.run("saveSetting", { key: "currency", value: "INR" });
    await x.run("addTransaction", {
      date: day,
      merchant: "Corner Shop",
      amountCents: 10_000,
      direction: "spent",
      accountId: us,
      categoryId: food,
    });
    // $100 is ₹9,000, with ₹1,800 already spent. The plan keeps the dollars it
    // was typed in, ₹9,000, less the 10 that were moved away.
    expect((await x.run("getDailyMessage")).text).toContain("Food is over its budget by ₹1,810.00");
  });
});

test("a note from the chat shows on Home until it is dismissed; nobody without a sign-in can post or read one", async () => {
  const x = await makeHarness(appDir);
  await x.run("createWorkbook", { name: "Made-up budget" });
  const { id } = await x.run("postNote", { text: "The car insurance renews on Friday.", page: "bills" });
  expect((await x.run("getNotes")).notes).toMatchObject([{ id, text: "The car insurance renews on Friday.", page: "bills" }]);
  await expect(x.run("postNote", { text: "x".repeat(201) })).rejects.toThrow();
  for (const [action, args] of [
    ["getNotes", {}],
    ["postNote", { text: "Hello there" }],
    ["dismissNote", { id }],
  ] as const)
    await expect(x.run(action, args, null)).rejects.toThrow("private");
  await x.run("dismissNote", { id });
  expect((await x.run("getNotes")).notes).toEqual([]);
});

test("an account from a statement: its last four digits are kept, its purchases and balance come in once", async () => {
  const x = await makeHarness(appDir);
  await x.run("createWorkbook", { name: "Made-up budget" });
  const about = { kind: "debt", acctType: "credit card", currency: "USD", isDebt: true, showInBudget: true, institution: "Made-up Bank" };
  const { accountId } = await x.run("createManualAccount", {
    ...about,
    name: "Card 4321",
    last4: "4321",
    cents: 16755,
    asOf: "2026-12-20",
  });
  const row = { date: "2026-12-12", description: "Garden Center", amountCents: 16755 };
  await x.run("commitImport", {
    accountId,
    fileName: "card.pdf",
    openingBalanceCents: 0,
    closingBalanceCents: 16755,
    closingDate: "2026-12-20",
    rows: [row],
  });
  const d = await x.run("getData");
  const a = d.accounts.find((v: { accountId: string }) => v.accountId === accountId);
  expect(a).toMatchObject({ last4: "4321", institution: "Made-up Bank" });
  expect(Math.abs(a.currentBalance)).toBe(167.55);
  expect(d.transactions.length).toBe(1);
  await drain(x);
  expect(find(x, "Accounts", "Card 4321").length).toBe(1);
  expect(String(find(x, "Accounts", "Card 4321")[0])).toContain("4321");
  await expect(x.run("createManualAccount", { ...about, name: "Other", last4: "004321", cents: 1, asOf: "2026-12-20" })).rejects.toThrow();
});

test("a list of releases offers the newest version; Later, the channel and a stranger behave", async () => {
  const x = await makeHarness(appDir);
  await x.run("createWorkbook", { name: "Made-up budget" });
  const line = (version: string) => ({
    version,
    date: "2027-01-01",
    sheetFormat: 3,
    reads: [3],
    important: false,
    new: ["More"],
    fixed: [],
  });
  const list = JSON.stringify({ releases: [line("99.1.0-alpha.1"), line("99.0.0"), line("0.1.0")] });
  expect((await x.run("getRelease")).update).toBe("");
  // The repository can't be read from here: what Muse gave stays.
  expect((await x.run("setReleases", { list })).update).toBe("99.0.0");
  expect((await x.run("checkReleases", { now: true })).checked).toBe(false);
  expect((await x.run("getRelease")).update).toBe("99.0.0");
  await x.run("chooseRelease", { later: true });
  expect(await x.run("getRelease")).toMatchObject({ update: "99.0.0", later: true });
  await x.run("chooseRelease", { channel: "early" });
  expect(await x.run("getRelease")).toMatchObject({ update: "99.1.0-alpha.1", later: false, before: "" });
  await expect(x.run("setReleases", { list: "not a list" })).rejects.toThrow(/releases.json/);
  for (const [name, args] of [
    ["getRelease", {}],
    ["setReleases", { list }],
    ["chooseRelease", { later: true }],
  ] as const)
    await expect(x.run(name, args, null)).rejects.toThrow(/private/i);
});

test("a new budget has an emergency fund; its target follows the currency until somebody touches it", async () => {
  const x = await makeHarness(appDir);
  await x.run("createWorkbook", { name: "Made-up budget" });
  const goals = async () =>
    (await x.run("getData")).goals.map((g: { goalId: string; targetAmount: number; currency: string }) => [
      g.goalId,
      g.targetAmount,
      g.currency,
    ]);
  expect(await goals()).toEqual([["emergency_fund", 10_000, "USD"]]);
  await x.run("saveSetting", { key: "currency", value: "INR" });
  await drain(x);
  await x.run("refreshData");
  expect(await goals()).toEqual([["emergency_fund", 700_000, "INR"]]);
  // A currency without a starting amount gets none rather than a wrong one.
  await x.run("saveSetting", { key: "currency", value: "JPY" });
  expect(await goals()).toEqual([["emergency_fund", 0, "JPY"]]);
  await x.run("saveSetting", { key: "currency", value: "INR" });
  await x.run("saveGoal", {
    id: "emergency_fund",
    name: "Emergency fund",
    targetCents: 900_000,
    monthlyCents: 20_000,
    currency: "INR",
    accounts: [],
  });
  await x.run("saveSetting", { key: "currency", value: "USD" });
  await drain(x);
  await x.run("refreshData");
  expect(await goals()).toEqual([["emergency_fund", 9000, "INR"]]);
  expect(find(x, "Goals", "emergency_fund").length).toBe(1);
  // Whoever doesn't want it takes it away, and it stays away.
  await x.run("setGoalStatus", { goalId: "emergency_fund", status: "archived" });
  await drain(x);
  await x.run("createWorkbook", { name: "Made-up budget" });
  expect((await x.run("getData")).goals.filter((g: { status: string }) => g.status === "active")).toEqual([]);
});

test("the daily message names the three biggest and counts the rest; cents are not over", async () => {
  const x = await makeHarness(appDir);
  await x.run("createWorkbook", { name: "Made-up budget" });
  await x.run("saveSetting", { key: "time_zone", value: "UTC" });
  const today = (await x.run("getData")).today;
  await x.run("createManualAccount", {
    name: "Card",
    kind: "bank",
    country: "US",
    currency: "USD",
    cents: 5_000,
    asOf: today,
    showInBudget: true,
  });
  const names = ["Shoes", "Novels", "Games", "Plants", "Tools"];
  for (const name of names) await x.run("saveCategory", { name, kind: "everyday", monthlyCents: 1_000 });
  const d = await x.run("getData");
  for (const [i, name] of names.entries())
    await x.run("addTransaction", {
      date: today,
      merchant: `Shop ${i}`,
      amountCents: 1_000 + (i === 4 ? 29 : (i + 1) * 100),
      direction: "spent",
      accountId: d.accounts[0].accountId,
      categoryId: d.categories.find((c: { name: string }) => c.name === name).categoryId,
    });
  const { text } = await x.run("getDailyMessage");
  expect(text).toContain("Plants is over its budget by $4.00. Games is over its budget by $3.00. Novels is over");
  expect(text).toContain("1 more category is over.");
  expect(text).not.toContain("Tools");
});

test("the starting categories have car loans as EMI and one for online courses, and nothing of one family", async () => {
  const x = await makeHarness(appDir);
  await x.run("createWorkbook", { name: "Made-up budget" });
  const on = (await x.run("getData")).categories.filter((c: { active: boolean }) => c.active).map((c: { name: string }) => c.name);
  expect(on).toContain("Auto payment / EMI");
  expect(on).toContain("Online courses and study fees");
  expect(on).not.toContain("Books");
  expect(on.filter((n: string) => /fund\b/i.test(n))).toEqual([]);
});

test("purchases added a moment ago can be filed together while the queue is finishing", async () => {
  const x = await makeHarness(appDir);
  await x.run("createWorkbook", { name: "Made-up budget in a hurry" });
  await x.run("createManualAccount", {
    name: "Cash",
    kind: "cash",
    country: "US",
    currency: "USD",
    cents: 30_000,
    asOf: "2026-12-01",
    showInBudget: true,
  });
  await x.run("saveCategory", { name: "Bakery", kind: "everyday", monthlyCents: 4_000 });
  await drain(x);
  const d = await x.run("getData");
  const categoryId = d.categories.find((c: { name: string }) => c.name === "Bakery").categoryId;
  const seen = new Set<string>();
  // Each round starts filing a little later, so that some land right between.
  for (let round = 0; round < 40; round++) {
    for (const merchant of ["Maple Diner", "Cedar Shop"])
      await x.run("addTransaction", {
        date: "2026-12-10",
        merchant,
        amountCents: 100 + round,
        direction: "spent",
        accountId: d.accounts[0].accountId,
      });
    const txnIds = ((await x.run("getData")).transactions as { txnId: string }[]).map((t) => t.txnId).filter((id) => !seen.has(id));
    expect(txnIds.length).toBe(2);
    for (const id of txnIds) seen.add(id);
    const saving = x.run("drainWrites");
    for (let i = 0; i < round * 4; i++) await Promise.resolve();
    // The filing starts a save of its own while the first is still sending.
    await Promise.all([saving, x.run("categorize", { txnIds, categoryId }).then(() => x.run("drainWrites"))]);
    expect((await x.run("getData")).sync).toMatchObject({ pending: 0, failed: 0 });
  }
  const s = await drain(x);
  expect(s.pending + s.failed).toBe(0);
}, 30_000);

test("how each person left the app is kept beside the budget, not in it", async () => {
  const x = await makeHarness(appDir);
  await x.run("createWorkbook", { name: "Made-up budget with a view" });
  await x.run("saveView", { view: { "budget-look": "dark", "budget-viewby-budget": "type" } });
  await x.run("saveView", { view: { "budget-viewby-budget": "" } });
  expect((await x.run("getBootstrap")).view).toEqual({ "budget-look": "dark" });
  const partner = { source: "peer", isOwner: false, role: "view", name: "Guest" };
  expect((await x.run("getBootstrap", {}, partner)).view).toEqual({});
  await x.run("saveView", { view: { "budget-look": "light" } }, partner);
  expect((await x.run("getBootstrap")).view).toEqual({ "budget-look": "dark" });
  expect((await x.run("getBootstrap", {}, null)).view).toEqual({});
  await expect(x.run("saveView", { view: {} }, null)).rejects.toThrow(/private/i);
  expect(find(x, "SETTINGS", "dark").length).toBe(0);
});

test("a second save leaves the later changes to the one that is still sending", async () => {
  const x = await makeHarness(appDir);
  await x.run("createWorkbook", { name: "Made-up budget on a slow line" });
  const cash = { name: "Cash", kind: "cash", country: "US", currency: "USD", cents: 30_000, asOf: "2026-12-01", showInBudget: true };
  await x.run("createManualAccount", cash);
  await x.run("saveCategory", { name: "Bakery", kind: "everyday", monthlyCents: 4_000 });
  await drain(x);
  const d = await x.run("getData");
  const buy = { date: "2026-12-10", merchant: "Maple Diner", amountCents: 900, direction: "spent", accountId: d.accounts[0].accountId };
  await x.run("addTransaction", buy);
  // The sheet takes its time with the new purchase.
  const call = x.sheets.call.bind(x.sheets);
  let go = (): void => {};
  const held = new Promise<void>((r) => {
    go = r;
  });
  x.sheets.call = async (name: string, a: unknown) => {
    if (name === "appendSheetValues") await held;
    return call(name, a);
  };
  const first = x.run("drainWrites");
  await new Promise((r) => setTimeout(r, 20));
  const txnIds = (await x.run("getData")).transactions.map((t: { txnId: string }) => t.txnId);
  await x.run("categorize", { txnIds, categoryId: d.categories.find((c: { name: string }) => c.name === "Bakery").categoryId });
  expect(await x.run("drainWrites")).toEqual({ drained: 0, failed: 0 });
  go();
  expect(await first).toEqual({ drained: 2, failed: 0 });
  expect((await x.run("getData")).sync).toMatchObject({ pending: 0, failed: 0 });
  expect(find(x, "Transactions", "Bakery").length).toBe(1);
});

test("a partner joins with the link alone: nothing is asked and nothing of the household changes", async () => {
  const one = await makeHarness(appDir);
  await one.run("createWorkbook", { name: "Made-up budget for two" });
  const settings = { country: "india", currency: "INR", second_currency: "USD", date_style: "day-first", pay_schedule: "monthly" };
  for (const [key, value] of Object.entries(settings)) await one.run("saveSetting", { key, value });
  const cash = { name: "Cash", kind: "cash", country: "India", currency: "INR", cents: 500_000, asOf: "2026-12-01", showInBudget: true };
  await one.run("createManualAccount", cash);
  await drain(one);
  const before = JSON.stringify(tab(one, "SETTINGS"));
  const id = [...one.sheets.books.keys()][0]!;
  const two = await makeHarness(appDir, { source: "local", isOwner: true }, one.sheets);
  await two.run("saveDeploymentConfig", { workbook: `https://docs.google.com/spreadsheets/d/${id}/edit#gid=0` });
  const d = await two.run("getData");
  expect(d.settings).toMatchObject(settings);
  expect(d.accounts.map((a: { name: string }) => a.name)).toEqual(["Cash"]);
  expect(JSON.stringify(tab(one, "SETTINGS"))).toBe(before);
  // What one of them adds, the other sees after a look at the sheet.
  await two.run("saveSetting", { key: "writer_id", value: "partner" }).catch(() => undefined);
  await two.run("addTransaction", {
    date: "2026-12-12",
    merchant: "Pine Bakery",
    amountCents: 20_000,
    direction: "spent",
    accountId: d.accounts[0].accountId,
  });
  await drain(two);
  await one.run("refreshData");
  expect((await one.run("getData")).transactions.map((t: { merchant: string }) => t.merchant)).toEqual(["Pine Bakery"]);
});

test("a save the platform still has under way shows as saving, not as failed, and lands once", async () => {
  const x = await makeHarness(appDir);
  await x.run("createWorkbook", { name: "Made-up budget on a slow answer" });
  const cash = { name: "Cash", kind: "cash", country: "US", currency: "USD", cents: 30_000, asOf: "2026-12-01", showInBudget: true };
  await x.run("createManualAccount", cash);
  await drain(x);
  const accountId = (await x.run("getData")).accounts[0].accountId;
  await x.run("addTransaction", { date: "2026-12-10", merchant: "Maple Diner", amountCents: 900, direction: "spent", accountId });
  // The row lands, but the platform says these words instead of "done".
  const call = x.sheets.call.bind(x.sheets);
  const words = "an identical connector write from this run has not finished and may still take effect. Do not retry it in this run";
  let slow = true;
  x.sheets.call = async (name: string, a: unknown) => {
    const answer = await call(name, a);
    if (slow && name === "appendSheetValues") throw new Error(words);
    return answer;
  };
  expect(await x.run("drainWrites")).toEqual({ drained: 0, failed: 0 });
  const { sync } = await x.run("getData");
  expect([sync.pending, sync.failed, sync.items[0].status, sync.items[0].error]).toEqual([1, 0, "pending", ""]);
  // It never ends: then a person has to hear of it.
  x.sqlite.run("update pending_writes set attempts = 7");
  expect((await x.run("getData")).sync).toMatchObject({ pending: 0, failed: 1 });
  x.sqlite.run("update pending_writes set attempts = 1, next_retry_at = 0");
  slow = false;
  expect((await drain(x)).failed).toBe(0);
  expect(find(x, "Transactions", "Maple Diner").length).toBe(1);
});

test("E31: undoing a new goal takes its line out of the budget too; a move says which change it was", async () => {
  // biome-ignore lint/suspicious/noExplicitAny: what the app answers, as a test reads it
  const x: any = await makeHarness(appDir);
  await x.run("createWorkbook", { name: "Goal and moves" });
  const goal = await x.run("saveGoal", { name: "House", targetCents: 10_000_000, targetDate: "2031-12-28", monthlyCents: 167_000 });
  let d = await x.run("getData");
  const line = d.categories.find((c: { name: string }) => c.name === "House");
  expect(line.active).toBe(true);
  await x.run("undo", { actionId: goal.actionId });
  d = await x.run("getData");
  expect(d.categories.find((c: { categoryId: string }) => c.categoryId === line.categoryId)?.active ?? false).toBe(false);
  expect((await drain(x)).failed).toBe(0);
  expect(find(x, "CATEGORIES", line.categoryId)[0]!.includes("No")).toBe(true);

  const [a, b] = d.categories.filter((c: { active: boolean; type: string }) => c.active && c.type === "expense");
  // A category the person chose for the goal stays, whatever becomes of the goal.
  const own = await x.run("saveGoal", {
    name: "Trip",
    targetCents: 200_000,
    targetDate: "2027-12-28",
    monthlyCents: 10_000,
    planCategoryId: a.categoryId,
  });
  await x.run("undo", { actionId: own.actionId });
  expect((await x.run("getData")).categories.find((c: { categoryId: string }) => c.categoryId === a.categoryId).active).toBe(true);
  const month = d.today.slice(0, 7);
  await x.run("moveBudget", { month, moves: [{ from: "unassigned", to: a.categoryId, cents: 5_000 }] });
  const cover = await x.run("moveBudget", { month, moves: [{ from: a.categoryId, to: b.categoryId, cents: 2_000 }] });
  d = await x.run("getData");
  const said = d.actionLog.find((l: { actionId: string }) => l.actionId === cover.actionId);
  const move = d.moves.find((m: { toCategory: string }) => m.toCategory === b.categoryId);
  expect([said.canUndo, said.moveIds]).toEqual([true, [move.moveId]]);
  await x.run("undo", { actionId: cover.actionId });
  d = await x.run("getData");
  expect(d.moves.some((m: { reversesMoveId: string }) => m.reversesMoveId === move.moveId)).toBe(true);
});

test("E37: an account that was all of a goal is free again when that goal is undone or archived", async () => {
  // biome-ignore lint/suspicious/noExplicitAny: what the app answers, as a test reads it
  const x: any = await makeHarness(appDir);
  await x.run("createWorkbook", { name: "Goal and accounts" });
  const { accountId } = await x.run("createManualAccount", {
    name: "Savings",
    kind: "bank",
    currency: "USD",
    cents: 500_000,
    asOf: "2026-12-01",
  });
  const whole = [{ accountId, mode: "whole" as const }];
  const part = [{ accountId, mode: "part" as const }];
  const house = await x.run("saveGoal", { name: "House", targetCents: 900_000, accounts: whole });
  const trip = await x.run("saveGoal", { name: "Trip", targetCents: 200_000, accounts: part });
  const give = (goalId: string, cents: number) => x.run("addGoalMoney", { goalId, accountId, cents });
  await expect(give(trip.goalId, 100_000)).rejects.toThrow();
  await x.run("undo", { actionId: house.actionId });
  await give(trip.goalId, 400_000);
  // What an archived goal held is free too.
  await x.run("setGoalStatus", { goalId: trip.goalId, status: "archived" });
  const car = await x.run("saveGoal", { name: "Car", targetCents: 600_000, accounts: part });
  await give(car.goalId, 450_000);
  await expect(give(car.goalId, 60_000)).rejects.toThrow();
});
