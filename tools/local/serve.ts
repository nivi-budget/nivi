// Opens the app on this computer: bun tools/local/serve.ts (see README there).
import { AsyncLocalStorage } from "node:async_hooks";
import { join } from "node:path";
import tailwind from "bun-plugin-tailwind";
import { makeHarness } from "./harness";

// The app's clock, moved by POST /local/clock {"to": "2027-01-01T09:00:00-08:00"}, so that
// a new year can be tried on any day. An empty "to" sets it right again. Each household
// has its own, because the UI tests run several beside each other.
const RealDate = Date;
const ahead = new AsyncLocalStorage<number>();
const now = () => RealDate.now() + (ahead.getStore() ?? 0);
globalThis.Date = class extends RealDate {
  constructor(...a: unknown[]) {
    // biome-ignore lint/suspicious/noExplicitAny: whatever Date takes
    super(...((a.length === 0 ? [now()] : a) as [any]));
  }
  static override now(): number {
    return now();
  }
} as DateConstructor;

const appDir = process.env.LOCAL_APP_DIR!;
const port = Number(process.env.PORT ?? 4600);
const built = await Bun.build({
  entrypoints: [join(appDir, "client/index.html")],
  outdir: join(appDir, "client/dist"),
  plugins: [tailwind],
  define: { "process.env.NODE_ENV": '"production"' },
  minify: false,
  sourcemap: "linked",
});
if (!built.success) {
  for (const l of built.logs) console.error(l);
  process.exit(1);
}
type Harness = Awaited<ReturnType<typeof makeHarness>>;
// A made-up bank, to try the feed: LOCAL_SAVE=1 LOCAL_BANK=1 tools/local/run.sh serve
// LOCAL_BANK_TROUBLE="a bank wants you to sign in again" adds one that doesn't answer.
const addBank = (h: Harness, trouble: string) => {
  h.sheets.bank.trouble = trouble;
  const back = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);
  const account = (id: string, name: string, mask: string, type: string, subtype: string, currentCents: number) => ({
    id,
    name,
    mask,
    type,
    subtype,
    currentCents,
    limitCents: null,
    currency: "USD",
  });
  h.sheets.bank.accounts = [
    account("b1", "Made-up Checking", "1111", "depository", "checking", 412_055),
    account("b2", "Made-up Card", "2222", "credit", "credit card", 38_410),
    account("b3", "Made-up 401(k)", "3333", "investment", "401k", 2_140_000),
  ];
  h.sheets.bank.transactions = (
    [
      ["Fresh Supermarket", 6_420, "FOOD_AND_DRINK_GROCERIES", 1],
      ["Noodle House", 2_350, "FOOD_AND_DRINK_RESTAURANT", 2],
      ["Netflix", 1_599, "ENTERTAINMENT_TV_AND_MOVIES", 4],
      ["Zyx Studio", 4_000, "", 5],
    ] as const
  ).map(([merchant, amountCents, detailed, n], i) => ({
    id: `t${i}`,
    pendingId: "",
    accountId: "b2",
    date: back(n),
    name: merchant.toUpperCase(),
    merchant,
    amountCents,
    pending: n === 1,
    primary: "",
    detailed,
  }));
};

interface Start {
  bank?: boolean;
  trouble?: string;
}
const fresh = async (o: Start) => {
  const mine = await makeHarness(appDir);
  if (o.bank) addBank(mine, o.trouble ?? "");
  // The partner's copy is another app that can reach the same sheets.
  return [mine, await makeHarness(appDir, { source: "local", isOwner: true }, mine.sheets)] as const;
};
/** One household and its partner on two ports. POST /local/reset starts them again
 *  from nothing, /local/down cuts the sheet off, /local/sheets names the sheets. */
const serveHousehold = async (port: number, first: Start, partner: boolean) => {
  let pair = await fresh(first);
  let clock = 0;
  const serve = (which: 0 | 1) =>
    Bun.serve({
      port: port + which,
      async fetch(req) {
        const url = new URL(req.url);
        const h = pair[which];
        if (url.pathname.endsWith("/actions") && req.method === "POST") {
          const { action, args } = (await req.json()) as { action: string; args: unknown };
          try {
            return Response.json({ ok: true, result: await ahead.run(clock, () => h.run(action, args)) });
          } catch (e) {
            return Response.json({ ok: false, error: e instanceof Error ? e.message : String(e) });
          }
        }
        if (url.pathname === "/local/sheets") return Response.json([...h.sheets.books].map(([id, b]) => ({ id, title: b.title })));
        if (url.pathname === "/local/reset") {
          pair = await fresh((await req.json()) as Start);
          return Response.json({ ok: true });
        }
        if (url.pathname === "/local/clock") {
          const { to } = (await req.json()) as { to: string };
          clock = to ? new RealDate(to).getTime() - RealDate.now() : 0;
          return Response.json({ ok: true });
        }
        if (url.pathname === "/local/down") {
          h.sheets.down = ((await req.json()) as { down: boolean }).down;
          return Response.json({ ok: true });
        }
        const file = Bun.file(join(appDir, "client/dist", url.pathname === "/" ? "index.html" : url.pathname));
        return (await file.exists()) ? new Response(file) : new Response("Not found", { status: 404 });
      },
    });
  serve(0);
  console.log(`Nivi is open at http://localhost:${port}`);
  if (!partner) return;
  serve(1);
  console.log(`The partner's copy is open at http://localhost:${port + 1}`);
};
const first = { bank: process.env.LOCAL_BANK === "1", trouble: process.env.LOCAL_BANK_TROUBLE };
// The UI tests run several households beside each other: LOCAL_HOUSEHOLDS=4.
const households = Number(process.env.LOCAL_HOUSEHOLDS ?? 1);
for (let i = 0; i < households; i++) await serveHousehold(port + 2 * i, first, households > 1 || process.env.LOCAL_PARTNER === "1");
