// Suggestions from Muse, money between goals, notes on accounts and the history
// of a budget, end to end on made-up data.
import { beforeAll, describe, expect, test } from "bun:test";
import { FakeSheets } from "./fake-sheets";
import { makeHarness } from "./harness";

const appDir = process.env.LOCAL_APP_DIR!;
type H = Awaited<ReturnType<typeof makeHarness>>;
let h: H;
let acct = "";
let food = "";
let trip = "";
const ids: string[] = [];

async function settle() {
  for (let i = 0; i < 40; i++) {
    await h.run("drainWrites");
    if ((await h.run("getData")).sync.pending === 0) break;
  }
  const { sync } = await h.run("getData");
  expect(sync.failed).toBe(0);
}
const data = () => h.run("getData");
const nobody = null;

beforeAll(async () => {
  h = await makeHarness(appDir);
  await h.run("createWorkbook", { name: "Made-up budget" });
  await h.run("createManualAccount", {
    name: "Everyday",
    kind: "bank",
    country: "US",
    currency: "USD",
    cents: 500_000,
    showInBudget: true,
    asOf: "2026-12-01",
    owner: "Alex",
  });
  await h.run("saveCategory", { name: "Bakery", kind: "everyday", monthlyCents: 4_000 });
  await h.run("saveCategory", { name: "Trips", kind: "everyday", monthlyCents: 1_000 });
  await settle();
  const d = await data();
  acct = d.accounts[0].accountId;
  food = d.categories.find((c: { name: string }) => c.name === "Bakery").categoryId;
  trip = d.categories.find((c: { name: string }) => c.name === "Trips").categoryId;
  // As a statement brings them in: filed by nobody.
  const today = d.today as string;
  await h.run("commitImport", {
    accountId: acct,
    fileName: "made-up.csv",
    periodStart: today,
    periodEnd: today,
    openingBalanceCents: null,
    closingBalanceCents: null,
    closingDate: "",
    rows: ["Seaside Cafe", "Harbor Kitchen", "Corner Shop"].map((description, i) => ({
      date: today,
      description,
      amountCents: 1_000 + i,
      skip: false,
    })),
  });
  await settle();
  ids.push(...(await data()).transactions.map((t: { txnId: string }) => t.txnId));
});

describe("The invitation", () => {
  test("holds the link of this household's sheet, and only for somebody who may change it", async () => {
    expect((await h.run("getSheetLink")).sheetLink).toMatch(/^https:\/\/docs\.google\.com\/spreadsheets\/d\/[\w-]+\/edit$/);
    await expect(h.run("getSheetLink", {}, nobody)).rejects.toThrow(/private|sign/i);
  });
});

describe("Joining, and whose copy it is", () => {
  test("a sheet one may only look at is refused, and nothing changes", async () => {
    const sheets = new FakeSheets();
    const mine = await makeHarness(appDir, undefined, sheets);
    const { workbookId } = await mine.run("createWorkbook", { name: "Made-up budget" });
    const partner = await makeHarness(appDir, undefined, sheets);
    sheets.readOnly.add(workbookId);
    await expect(partner.run("saveDeploymentConfig", { workbook: workbookId })).rejects.toThrow(/not change it/);
    expect((await partner.run("getBootstrap")).configured).toBe(false);
    sheets.readOnly.clear();
    expect((await partner.run("saveDeploymentConfig", { workbook: workbookId })).ok).toBe(true);
  });
  test("saves carry the first name on the Google account, unless another one is typed", async () => {
    const sheets = new FakeSheets();
    sheets.person = "Asha Example";
    const x = await makeHarness(appDir, undefined, sheets);
    await x.run("createWorkbook", { name: "" });
    expect((await x.run("getData")).writerId).toBe("Asha");
    expect((await x.run("getData")).workbookTitle).toBe("__Nivi_Budget");
    await x.run("setWriterId", { writerId: " Asha  at home " });
    expect((await x.run("getData")).writerId).toBe("Asha at home");
    // A partner in the same app has a name of their own, typed or as Muse gives it.
    const partner = { source: "peer", isOwner: false, role: "edit", name: "Sam Example" };
    expect((await x.run("getData", {}, partner)).writerId).toBe("Sam");
    await x.run("setWriterId", { writerId: "Sammy" }, partner);
    expect((await x.run("getData", {}, partner)).writerId).toBe("Sammy");
    expect((await x.run("getData")).writerId).toBe("Asha at home");
  });
  test("a copy from before asks for the name once, and does without when there is none", async () => {
    expect((await h.run("getData")).writerId).toBe("owner-app");
  });
});

describe("Messages from the makers, and feedback to them", () => {
  const form = {
    url: `https://docs.google.com/forms/d/e/${"x".repeat(56)}/formResponse`,
    kind: "entry.1",
    text: "entry.2",
    contact: "entry.3",
    version: "entry.4",
    page: "entry.5",
  };
  test("a message shows until it is put away; nobody without a sign-in sees it", async () => {
    const sheets = new FakeSheets();
    sheets.messages = JSON.stringify({ messages: [{ id: "hello", kind: "warning", title: "Hello" }], feedback: null });
    const x = await makeHarness(appDir, undefined, sheets);
    await x.run("createWorkbook", { name: "Made-up budget" });
    await x.run("checkReleases", {});
    expect((await x.run("getMessages")).messages.map((m: { id: string }) => m.id)).toEqual(["hello"]);
    await expect(x.run("getMessages", {}, nobody)).rejects.toThrow(/private/);
    const partner = { source: "peer", isOwner: false, role: "edit", name: "Sam" };
    expect((await x.run("getMessages")).history[0]).toMatchObject({ id: "hello", isNew: true });
    await x.run("markMessages", { ids: ["hello"], as: "seen" });
    expect((await x.run("getMessages")).history[0].isNew).toBe(false);
    expect((await x.run("getMessages")).messages.length).toBe(1);
    await x.run("markMessages", { ids: ["hello"], as: "gone" });
    // Put away by one, still there for the other in the same app.
    expect((await x.run("getMessages", {}, partner)).messages.length).toBe(1);
    expect((await x.run("getMessages", {}, partner)).history[0].isNew).toBe(true);
    expect((await x.run("getMessages")).history.length).toBe(1);
    await x.run("checkReleases", { now: true });
    expect((await x.run("getMessages")).messages).toEqual([]);
  });
  test("a message for a country, and one for nobody yet; the app keeps its draw to itself", async () => {
    const sheets = new FakeSheets();
    const say = (id: string, eligibility: object) => ({ id, kind: "info", title: id, eligibility });
    sheets.messages = JSON.stringify({
      messages: [say("here", { countries: ["india"] }), say("elsewhere", { countries: ["germany"] }), say("draft", { rollout: 0 })],
      feedback: null,
    });
    const x = await makeHarness(appDir, undefined, sheets);
    await x.run("createWorkbook", { name: "Made-up budget", country: "india", currency: "INR" });
    await x.run("checkReleases", {});
    const got = await x.run("getMessages");
    expect(got.messages.map((m: { id: string }) => m.id)).toEqual(["here"]);
    expect(JSON.stringify(got)).not.toContain("COPY_");
  });
  test("feedback carries the text, the email and the version, and nothing else", async () => {
    const sheets = new FakeSheets();
    const x = await makeHarness(appDir, undefined, sheets);
    await x.run("createWorkbook", { name: "Made-up budget" });
    const say = (text: string) => x.run("sendFeedback", { kind: "idea", page: "Budget", text, contact: "" });
    await expect(say("Before there is a form")).rejects.toThrow(/GitHub/);
    sheets.messages = JSON.stringify({ messages: [], feedback: form });
    await say("A made-up idea");
    expect((await x.run("getMessages")).feedback).toBe(true);
    expect(sheets.sent).toEqual([
      {
        url: form.url,
        fields: { "entry.1": "idea", "entry.2": "A made-up idea", "entry.3": "", "entry.4": expect.any(String), "entry.5": "Budget" },
      },
    ]);
    sheets.formDown = true;
    await expect(say("While the form is away")).rejects.toThrow(/still here/);
    sheets.formDown = false;
    for (let i = 0; i < 9; i++) await say(`Number ${i} of the day`);
    await expect(say("One too many")).rejects.toThrow(/tomorrow/);
    await expect(x.run("sendFeedback", { kind: "idea", text: "Who is this?", contact: "" }, nobody)).rejects.toThrow(/private/);
  });
});

describe("Muse helps with purchases", () => {
  const guest = { source: "peer", isOwner: false, role: "view", name: "Guest" };
  const idea = (more = {}) => ({ title: "Weekend at the sea", reason: "You were away then.", categoryId: trip, purchaseIds: ids, ...more });

  test("nobody gets in without a sign-in, and nobody at all before a person said yes", async () => {
    expect((await h.run("getMuseHelp")).state).toBe("new");
    await expect(h.run("museLook", {}, nobody)).rejects.toThrow(/private/i);
    // Muse's scheduled runs count as the person (M117): without a yes that isn't enough.
    await expect(h.run("museLook", {})).rejects.toThrow(/is off/);
    await expect(h.run("suggestFiling", { ideas: [idea()] })).rejects.toThrow(/is off/);
    await expect(h.run("setMuseHelp", { on: true }, nobody)).rejects.toThrow(/private/i);
    await expect(h.run("setMuseHelp", { on: true }, guest)).rejects.toThrow();
  });
  test("once it is on, the look works for the signed-in person and still for nobody else", async () => {
    const made = await h.run("setMuseHelp", { on: true });
    expect(made.message).toMatch(/one copy of the app only: ".+" \(.+\)\./);
    expect(made.message).not.toMatch(/look_|\bpass\b|\bkey\b/i);
    const look = await h.run("museLook");
    expect(look.purchases.map((p: { id: string }) => p.id).sort()).toEqual([...ids].sort());
    expect(JSON.stringify(look)).not.toContain("Everyday");
    await expect(h.run("museLook", {}, nobody)).rejects.toThrow(/private/i);
    await expect(h.run("suggestFiling", { ideas: [idea()] }, nobody)).rejects.toThrow(/private/i);
    await expect(h.run("museLook", {}, guest)).rejects.toThrow(/not change it/);
  });
  test("a suggestion changes nothing until a person answers; then one Undo takes it back", async () => {
    const before = (await h.run("changeMark", {})).mark;
    const r = await h.run("suggestFiling", { ideas: [idea()] });
    expect(r).toEqual({ added: 3, left: [] });
    expect((await h.run("changeMark", {})).mark).not.toBe(before);
    let d = await data();
    expect(d.ideas.length).toBe(1);
    expect(d.transactions.every((t: { categoryId: string }) => t.categoryId !== trip)).toBe(true);
    const done = await h.run("answerIdea", { id: d.ideas[0].id, yesIds: ids.slice(0, 2) });
    expect(done.filed).toBe(2);
    await settle();
    await h.run("refreshData");
    d = await data();
    expect(d.ideas).toEqual([]);
    expect(d.transactions.filter((t: { categoryId: string }) => t.categoryId === trip).length).toBe(2);
    await h.run("undo", { actionId: done.actionId });
    await settle();
    await h.run("refreshData");
    expect((await data()).transactions.filter((t: { categoryId: string }) => t.categoryId === trip).length).toBe(0);
  });
  test("a no is remembered", async () => {
    const r = await h.run("suggestFiling", { ideas: [idea({ purchaseIds: [ids[2]] })] });
    expect(r.left[0].why).toBe("the answer was no");
    const look = await h.run("museLook");
    expect(look.answers.map((a: { yes: boolean }) => a.yes)).toEqual([true, false]);
  });
  test("off is off, also for a run left behind; a copy from before stays on without its old pass", async () => {
    await h.run("setMuseHelp", { on: false });
    expect((await h.run("getMuseHelp")).state).toBe("off");
    await expect(h.run("museLook")).rejects.toThrow(/is off/);
    await expect(h.run("suggestFiling", { ideas: [idea()] })).rejects.toThrow(/is off/);
    h.sqlite.run(`update app_state set value = '{"hash":"made-up","since":"2026-12-01"}' where key = 'muse_pass'`);
    expect(await h.run("getMuseHelp")).toMatchObject({ state: "on", since: "2026-12-01" });
    // Its old instructions still send the pass; it is not looked at, and opens nothing without a sign-in.
    expect((await h.run("museLook", { pass: "look_old" })).today).toMatch(/^\d{4}/);
    await expect(h.run("museLook", { pass: "look_old" }, nobody)).rejects.toThrow(/private/i);
    await h.run("setMuseHelp", { on: true });
    expect((await h.run("getMuseHelp")).since).toBe("2026-12-01");
  });
});

describe("smaller things", () => {
  test("money moves between two goals, stays in the account, and comes back with one Undo", async () => {
    for (const name of ["Bike", "Piano"])
      await h.run("saveGoal", { name, targetCents: 100_000, targetDate: "2027-12-01" }).catch(async (e: Error) => {
        throw new Error(`${name}: ${e.message}`);
      });
    await settle();
    const goal = async (name: string) => (await data()).goals.find((g: { name: string }) => g.name === name).goalId as string;
    const [bike, piano] = [await goal("Bike"), await goal("Piano")];
    await h.run("addGoalMoney", { goalId: bike, accountId: acct, cents: 30_000, state: "moved" });
    const held = async (id: string) =>
      (await data()).goalEntries
        .filter((e: { goalId: string }) => e.goalId === id)
        .reduce((n: number, e: { amount: number }) => n + Math.round(e.amount * 100), 0);
    const move = { fromGoalId: bike, toGoalId: piano, accountId: acct };
    await expect(h.run("moveGoalMoney", { ...move, cents: 30_001 })).rejects.toThrow(/300/);
    await expect(h.run("moveGoalMoney", { ...move, toGoalId: bike, cents: 1 })).rejects.toThrow(/two different/);
    const r = await h.run("moveGoalMoney", { ...move, cents: 12_500 });
    await settle();
    await h.run("refreshData");
    expect([await held(bike), await held(piano)]).toEqual([17_500, 12_500]);
    await h.run("undo", { actionId: r.actionId });
    await settle();
    await h.run("refreshData");
    expect([await held(bike), await held(piano)]).toEqual([30_000, 0]);
  });
  test("a note on an account reaches the sheet and comes back", async () => {
    await h.run("setAccountNote", { accountId: acct, note: "=For the rent" });
    await settle();
    await h.run("refreshData");
    expect((await data()).accounts.find((a: { accountId: string }) => a.accountId === acct).note).toBe("=For the rent");
  });
  test("a budget's history says who, when and what, also after Undo", async () => {
    const month = ((await data()).today as string).slice(0, 7);
    const r = await h.run("setPlan", { categoryId: food, month, cents: 5_500, scope: "month" });
    const partner = { source: "peer", isOwner: false, role: "edit", name: "Sam" };
    await h.run("setPlan", { categoryId: food, month, cents: 6_000, scope: "onwards" }, partner);
    await settle();
    await h.run("refreshData");
    const lines = async () => (await data()).history.filter((x: { category: string }) => x.category === "Bakery");
    const two = await lines();
    expect(two.map((x: { by: string; before: number; after: number; onwards: boolean }) => [x.by, x.before, x.after, x.onwards])).toEqual([
      ["Sam", 55, 60, true],
      ["Owner", 40, 55, false],
    ]);
    const last = await h.run("setPlan", { categoryId: food, month, cents: 7_000, scope: "month" });
    await h.run("undo", { actionId: last.actionId });
    expect((await lines()).map((x: { undone: boolean }) => x.undone)).toEqual([true, false, false]);
    expect(r.actionId).not.toBe("");
  });
});

describe("what the app learns", () => {
  const day = new Date(Date.now() - 2 * 86_400_000).toISOString().slice(0, 10);
  const buy = (id: string, name: string) => ({
    id,
    pendingId: "",
    accountId: "b1",
    date: day,
    name,
    merchant: name,
    amountCents: 1_000,
    pending: false,
    primary: "",
    detailed: "",
  });
  test("two purchases filed alike by hand teach it the shop; a yes to Muse does not", async () => {
    const x = await makeHarness(appDir);
    await x.run("createWorkbook", { name: "Made-up budget that learns" });
    const save = async () => {
      for (let i = 0; i < 40 && (i === 0 || (await x.run("getData")).sync.pending > 0); i++) await x.run("drainWrites");
    };
    for (const name of ["Bakery", "Trips"]) await x.run("saveCategory", { name, kind: "everyday", monthlyCents: 4_000 });
    // A sheet from before the first release names one column differently, and keeps it.
    const shops = [...x.sheets.books.values()][0]!.tabs.find((t) => t.title === "MERCHANTS")!.rows;
    expect(shops[0]![1]).toBe("total_txns");
    shops[0]![1] = "older_txns_total";
    x.sheets.bank = {
      accounts: [
        {
          id: "b1",
          name: "Bank",
          mask: "1111",
          type: "depository",
          subtype: "checking",
          currentCents: 1,
          limitCents: null,
          currency: "USD",
        },
      ],
      transactions: ["Tea Corner", "Tea Corner", "Harbor Plate", "Harbor Plate"].map((n, i) => buy(`t${i}`, n)),
    };
    const sync = async () => {
      x.sqlite.run("delete from app_state where key = 'bank_sync'");
      return x.run("syncBank", { asked: true });
    };
    await sync();
    await x.run("answerBankAccount", { bankId: "b1", choice: "add", name: "Everyday" });
    await save();
    const cat = async (name: string) => (await x.run("getData")).categories.find((c: { name: string }) => c.name === name).categoryId;
    await x.run("categorize", { txnIds: ["pl_t0", "pl_t1"], categoryId: await cat("Bakery") });
    await x.run("setMuseHelp", { on: true });
    await x.run("suggestFiling", {
      ideas: [{ title: "Weekend away", reason: "You were away.", categoryId: await cat("Trips"), purchaseIds: ["pl_t2", "pl_t3"] }],
    });
    const [idea] = (await x.run("getData")).ideas;
    expect((await x.run("answerIdea", { id: idea.id, yesIds: idea.txnIds })).filed).toBe(2);
    await save();
    await sync();
    const { merchants } = await x.run("getData");
    expect(merchants.map((m: { merchant: string; defaultCategory: string }) => [m.merchant, m.defaultCategory])).toEqual([
      ["Tea Corner", "Bakery"],
    ]);
    await save();
    expect(shops.map((r) => r[1])).toEqual(["older_txns_total", 2]);
    expect(merchants[0].totalTxns).toBe(2);
    // The next cup files itself.
    x.sheets.bank.transactions.push(buy("t9", "Tea Corner"), buy("t10", "Harbor Plate"));
    await sync();
    const now = (await x.run("getData")).transactions;
    const of = (id: string) => now.find((t: { txnId: string }) => t.txnId === id);
    expect([of("pl_t9").category, of("pl_t9").categorySource]).toEqual(["Bakery", "merchant_history"]);
    expect(of("pl_t10").category).not.toBe("Trips");
  });
});
