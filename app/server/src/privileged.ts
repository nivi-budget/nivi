// Privileged handlers: host-capable implementations behind the contracts the
// actions declare. This file runs outside the action sandbox, so it may spawn
// the Google Sheets CLI — the only route to the one workbook this deployment
// is configured with (its id lives in the deployment_config record, never here).
// All writes use valueInputOption RAW (guide X1): text that starts with
// = + - @ stays text, and amounts are sent as numbers (C10).

import { definePrivilegedContracts, definePrivilegedHandlers, z } from "@hatch/space-sdk";

export const privileged = definePrivilegedContracts({
  readSheetValues: {
    request: z.object({ spreadsheetId: z.string().min(1), range: z.string().min(1) }),
    response: z.object({ values: z.array(z.array(z.string())) }),
  },
  batchGetSheetValues: {
    request: z.object({
      spreadsheetId: z.string().min(1),
      ranges: z.array(z.string().min(1)).min(1).max(100),
    }),
    response: z.object({
      valueRanges: z.array(z.object({ range: z.string(), values: z.array(z.array(z.string())) })),
    }),
  },
  updateSheetValues: {
    request: z.object({
      spreadsheetId: z.string().min(1),
      range: z.string().min(1),
      values: z.array(z.array(z.union([z.string(), z.number()]))),
    }),
    response: z.object({ ok: z.literal(true) }),
  },
  batchUpdateSheetValues: {
    request: z.object({
      spreadsheetId: z.string().min(1),
      data: z
        .array(z.object({ range: z.string().min(1), values: z.array(z.array(z.union([z.string(), z.number()]))) }))
        .min(1)
        .max(200),
    }),
    response: z.object({ ok: z.literal(true) }),
  },
  appendSheetValues: {
    request: z.object({
      spreadsheetId: z.string().min(1),
      range: z.string().min(1),
      values: z.array(z.array(z.union([z.string(), z.number()]))),
    }),
    response: z.object({ ok: z.literal(true) }),
  },
  clearSheetValues: {
    request: z.object({ spreadsheetId: z.string().min(1), range: z.string().min(1) }),
    response: z.object({ ok: z.literal(true) }),
  },
  readSpreadsheetMeta: {
    request: z.object({ spreadsheetId: z.string().min(1) }),
    response: z.object({
      title: z.string(),
      sheets: z.array(z.object({ title: z.string(), sheetId: z.number().int() })),
    }),
  },
  /** The name on the Google account, and nothing else of it. */
  readGoogleName: { request: z.object({}), response: z.object({ name: z.string() }) },
  duplicateSheet: {
    request: z.object({
      spreadsheetId: z.string().min(1),
      sourceSheetId: z.number().int(),
      newTitle: z.string().min(1),
    }),
    response: z.object({ ok: z.literal(true) }),
  },
  createSheet: {
    request: z.object({ spreadsheetId: z.string().min(1), title: z.string().min(1) }),
    response: z.object({ sheetId: z.number().int() }),
  },
  deleteSheet: {
    request: z.object({ spreadsheetId: z.string().min(1), sheetId: z.number().int() }),
    response: z.object({ ok: z.literal(true) }),
  },
  createSpreadsheet: {
    request: z.object({ title: z.string().min(1).max(200) }),
    response: z.object({ spreadsheetId: z.string().min(1) }),
  },
  applySpreadsheetRequests: {
    request: z.object({
      spreadsheetId: z.string().min(1),
      requests: z.array(z.record(z.string(), z.unknown())).min(1).max(100),
    }),
    response: z.object({ ok: z.literal(true) }),
  },
  /** What the household's banks report, through the connection Muse keeps. The
   *  app never sees a bank password or key, and can only read. */
  readBankFeed: {
    request: z.object({ from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }),
    response: z.object({
      accounts: z.array(
        z.object({
          id: z.string(),
          name: z.string(),
          mask: z.string(),
          type: z.string(),
          subtype: z.string(),
          currentCents: z.number().int().nullable(),
          limitCents: z.number().int().nullable(),
          currency: z.string(),
        }),
      ),
      transactions: z.array(
        z.object({
          id: z.string(),
          pendingId: z.string(),
          accountId: z.string(),
          date: z.string(),
          name: z.string(),
          merchant: z.string(),
          amountCents: z.number().int(),
          pending: z.boolean(),
          primary: z.string(),
          detailed: z.string(),
        }),
      ),
      /** "" when every bank answered; otherwise what was wrong, from a fixed list. */
      trouble: z.string(),
    }),
  },
  /** The project's public list of releases. Nothing is sent. */
  fetchMessages: { request: z.object({}), response: z.object({ text: z.string().max(200_000) }) },
  /** Sends one answer to a Google Form, and nothing to any other address. */
  sendForm: {
    // The same as FORM_URL in messages.ts, written out: the platform makes the
    // contracts without this file's imports. A test holds the two together.
    request: z.object({
      url: z.string().regex(/^https:\/\/docs\.google\.com\/forms\/d\/e\/[\w-]{20,120}\/formResponse$/),
      fields: z.record(z.string().regex(/^entry\.\d{1,15}$/), z.string().max(4000)),
    }),
    response: z.object({ ok: z.literal(true) }),
  },
  fetchReleases: { request: z.object({}), response: z.object({ text: z.string().max(200_000) }) },
  /** One exchange rate from Frankfurter (free, no key; its terms allow
   *  storing the rates). Only currency codes and a date cross the wire
   *  — never any household data. `date` "" means the latest rate. The
   *  response's date is the day the rate belongs to (Frankfurter
   *  answers with the most recent business day). */
  fetchFxRate: {
    request: z.object({
      base: z.string().regex(/^[A-Z]{3}$/),
      symbol: z.string().regex(/^[A-Z]{3}$/),
      date: z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/),
    }),
    response: z.object({ rate: z.number().positive(), date: z.string() }),
  },
});

function describeGwsCall(args: string[]): string {
  const op = args.slice(0, 4).join(" ");
  const paramsIndex = args.indexOf("--params");
  const rawParams = paramsIndex >= 0 ? args[paramsIndex + 1] : undefined;
  if (rawParams) {
    try {
      const params = JSON.parse(rawParams) as { range?: unknown; ranges?: unknown };
      if (typeof params.range === "string" && params.range !== "") return `${op} range=${params.range}`;
      if (Array.isArray(params.ranges) && params.ranges.length > 0) {
        return `${op} ranges=${params.ranges.length} (first: ${String(params.ranges[0])})`;
      }
    } catch {
      // fall through to the bare subcommand label
    }
  }
  return op;
}

async function runGws(args: string[]): Promise<string> {
  const proc = Bun.spawn(["/opt/hatch/bin/hatch_gws_cli", ...args], { stdout: "pipe", stderr: "pipe" });
  const [stdout, stderr, exitCode] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text(), proc.exited]);
  if (exitCode !== 0) {
    const detail = stderr.trim().slice(0, 600) || `exit code ${exitCode} with no stderr`;
    throw new Error(`Google Sheets call failed (${describeGwsCall(args)}): ${detail}`);
  }
  return stdout;
}

const asStrings = (values: unknown[][] | undefined) => (values ?? []).map((row) => row.map((cell) => (cell == null ? "" : String(cell))));

type Loose = Record<string, unknown>;
const text = (v: unknown): string => (typeof v === "string" ? v : "");
const inCents = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? Math.round(v * 100) : null);
const inner = (v: unknown): Loose => (v && typeof v === "object" ? (v as Loose) : {});

/** What kind of trouble the bank tool had, from a fixed list. */
function bankTrouble(said: string): string {
  const kinds: [RegExp, string][] = [
    [/ITEM_LOGIN_REQUIRED|login.?required|re-?connect|re-?auth/i, "a bank wants you to sign in again"],
    [/unknown (command|option|flag)|usage:|unrecognized|invalid (option|argument)/i, "the bank tool works differently now"],
    [/not (connected|linked)|no (linked|connected|items?)\b/i, "no bank is connected"],
    [/unauthori[sz]ed|forbidden|permission|denied|not allowed|\b40[13]\b/i, "this copy isn't allowed to ask"],
    [/time(d)?.?out|ETIMEDOUT|deadline/i, "it took too long"],
    [/ECONN|ENOTFOUND|network|socket|connect/i, "no connection"],
    [/rate.?limit|\b429\b/i, "asked too often"],
  ];
  return kinds.find(([pattern]) => pattern.test(said))?.[1] ?? (said.trim() === "" ? "it said nothing" : "an unknown reason");
}

/** The accounts and purchases in the bank tool's answer, wherever they stand in
 *  it: with several banks each may have a part of its own. */
function bankParts(said: string): { accounts: unknown[]; transactions: unknown[] } {
  const out: { accounts: unknown[]; transactions: unknown[] } = { accounts: [], transactions: [] };
  const look = (v: unknown, depth: number): void => {
    if (depth > 5 || !v || typeof v !== "object") return;
    if (Array.isArray(v)) {
      for (const x of v) look(x, depth + 1);
      return;
    }
    const o = v as Loose;
    if (Array.isArray(o.accounts)) out.accounts.push(...o.accounts);
    if (Array.isArray(o.transactions)) out.transactions.push(...o.transactions);
    for (const [key, x] of Object.entries(o)) if (key !== "accounts" && key !== "transactions") look(x, depth + 1);
  };
  const read = (s: string): boolean => {
    try {
      look(JSON.parse(s), 0);
      return true;
    } catch {
      return false;
    }
  };
  if (!read(said)) for (const line of said.split("\n")) if (line.trim().startsWith("{")) read(line);
  return out;
}

export const privilegedHandlers = definePrivilegedHandlers(privileged, {
  async readBankFeed({ from, to }) {
    const ask = () =>
      Bun.spawn(["/opt/hatch/bin/plaid", "transactions-get", "--start-date", from, "--end-date", to], {
        stdout: "pipe",
        stderr: "pipe",
      });
    let proc: ReturnType<typeof ask>;
    try {
      proc = ask();
    } catch {
      throw new Error("This copy of the app can't reach the bank connection (the bank tool isn't there).");
    }
    const [stdout, stderr, exitCode] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text(), proc.exited]);
    const body = bankParts(stdout);
    // The bank's own error text may hold details of an account, so it stays here.
    // Only which of these few kinds it is gets out. When one bank of several
    // fails, the others' answer still counts.
    const trouble = exitCode === 0 ? "" : bankTrouble(`${stderr}\n${stdout}`);
    if (exitCode !== 0 && body.accounts.length === 0)
      throw new Error(`The bank connection didn't answer (${trouble}, code ${exitCode}). Check it in Muse, under Connections.`);
    // A bank linked twice reports its accounts twice; the later one is fuller.
    const accounts = new Map<
      string,
      {
        id: string;
        name: string;
        mask: string;
        type: string;
        subtype: string;
        currentCents: number | null;
        limitCents: number | null;
        currency: string;
      }
    >();
    for (const x of body.accounts) {
      const a = inner(x);
      const b = inner(a.balances);
      const id = text(a.account_id);
      if (id)
        accounts.set(id, {
          id,
          name: text(a.name) || text(a.official_name),
          mask: text(a.mask),
          type: text(a.type),
          subtype: text(a.subtype),
          currentCents: inCents(b.current),
          limitCents: inCents(b.limit),
          currency: text(b.iso_currency_code) || "USD",
        });
    }
    const transactions = body.transactions.map(inner).flatMap((t) => {
      const amountCents = inCents(t.amount);
      const id = text(t.transaction_id);
      const date = text(t.date);
      if (!id || amountCents === null || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return [];
      const group = inner(t.personal_finance_category);
      return [
        {
          id,
          pendingId: text(t.pending_transaction_id),
          accountId: text(t.account_id),
          date,
          name: text(t.name).slice(0, 200),
          merchant: text(t.merchant_name).slice(0, 200),
          amountCents,
          pending: t.pending === true,
          primary: text(group.primary),
          detailed: text(group.detailed),
        },
      ];
    });
    return { accounts: [...accounts.values()], transactions, trouble };
  },

  async readSheetValues({ spreadsheetId, range }) {
    const stdout = await runGws(["sheets", "spreadsheets", "values", "get", "--params", JSON.stringify({ spreadsheetId, range })]);
    const parsed = JSON.parse(stdout) as { values?: unknown[][] };
    return { values: asStrings(parsed.values) };
  },

  async batchGetSheetValues({ spreadsheetId, ranges }) {
    const stdout = await runGws(["sheets", "spreadsheets", "values", "batchGet", "--params", JSON.stringify({ spreadsheetId, ranges })]);
    const parsed = JSON.parse(stdout) as { valueRanges?: { range?: unknown; values?: unknown[][] }[] };
    const valueRanges = (parsed.valueRanges ?? []).map((vr) => ({
      range: typeof vr.range === "string" ? vr.range : "",
      values: asStrings(vr.values),
    }));
    return { valueRanges };
  },

  async updateSheetValues({ spreadsheetId, range, values }) {
    await runGws([
      "sheets",
      "spreadsheets",
      "values",
      "update",
      "--params",
      JSON.stringify({ spreadsheetId, range, valueInputOption: "RAW" }),
      "--json",
      JSON.stringify({ values }),
    ]);
    return { ok: true as const };
  },

  async batchUpdateSheetValues({ spreadsheetId, data }) {
    await runGws([
      "sheets",
      "spreadsheets",
      "values",
      "batchUpdate",
      "--params",
      JSON.stringify({ spreadsheetId, valueInputOption: "RAW" }),
      "--json",
      JSON.stringify({ data }),
    ]);
    return { ok: true as const };
  },

  async appendSheetValues({ spreadsheetId, range, values }) {
    await runGws([
      "sheets",
      "spreadsheets",
      "values",
      "append",
      "--params",
      JSON.stringify({ spreadsheetId, range, valueInputOption: "RAW", insertDataOption: "INSERT_ROWS" }),
      "--json",
      JSON.stringify({ values }),
    ]);
    return { ok: true as const };
  },

  async clearSheetValues({ spreadsheetId, range }) {
    await runGws(["sheets", "spreadsheets", "values", "clear", "--params", JSON.stringify({ spreadsheetId, range })]);
    return { ok: true as const };
  },

  async readSpreadsheetMeta({ spreadsheetId }) {
    const stdout = await runGws(["sheets", "spreadsheets", "get", "--params", JSON.stringify({ spreadsheetId })]);
    const parsed = JSON.parse(stdout) as {
      properties?: { title?: unknown };
      sheets?: { properties?: { title?: unknown; sheetId?: unknown } }[];
    };
    const sheets = (parsed.sheets ?? [])
      .map((s) => ({
        title: typeof s.properties?.title === "string" ? s.properties.title : "",
        sheetId: typeof s.properties?.sheetId === "number" ? s.properties.sheetId : -1,
      }))
      .filter((s) => s.title !== "" && s.sheetId >= 0);
    return { title: typeof parsed.properties?.title === "string" ? parsed.properties.title : "", sheets };
  },

  async readGoogleName() {
    const said = JSON.parse(await runGws(["drive", "about", "get", "--params", JSON.stringify({ fields: "user(displayName)" })])) as Loose;
    return { name: text(inner(said.user).displayName).slice(0, 60) };
  },

  async duplicateSheet({ spreadsheetId, sourceSheetId, newTitle }) {
    await runGws([
      "sheets",
      "spreadsheets",
      "batchUpdate",
      "--params",
      JSON.stringify({ spreadsheetId }),
      "--json",
      JSON.stringify({ requests: [{ duplicateSheet: { sourceSheetId, newSheetName: newTitle } }] }),
    ]);
    return { ok: true as const };
  },

  async createSheet({ spreadsheetId, title }) {
    const stdout = await runGws([
      "sheets",
      "spreadsheets",
      "batchUpdate",
      "--params",
      JSON.stringify({ spreadsheetId }),
      "--json",
      JSON.stringify({ requests: [{ addSheet: { properties: { title } } }] }),
    ]);
    const parsed = JSON.parse(stdout) as { replies?: { addSheet?: { properties?: { sheetId?: unknown } } }[] };
    const sheetId = parsed.replies?.[0]?.addSheet?.properties?.sheetId;
    if (typeof sheetId !== "number") throw new Error("Creating the sheet did not return a sheet id.");
    return { sheetId };
  },

  async createSpreadsheet({ title }) {
    const stdout = await runGws(["sheets", "spreadsheets", "create", "--json", JSON.stringify({ properties: { title } })]);
    const parsed = JSON.parse(stdout) as { spreadsheetId?: unknown };
    if (typeof parsed.spreadsheetId !== "string" || parsed.spreadsheetId === "") {
      throw new Error("Creating the new sheet did not return its id.");
    }
    return { spreadsheetId: parsed.spreadsheetId };
  },

  async applySpreadsheetRequests({ spreadsheetId, requests }) {
    await runGws([
      "sheets",
      "spreadsheets",
      "batchUpdate",
      "--params",
      JSON.stringify({ spreadsheetId }),
      "--json",
      JSON.stringify({ requests }),
    ]);
    return { ok: true as const };
  },

  // A branch of its own, which only the owner changes: a message reaches
  // everybody at once, so it mustn't ride on a merge to `main`.
  async fetchMessages() {
    const res = await fetch("https://raw.githubusercontent.com/nivi-budget/nivi/notices/messages.json");
    if (!res.ok) throw new Error(`GitHub answered ${res.status} for the messages.`);
    return { text: await res.text() };
  },

  async sendForm({ url, fields }) {
    // Looked at again here, before anything leaves, whoever calls. The same rule as above.
    if (!/^https:\/\/docs\.google\.com\/forms\/d\/e\/[\w-]{20,120}\/formResponse$/.test(url)) throw new Error("That is no Google Form.");
    // Never carried on to another address. A form that wants a sign-in tries to, and that is a no.
    const res = await fetch(url, { method: "POST", body: new URLSearchParams(fields), redirect: "manual" });
    if (!res.ok) throw new Error(`The form answered ${res.status}.`);
    return { ok: true as const };
  },

  async fetchReleases() {
    const res = await fetch("https://raw.githubusercontent.com/nivi-budget/nivi/main/releases.json");
    if (!res.ok) throw new Error(`GitHub answered ${res.status} for the list of releases.`);
    return { text: await res.text() };
  },

  async fetchFxRate({ base, symbol, date }) {
    const when = date === "" ? "latest" : date;
    const res = await fetch(`https://api.frankfurter.dev/v1/${when}?base=${base}&symbols=${symbol}`);
    if (!res.ok) throw new Error(`Frankfurter answered ${res.status} for ${base} to ${symbol}.`);
    const parsed = (await res.json()) as { date?: unknown; rates?: Record<string, unknown> };
    const rate = parsed.rates?.[symbol];
    if (typeof rate !== "number" || !(rate > 0) || typeof parsed.date !== "string") {
      throw new Error(`Frankfurter returned no usable rate for ${base} to ${symbol}.`);
    }
    return { rate, date: parsed.date };
  },

  async deleteSheet({ spreadsheetId, sheetId }) {
    await runGws([
      "sheets",
      "spreadsheets",
      "batchUpdate",
      "--params",
      JSON.stringify({ spreadsheetId }),
      "--json",
      JSON.stringify({ requests: [{ deleteSheet: { sheetId } }] }),
    ]);
    return { ok: true as const };
  },
});
