import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createContext, type ReactNode, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { AppData } from "./adapter";
import { mainCurrencyOf } from "./adapter";
import { api } from "./api";
import { withCash } from "./cash";
import { runDemoAct } from "./demo-act";
import { parseDemoAsOf, readDemoAsOf, writeDemoAsOf } from "./demo-date";
import { readDemoHousehold } from "./demo-household";
import { setHouseholdStyle } from "./household-style";
import { setMainCurrency } from "./money";
import { Button, useToast } from "./ui";

export interface SyncItem {
  writeId: string;
  actionId: string;
  label: string;
  status: string;
  error: string;
  createdAt: string;
}
export interface SyncInfo {
  pending: number;
  failed: number;
  items: SyncItem[];
  status: "saved" | "saving" | "attention";
}

const DataContext = createContext<AppData | null>(null);
export const useData = () => {
  const d = useContext(DataContext);
  if (!d) throw new Error("useData needs DataProvider");
  return d;
};

const SyncContext = createContext<SyncInfo>({ pending: 0, failed: 0, items: [], status: "saved" });
export const useSync = () => useContext(SyncContext);

const MonthContext = createContext<{
  month: string;
  setMonth: (m: string) => void;
  today: string;
  /** C120 (demo only): the date the demo is being viewed as of, or
   *  null for the demo's own today. Always null outside the demo. */
  demoAsOf: string | null;
  setDemoAsOf: (d: string | null) => void;
} | null>(null);
export const useMonth = () => {
  const m = useContext(MonthContext);
  if (!m) throw new Error("useMonth needs DataProvider");
  return m;
};

function toSyncInfo(raw: AppData["sync"]): SyncInfo {
  return {
    pending: raw.pending,
    failed: raw.failed,
    items: raw.items,
    status: raw.failed > 0 ? "attention" : raw.pending > 0 ? "saving" : "saved",
  };
}

const CACHE_KEY = "budget-last-data-v1";

/** The copy in this browser goes too when a person deletes the data. */
export function forgetCopy(): void {
  try {
    localStorage.removeItem(CACHE_KEY);
  } catch {
    // No storage, so no copy.
  }
}

function readCache(): AppData | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    return raw ? (JSON.parse(raw) as AppData) : null;
  } catch {
    return null;
  }
}

export function DataProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  // C108: in the demo, the fetch names the household the demo switch
  // (nav.tsx) chose on this device; a real budget's server ignores it.
  const dataQ = useQuery({ queryKey: ["data"], queryFn: () => api.getData({ household: readDemoHousehold() }) });
  // Cash balances follow the list, also for a change that is still on its way.
  const data = useMemo(() => dataQ.data && withCash(dataQ.data), [dataQ.data]);
  // Q9: keep the last good copy on the device, so a failed load can show
  // it (with a banner) instead of an endless "Getting your budget…".
  const [cached] = useState<AppData | null>(() => readCache());
  // Demo mode (this test copy only): the demo's edits never leave the
  // tab, so the on-device fallback copy is not written for demo data —
  // a reload always starts from the untouched demo numbers again.
  const isDemo = data?.writerId === "demo";
  // The main currency drives every formatted total (C104): it follows
  // the settings, and changing it never touches a stored amount. It is
  // set during render, not in an effect: an effect runs after the
  // children have already rendered with the previous currency, so a
  // household whose main currency is not the USD default (the India
  // demo household, C108) would paint its first frame in dollars and
  // stay that way until some unrelated re-render.
  if (data) {
    setMainCurrency(mainCurrencyOf(data));
    setHouseholdStyle(data.settings);
  }
  useEffect(() => {
    if (!data || isDemo) return;
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(data));
    } catch {
      // Too big or storage unavailable: the fallback simply stays older.
    }
  }, [data, isDemo]);
  const [month, setMonth] = useState<string>("");
  // C120 (demo only): the as-of date the person is viewing the demo
  // as of. It only ever applies to the demo dataset — a real budget
  // always reads its own today — and it changes no data: every screen
  // simply works out its figures as of that date, so Home's "Extra
  // paycheck coming" (invisible at the demo's own Dec 23) can be
  // checked as of Mar 20, 2027.
  const [demoAsOf, setDemoAsOfState] = useState<string | null>(() => readDemoAsOf());
  const setDemoAsOf = (d: string | null) => {
    const parsed = parseDemoAsOf(d);
    setDemoAsOfState(parsed);
    writeDemoAsOf(parsed);
    // Looking as of a date means looking at its month.
    if (parsed) setMonth(parsed.slice(0, 7));
  };
  const realToday = data?.today ?? new Date().toISOString().slice(0, 10);
  // The as-of date belongs to the US demo household (its preset points
  // at Alex's extra paycheck); the India household always reads its
  // own today.
  const today = isDemo && demoAsOf && readDemoHousehold() === "us" ? demoAsOf : realToday;
  const effectiveMonth = month || today.slice(0, 7);

  // Sync checks (design Part 3.2): on open and on returning to the front,
  // then every 60 seconds while the app is visible — stopping when it is
  // hidden. A check reads only the Sync tab; the data is re-read only when
  // another writer's version moved, and swapped in in one step.
  const lastCheck = useRef(0);
  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | undefined;
    const check = () => {
      if (document.visibilityState !== "visible") return;
      const now = Date.now();
      if (now - lastCheck.current < 30_000) return;
      lastCheck.current = now;
      void api
        .checkChanges({})
        .then((r) => {
          if (r.changed) void qc.invalidateQueries({ queryKey: ["data"] });
          // Nothing to read again, but the sheet did answer: say so, or Home
          // goes on with "hasn't answered for over an hour".
          else qc.setQueriesData<AppData>({ queryKey: ["data"] }, (d) => d && { ...d, lastCheckAt: r.checkedAt });
        })
        .catch(() => undefined);
    };
    check();
    timer = setInterval(check, 60_000);
    document.addEventListener("visibilitychange", check);
    return () => {
      if (timer) clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [qc]);

  // Today's exchange rates, once a day, when anything is kept in another
  // currency. Only currency codes and a date leave the app.
  const foreign =
    !data || isDemo
      ? ""
      : [
          ...new Set([
            data.settings.currency,
            data.settings.second_currency,
            ...data.accounts.map((a) => a.currency),
            ...data.categories.map((c) => c.currency),
          ]),
        ]
          .filter((c) => c && c !== "USD")
          .sort()
          .join(" ");
  useEffect(() => {
    if (!foreign) return;
    void api
      .refreshFxRates({})
      .then((r) => {
        if (r.fetched + r.backfilled > 0) void qc.invalidateQueries({ queryKey: ["data"] });
      })
      .catch(() => undefined);
  }, [foreign, qc]);

  // On the first visit in a new year the budget goes on with December's amounts.
  // Without this, January would show them and refuse every change.
  const thisYear = data?.today.slice(0, 4) ?? "";
  const lastYear = String(Number(thisYear) - 1);
  const begin =
    !isDemo &&
    !!data &&
    !data.planLines.some((l) => l.month.startsWith(thisYear)) &&
    data.planLines.some((l) => l.month.startsWith(lastYear));
  useEffect(() => {
    if (!begin) return;
    void api
      .startNextYear({ year: Number(lastYear) })
      .then(() => qc.invalidateQueries({ queryKey: ["data"] }))
      .catch(() => undefined);
  }, [begin, lastYear, qc]);

  // New purchases when the app is opened or comes back to the front, at most
  // every ten minutes. Between visits a schedule asks.
  const lastBank = useRef(0);
  useEffect(() => {
    if (isDemo || !data) return;
    const ask = (): void => {
      if (document.visibilityState !== "visible" || Date.now() - lastBank.current < 600_000) return;
      lastBank.current = Date.now();
      void api
        .syncBank({})
        .then((r) => {
          if (r.added + r.updated + r.filed > 0) void qc.invalidateQueries({ queryKey: ["data"] });
          // Also when nothing is new: the page says when the banks were asked.
          if (r.connected) void qc.invalidateQueries({ queryKey: ["bank-accounts"] });
        })
        .catch(() => void qc.invalidateQueries({ queryKey: ["bank-accounts"] }));
    };
    ask();
    document.addEventListener("visibilitychange", ask);
    return () => document.removeEventListener("visibilitychange", ask);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qc, isDemo, data === undefined]);

  // A change made elsewhere through this same app (the Muse chat, a partner on
  // another phone) shows within two seconds. Only a short mark is asked for;
  // the data is read again when it moved. Slower after two quiet minutes,
  // and never while the app is hidden.
  const markRef = useRef("");
  markRef.current = data?.sync.mark ?? "";
  useEffect(() => {
    if (isDemo) return;
    let lastTouch = Date.now();
    let lastAsk = 0;
    let asking = false;
    const touched = (): void => {
      lastTouch = Date.now();
    };
    const timer = setInterval(() => {
      const now = Date.now();
      if (asking || markRef.current === "" || document.visibilityState !== "visible") return;
      if (now - lastAsk < (now - lastTouch < 120_000 ? 1_900 : 14_000)) return;
      if (qc.isFetching({ queryKey: ["data"] }) > 0) return;
      asking = true;
      lastAsk = now;
      const seen = markRef.current;
      void api
        .changeMark({})
        .then((r) => {
          if (r.mark !== seen && markRef.current === seen) void qc.invalidateQueries({ queryKey: ["data"] });
        })
        .catch(() => undefined)
        .finally(() => {
          asking = false;
        });
    }, 1_000);
    window.addEventListener("pointerdown", touched);
    window.addEventListener("keydown", touched);
    document.addEventListener("visibilitychange", touched);
    return () => {
      clearInterval(timer);
      window.removeEventListener("pointerdown", touched);
      window.removeEventListener("keydown", touched);
      document.removeEventListener("visibilitychange", touched);
    };
  }, [qc, isDemo]);

  const sync = useMemo<SyncInfo>(() => (data ? toSyncInfo(data.sync) : { pending: 0, failed: 0, items: [], status: "saved" }), [data]);

  // Keep draining while writes are pending (batch lane waits are handled
  // server-side; the client just asks again after a short pause).
  useEffect(() => {
    if (!data || sync.pending === 0 || sync.failed > 0) return;
    const t = setTimeout(() => {
      void api
        .drainWrites({})
        .then(() => qc.invalidateQueries({ queryKey: ["data"] }))
        .catch(() => undefined);
    }, 2000);
    return () => clearTimeout(t);
  }, [data, sync.pending, sync.failed, qc]);

  const monthValue = useMemo(
    () => ({ month: effectiveMonth, setMonth, today, demoAsOf: isDemo ? demoAsOf : null, setDemoAsOf }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [effectiveMonth, today, isDemo, demoAsOf],
  );

  if (!data) {
    if (dataQ.isError && cached) {
      // Show the last saved copy, clearly marked, with a way back.
      setMainCurrency(mainCurrencyOf(cached));
      const staleSync: SyncInfo = { pending: 0, failed: 0, items: [], status: "saved" };
      const staleMonth = { month: month || cached.today.slice(0, 7), setMonth, today: cached.today, demoAsOf: null, setDemoAsOf: () => {} };
      return (
        <DataContext value={cached}>
          <SyncContext value={staleSync}>
            <MonthContext value={staleMonth}>
              <div className="mx-auto w-full max-w-2xl px-5 pt-4">
                <p role="alert" className="rounded-lg bg-[var(--wash)] px-4 py-3 text-sm">
                  We couldn't load the latest numbers, so this is the last saved copy
                  {cached.savedAt ? ` from ${cached.savedAt.slice(0, 10)}` : ""}.{" "}
                  <button type="button" className="font-semibold underline" onClick={() => void dataQ.refetch()}>
                    Try again
                  </button>
                </p>
              </div>
              {children}
            </MonthContext>
          </SyncContext>
        </DataContext>
      );
    }
    if (dataQ.isError) {
      return (
        <div className="mx-auto w-full max-w-2xl px-5 pt-6">
          <p className="text-xl font-bold">Your budget didn't load</p>
          <p className="mt-2 text-[var(--ink-2)]">
            {dataQ.error instanceof Error ? dataQ.error.message : "Something went wrong while loading."}
          </p>
          <div className="mt-4">
            <Button look="main" onClick={() => void dataQ.refetch()}>
              Try again
            </Button>
          </div>
        </div>
      );
    }
    return (
      <div className="mx-auto w-full max-w-2xl px-5 pt-6" aria-busy="true">
        <p className="text-xl font-bold">Getting your budget…</p>
      </div>
    );
  }
  return (
    <DataContext value={data}>
      <SyncContext value={sync}>
        <MonthContext value={monthValue}>{children}</MonthContext>
      </SyncContext>
    </DataContext>
  );
}

/** The request failed without the app's own reason: a timeout, a busy platform, no network. */
export function noAnswer(e: unknown): boolean {
  const raw = e instanceof Error ? e.message : "";
  return (
    raw === "" ||
    // The platform's own list of what a request lacked: not for people.
    raw.startsWith("[") ||
    raw === "Something went wrong. Please try again." ||
    raw === "The app is busy right now. Please try again in a moment."
  );
}

/** Runs a server action, kicks off a data refresh in the background, and
 *  shows a toast with Undo when the change can be undone. The refresh is
 *  NOT awaited: the action already saved to the app's own copy, so the
 *  edit shows at once and the background refetch settles the sync pill
 *  when it lands.
 *
 *  Optimistic saves (C15): when the caller passes `optimistic`, that
 *  patch is applied to the shared data BEFORE the action runs — in the
 *  same tap, with no server wait — so the screen changes at once. If the
 *  action fails, the untouched copy is put back and the failure is
 *  announced with what actually happened (C48): the server's own
 *  sentence when it sent one, or a plain connection sentence when all
 *  that came back was the generic retry text — never just "something
 *  went wrong". `failText` names the change ("Groceries' amount") so
 *  the sentence says what didn't save and that the old value is back.
 *
 *  Demo mode (C47, extended by C93/C94, this test copy only): while
 *  the demo is on, a save with an optimistic patch is applied to this
 *  tab's copy of the data and that is the whole save — runDemoAct
 *  never calls the action, so nothing reaches the server, a sheet or
 *  a bank, the server's sign-in and write checks are untouched, and a
 *  reload fetches the untouched demo data again so every try-out
 *  resets. Undo works too (C94): the copy from before the change is
 *  kept with the toast, and tapping Undo puts it back. A change with
 *  no local patch keeps the honest demo refusal. */
export function useAct() {
  const qc = useQueryClient();
  const toast = useToast();
  return async <R extends object>(
    run: () => Promise<R>,
    opts: { toast?: string; undoToast?: string; optimistic?: (data: AppData) => AppData; failText?: string } = {},
  ): Promise<R | null> => {
    const cached = qc.getQueryData<AppData>(["data"]);
    const boot = qc.getQueryData<{ demo?: boolean }>(["bootstrap"]);
    if (boot?.demo === true || cached?.writerId === "demo") {
      const outcome = runDemoAct({
        data: cached,
        patch: opts.optimistic,
        apply: (d) => qc.setQueryData<AppData>(["data"], d),
        run,
      });
      if (outcome.status === "applied") {
        if (opts.undoToast) {
          // C126: an Undo always answers. Success says "Undone.";
          // a failure says so out loud — the message never just
          // closes while the change stays in place.
          toast(opts.undoToast, () => {
            try {
              outcome.undo();
              toast("Undone.");
            } catch {
              toast("That couldn't be undone — the change is still there.");
            }
          });
        } else if (opts.toast) toast(opts.toast);
        return {} as R;
      }
      toast("This is a demo with made-up numbers, so that change can't be tried here.");
      return null;
    }
    let before: AppData | undefined;
    if (opts.optimistic) {
      before = qc.getQueryData<AppData>(["data"]);
      if (before) qc.setQueryData<AppData>(["data"], opts.optimistic(before));
    }
    // What the log holds already, to tell afterwards whether this change got there.
    const known = new Set((cached?.actionLog ?? []).map((l) => l.actionId));
    const answer = async (): Promise<R> => {
      try {
        return await run();
      } catch (e) {
        if (!noAnswer(e)) throw e;
        // No answer is not a no: the change may have been saved all the same. Look before saying so.
        const label = opts.toast === "Undone." ? "Undid: " : (opts.toast ?? opts.undoToast);
        for (const wait of [1500, 4000]) {
          await new Promise((r) => setTimeout(r, wait));
          await qc.invalidateQueries({ queryKey: ["data"] });
          const now = qc.getQueryData<AppData>(["data"])?.actionLog ?? [];
          const fresh = now.filter((l) => !known.has(l.actionId) && l.action !== "refreshFxRates");
          // The log may word it otherwise; a single new line is this one.
          const mine = fresh.find((l) => !!label && l.summary.startsWith(label)) ?? (fresh.length === 1 ? fresh[0] : undefined);
          if (mine) return { ok: true, actionId: mine.actionId } as unknown as R;
        }
        throw e;
      }
    };
    let result: R;
    try {
      result = await answer();
    } catch (e) {
      if (before !== undefined) qc.setQueryData<AppData>(["data"], before);
      // Another change may have been made meanwhile: what the app holds is right.
      void qc.invalidateQueries({ queryKey: ["data"] });
      const raw = e instanceof Error ? e.message : "";
      const generic = noAnswer(e);
      const what = opts.failText ?? "That change";
      toast(
        generic
          ? `${what} didn't save — the app couldn't get an answer back, so the old value is in place. Check your connection and try again.`
          : `${what} didn't save: ${raw} The old value is back.`,
      );
      return null;
    }
    void qc.invalidateQueries({ queryKey: ["data"] });
    if (opts.toast || opts.undoToast) {
      // Taking something back is not itself offered to be taken back.
      const actionId = opts.toast === "Undone." ? undefined : (result as { actionId?: string }).actionId;
      toast(
        opts.undoToast ?? opts.toast ?? "Done.",
        actionId
          ? () => {
              // C126: the Undo answers either way — "Undone." once the
              // server has taken the change back, or the reason it
              // couldn't, with the change named as still in place.
              toast("Undoing…");
              void api
                .undo({ actionId })
                .then(() => {
                  void qc.invalidateQueries({ queryKey: ["data"] });
                  toast("Undone.");
                })
                .catch((e) => {
                  const raw = e instanceof Error ? e.message : "";
                  toast(raw ? `That couldn't be undone: ${raw}` : "That couldn't be undone — the change is still there.");
                });
            }
          : undefined,
      );
    }
    // Nudge the outbox; the batch lane drains on its own window.
    void api.drainWrites({}).catch(() => undefined);
    return result;
  };
}

/** The small sign in the menu: saved, saving, or what needs a look (U10). */
export function SavedSign({ compact = false, onOpen }: { compact?: boolean; onOpen: () => void }) {
  const { status, pending, failed } = useSync();
  const text =
    status === "saved" ? "Saved" : status === "saving" ? "Saving" : failed === 1 ? "1 change didn't save" : `${failed} changes didn't save`;
  const hint =
    status === "saved"
      ? "Every change has reached your sheet."
      : status === "saving"
        ? `${pending} ${pending === 1 ? "change is" : "changes are"} on the way to your sheet. You can close the app.`
        : "Open to try again.";
  return (
    <button
      type="button"
      onClick={onOpen}
      title={`${text}. ${hint}`}
      aria-label={`${text}. ${hint}`}
      className={`flex min-h-9 w-full items-center gap-2.5 rounded-control text-left hover:bg-surface-subtle ${compact ? "justify-center px-0" : "px-2.5"}`}
    >
      <span
        aria-hidden
        className={`size-2.5 shrink-0 rounded-full ${status === "saved" ? "bg-primary" : status === "saving" ? "animate-pulse bg-[var(--soon)] motion-reduce:animate-none" : "bg-error"}`}
      />
      {!compact && (
        <span role="status" className={`t-body-sm ${status === "attention" ? "font-semibold text-error" : "text-on-surface-muted"}`}>
          {text}
        </span>
      )}
    </button>
  );
}

/** The sync status line. It never says more than it knows. */
export function StatusLine() {
  const sync = useSync();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const failedWrites = sync.items.filter((w) => w.status === "failed");
  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex min-h-11 items-center gap-2 text-sm font-semibold text-[var(--ink-2)]"
      >
        <span
          aria-hidden
          className={`size-2.5 rounded-full ${sync.status === "saved" ? "bg-[var(--good)]" : sync.status === "saving" ? "bg-[var(--soon)]" : "bg-[var(--over)]"}`}
        />
        {sync.status === "saved" ? "Saved" : sync.status === "saving" ? `Saving (${sync.pending})` : "Needs attention"}
      </button>
      {open && (
        <div className="mt-1 border-t border-[var(--rule)] pt-2 pb-2">
          {sync.status === "saved" && <p className="text-sm text-[var(--ink-2)]">Every change has reached your sheet.</p>}
          {sync.status === "saving" && (
            <>
              <p className="text-sm text-[var(--ink-2)]">
                Changes are on their way to your sheet. They are saved here in the meantime, so you can close the app.
              </p>
              <Button
                className="mt-2"
                onClick={() => {
                  void api.drainWrites({}).then(() => qc.invalidateQueries({ queryKey: ["data"] }));
                }}
              >
                Send now
              </Button>
            </>
          )}
          {failedWrites.map((w) => (
            <div key={w.writeId} className="mt-2">
              <p className="text-sm">{w.label}</p>
              <p className="text-sm text-[var(--ink-2)]">{w.error}</p>
              <div className="mt-1 flex gap-2">
                <Button
                  onClick={() => {
                    void api.retryWrite({ writeId: w.writeId }).then(() => qc.invalidateQueries({ queryKey: ["data"] }));
                  }}
                >
                  Try again
                </Button>
                <Button
                  look="danger"
                  onClick={() => {
                    void api.discardWrite({ writeId: w.writeId }).then(() => qc.invalidateQueries({ queryKey: ["data"] }));
                  }}
                >
                  Discard the change
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
