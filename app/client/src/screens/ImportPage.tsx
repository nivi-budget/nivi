// Bring in a statement: choose or drop files, see what was read, check it
// against the balances printed on it, then bring it in. The file is not
// kept anywhere; only its rows, dates and balances are saved.
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "@space/server/actions";
import { useQueryClient } from "@tanstack/react-query";
import { CircleAlert, CircleCheck, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { accountFor, hintName } from "../account-hint";
import { type AppData, mainCurrencyOf, type ServerAccount } from "../adapter";
import { api } from "../api";
import { useAct, useData } from "../data";
import { PageHeader } from "../design";
import { FileDrop, readPdf } from "../file-drop";
import { formatMoneyCcy } from "../money";
import { MuseInstead } from "../muse-instead";
import { useNav } from "../nav";
import { patchAddAccount } from "../optimistic";
import { localDay, periodText, shortDate } from "../say";
import { CurrencySelect } from "../searchlist";
import { type BookedTxn, checkBalance, matchBooked, type ReadStatement, readStatementFile, type StatementRow } from "../statement";
import { AmountField, Button, parseAmountInput, Section, Switch, useToast } from "../ui";
import { ACCOUNT_KINDS, suggestNextName } from "./AccountForms";

const FIELDS = actionFields<typeof Actions>();

const ACCEPT =
  ".csv,.txt,.tsv,.xlsx,.xls,.ofx,.qfx,.pdf,text/csv,application/pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const isCardAccount = (a: ServerAccount): boolean => /credit/i.test(a.acctType);

/** Statements from one bank are named alike: "stmt-2026-11.pdf" and
 *  "stmt-2026-12.pdf". Last month's account is offered for this month. */
const nameKey = (name: string): string =>
  name
    .toLowerCase()
    .replace(/\.[a-z0-9]+$/, "")
    .replace(/[0-9]+|jan\w*|feb\w*|mar\w*|apr\w*|may|jun\w*|jul\w*|aug\w*|sep\w*|oct\w*|nov\w*|dec\w*/g, "")
    .replace(/[^a-z]+/g, " ")
    .trim();

/** A statement that is read, checked and waits for its button. */
interface Ready {
  count: number;
  account: string;
  run: () => Promise<boolean>;
}
interface Pending {
  id: number;
  file: File;
  accountId: string;
}

export function ImportPage() {
  const data = useData();
  const nav = useNav();
  const qc = useQueryClient();
  const toast = useToast();
  const [files, setFiles] = useState<Pending[]>([]);
  const [error, setError] = useState("");
  const [blocked, setBlocked] = useState<{ importId: string; edited: number } | null>(null);
  // With several statements one button adds them all, one after the other: a
  // purchase that stands in two of them is seen the second time.
  const waiting = useRef(new Map<number, Ready>());
  const [ready, setReady] = useState<{ id: number; count: number; account: string }[]>([]);
  const [running, setRunning] = useState("");
  const onReady = useCallback((id: number, r: Ready | null) => {
    if (r) waiting.current.set(id, r);
    else waiting.current.delete(id);
    const next = [...waiting.current].map(([key, x]) => ({ id: key, count: x.count, account: x.account }));
    setReady((now) => (JSON.stringify(now) === JSON.stringify(next) ? now : next));
  }, []);
  const addAll = async (): Promise<void> => {
    const ids = ready.map((x) => x.id);
    for (const [i, id] of ids.entries()) {
      setRunning(`Adding statement ${i + 1} of ${ids.length}…`);
      const one = waiting.current.get(id);
      if (one && !(await one.run())) break;
    }
    setRunning("");
  };
  const total = ready.reduce((n, x) => n + x.count, 0);
  const pastImports = useMemo(() => data.imports.filter((i) => i.status === "committed").slice(0, 5), [data]);

  const add = (list: File[]): void => {
    setError("");
    setFiles((now) => [
      ...now,
      ...list.map((file, i) => {
        const key = nameKey(file.name);
        const before = key.length > 2 ? data.imports.find((x) => x.status === "committed" && nameKey(x.fileName) === key) : undefined;
        const known = data.accounts.find((a) => a.active && a.accountId === before?.accountId);
        return { id: Date.now() + i, file, accountId: known?.accountId ?? "" };
      }),
    ]);
  };

  const undoImport = async (importId: string, force = false): Promise<boolean> => {
    try {
      const r = await api.undoImport({ importId, force });
      if (r.blocked) {
        setBlocked({ importId, edited: r.editedTxnIds.length });
        return false;
      }
      setBlocked(null);
      void qc.invalidateQueries({ queryKey: ["data"] });
      toast(`Import undone. ${r.count} ${r.count === 1 ? "purchase" : "purchases"} taken back out.`);
      return true;
    } catch (e) {
      toast(e instanceof Error ? e.message : "That import couldn't be undone.");
      return false;
    }
  };

  return (
    <>
      <PageHeader onBack={nav.back}>Bring in a statement</PageHeader>
      <div className="mt-4">
        <FileDrop
          label="Drop your statements here, or choose files"
          accept={ACCEPT}
          multiple
          hint="PDF, Excel, CSV, OFX or QFX, up to 8 MB each. Files are never kept."
          onFiles={add}
          onError={setError}
        />
        {files.length === 0 && (
          <div className="mt-3">
            <MuseInstead what="statements" />
          </div>
        )}
      </div>
      {error && (
        <p role="alert" className="t-body mt-3 text-error">
          {error}
        </p>
      )}

      {(ready.length > 1 || running) && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-card border border-primary bg-surface px-4 py-3">
          <div className="min-w-0 flex-1 basis-64">
            <p className="t-title text-on-surface">
              {ready.length > 0 ? `${ready.length} statements, ${total} transactions` : "Adding your statements"}
            </p>
            <p role="status" className="t-body-sm mt-1 text-on-surface-muted">
              {running || `Checked, for ${[...new Set(ready.map((x) => x.account))].join(", ")}. What needs a look first stays below.`}
            </p>
          </div>
          <Button look="main" disabled={running !== ""} onClick={() => void addAll()}>
            Add all {total} transactions
          </Button>
        </div>
      )}
      {files.map((p) => (
        <FileCard
          key={p.id}
          pending={p}
          onReady={onReady}
          onUndo={undoImport}
          onAccount={(accountId) => setFiles((now) => now.map((x) => (x.id === p.id ? { ...x, accountId } : x)))}
          onRemove={() => setFiles((now) => now.filter((x) => x.id !== p.id))}
        />
      ))}

      {blocked && (
        <Section title="Some of those purchases changed">
          <p className="t-body text-on-surface">
            {blocked.edited} of the purchases from that import {blocked.edited === 1 ? "has" : "have"} been edited since. Undoing takes{" "}
            {blocked.edited === 1 ? "it" : "them"} out too.
          </p>
          <div className="flex flex-wrap gap-3">
            <Button look="danger" onClick={() => void undoImport(blocked.importId, true)}>
              Undo anyway
            </Button>
            <Button onClick={() => setBlocked(null)}>Keep the import</Button>
          </div>
        </Section>
      )}

      {pastImports.length > 0 && (
        <Section title="Earlier statements">
          <ul className="flex flex-col divide-y divide-outline-variant">
            {pastImports.map((i) => (
              <li key={i.importId} className="flex min-h-12 items-center justify-between gap-3 py-2">
                <span className="t-body min-w-0 text-on-surface">
                  <span className="block truncate">{i.fileName}</span>
                  <span className="t-body-sm block text-on-surface-muted">
                    {data.accounts.find((a) => a.accountId === i.accountId)?.name ?? "Account"} · {i.rowCount} rows ·{" "}
                    {shortDate(localDay(i.createdAt))}
                  </span>
                </span>
                <Button look="danger" onClick={() => void undoImport(i.importId)}>
                  Undo
                </Button>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </>
  );
}

const bookedOf = (data: ReturnType<typeof useData>, accountId: string): BookedTxn[] =>
  data.transactions
    .filter((t) => t.accountId === accountId && !t.isSplitChild && !t.deletedAt)
    .map((t) => ({
      txnId: t.txnId,
      date: t.date,
      amountCents: Math.round(t.amount * 100),
      text: `${t.merchant}\n${t.description}`,
    }));

interface Row extends StatementRow {
  bookedId: string;
  take: boolean;
}

function FileCard({
  pending,
  onReady,
  onAccount,
  onRemove,
  onUndo,
}: {
  pending: Pending;
  onReady: (id: number, ready: Ready | null) => void;
  onAccount: (id: string) => void;
  onRemove: () => void;
  onUndo: (importId: string) => Promise<boolean>;
}) {
  const data = useData();
  const qc = useQueryClient();
  const act = useAct();
  const nav = useNav();
  const { file, accountId } = pending;
  const account = data.accounts.find((a) => a.accountId === accountId);
  const [read, setRead] = useState<ReadStatement | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [password, setPassword] = useState("");
  const [tried, setTried] = useState("");
  const [openingText, setOpeningText] = useState("");
  const [closingText, setClosingText] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [editBalances, setEditBalances] = useState(false);
  // How the account was found, so that a wrong guess is easy to see.
  const [foundBy, setFoundBy] = useState("");
  const [done, setDone] = useState<{ importId: string; committed: number; needsReview: number } | { balance: true } | null>(null);

  const isCard = account ? isCardAccount(account) : false;
  const country = account?.country || data.settings.country || "";
  const dayFirst = country !== "" && !/^(us|usa|united[ -]states)$/i.test(country);
  const currency = account?.currency ?? "";
  const show = (cents: number): string => `${cents < 0 ? "\u2212" : ""}${formatMoneyCcy(Math.abs(cents), currency, { cents: true })}`;

  useEffect(() => {
    let stop = false;
    setBusy(true);
    setError("");
    setDone(null);
    void (async () => {
      try {
        const got = await readStatementFile(
          new Uint8Array(await file.arrayBuffer()),
          { today: data.today, isCard, dayFirst, password: tried || undefined, open: !account },
          readPdf,
        );
        if (stop) return;
        if (!account) {
          // The digits on the statement say which account it is.
          const id = accountFor(got.about, data.accounts);
          if (id) {
            setFoundBy(got.about.last4);
            onAccount(id);
            return;
          }
          setRead(got);
          setRows([]);
          return;
        }
        const flip = got.signsOpen && account.flipSigns;
        const list = got.rows.map((r) => (flip ? { ...r, amountCents: -r.amountCents } : r));
        const booked = matchBooked(list, bookedOf(data, account.accountId));
        setRead(got);
        setRows(list.map((r, i) => ({ ...r, bookedId: booked[i]!, take: !booked[i] })));
        setOpeningText(got.openingCents === null ? "" : (got.openingCents / 100).toFixed(2));
        setClosingText(got.closingCents === null ? "" : (got.closingCents / 100).toFixed(2));
      } catch (e) {
        if (!stop) {
          setRead(null);
          setError(e instanceof Error ? e.message : "That file couldn't be read. Try downloading it again from the bank.");
        }
      } finally {
        if (!stop) setBusy(false);
      }
    })();
    return () => {
      stop = true;
    };
    // Read again only for another file, account or password: a refresh of the
    // data must not throw away what the person has ticked.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file, account?.accountId, tried]);

  // An account added for one statement is the account of its other months too.
  const found = !account && read ? accountFor(read.about, data.accounts) : "";
  useEffect(() => {
    if (!found || !read) return;
    setFoundBy(read.about.last4);
    onAccount(found);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [found]);
  // What came in meanwhile, from another statement or the bank, isn't added again.
  useEffect(() => {
    if (!account || done) return;
    setRows((now) => {
      if (now.length === 0) return now;
      const booked = matchBooked(now, bookedOf(data, account.accountId));
      return now.some((r, i) => booked[i] && !r.bookedId)
        ? now.map((r, i) => (booked[i] && !r.bookedId ? { ...r, bookedId: booked[i]!, take: false } : r))
        : now;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.transactions]);

  const opening = openingText.trim() === "" ? null : parseAmountInput(openingText);
  const closing = closingText.trim() === "" ? null : parseAmountInput(closingText);
  const check = checkBalance(rows, opening, closing, isCard);
  const taking = rows.filter((r) => r.take);
  const here = rows.filter((r) => r.bookedId !== "").length;
  const unsure = rows.filter((r) => r.unsure).length;
  const out = taking.filter((r) => r.amountCents > 0).reduce((s, r) => s + r.amountCents, 0);
  const into = -taking.filter((r) => r.amountCents < 0).reduce((s, r) => s + r.amountCents, 0);
  const periodEnd = read?.periodEnd ?? "";
  const change = (i: number, patch: Partial<Row>): void => setRows((now) => now.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  const flipAll = async (): Promise<void> => {
    if (!account) return;
    setRows((now) => now.map((r) => ({ ...r, amountCents: -r.amountCents })));
    if (read?.signsOpen) {
      const next = !account.flipSigns;
      await act(() => api.setFlipSigns({ accountId: account.accountId, flip: next }), {
        toast: "Turned around, and remembered for this account.",
        optimistic: (d) => ({ ...d, accounts: d.accounts.map((a) => (a.accountId === account.accountId ? { ...a, flipSigns: next } : a)) }),
      });
    }
  };

  const commit = async (): Promise<boolean> => {
    if (!account || !read) return false;
    // What another statement or the bank brought a moment ago is not added again.
    // Asked for here, not left to the page: on a slow phone it is still behind,
    // and a statement chosen twice went in twice (E61).
    await qc.refetchQueries({ queryKey: ["data"] });
    const latest = qc.getQueryData<AppData>(["data"]) ?? data;
    const booked = matchBooked(rows, bookedOf(latest, account.accountId));
    const fresh = rows.map((x, i) => (booked[i] && !x.bookedId ? { ...x, bookedId: booked[i]!, take: false } : x));
    setRows(fresh);
    if (!fresh.some((x) => x.take)) return true;
    const r = await act(() =>
      api.commitImport({
        accountId: account.accountId,
        fileName: file.name,
        periodStart: read.periodStart,
        periodEnd: read.periodEnd,
        openingBalanceCents: opening,
        closingBalanceCents: closing,
        closingDate: closing === null ? "" : read.periodEnd > data.today ? data.today : read.periodEnd,
        monthEnds: check.result === "match" ? (read.monthEnds ?? []).filter((x) => x.date <= data.today) : [],
        rows: fresh.map((x) => ({ date: x.date, description: x.description, amountCents: x.amountCents, skip: !x.take })),
      }),
    );
    if (r) setDone({ importId: r.importId, committed: r.committed, needsReview: r.needsReview });
    return r !== null;
  };
  const balanceOnly = async (): Promise<void> => {
    if (!account || closing === null) return;
    const r = await act(
      () =>
        api.updateAccountBalance({
          accountId: account.accountId,
          cents: closing,
          asOf: periodEnd && periodEnd <= data.today ? periodEnd : data.today,
          note: "From a statement",
        }),
      { toast: "Balance saved. No purchases were added." },
    );
    if (r) setDone({ balance: true });
  };

  const isReady = account !== undefined && read !== null && !busy && !done && taking.length > 0 && rows.length <= 2000;
  // Only what was checked: without balances nothing says that the rows are right.
  const sound = isReady && check.result === "match" && unsure === 0;
  useEffect(() => {
    onReady(pending.id, sound ? { count: taking.length, account: account?.name ?? "", run: commit } : null);
  });
  useEffect(() => () => onReady(pending.id, null), [onReady, pending.id]);

  const ordered = rows.map((r, i) => ({ r, i })).sort((a, b) => Number(b.r.unsure) - Number(a.r.unsure));
  const problem = read ? PROBLEMS[read.problem] : undefined;

  return (
    <Section
      title={file.name}
      action={
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Close ${file.name}`}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-control text-on-surface-muted hover:bg-surface-subtle"
        >
          <X size={18} aria-hidden />
        </button>
      }
    >
      {!done && (
        <label className="flex max-w-sm flex-col gap-1">
          <span className="t-label text-on-surface">Which account is this?</span>
          <select
            value={accountId}
            onChange={(e) => {
              setFoundBy("");
              onAccount(e.target.value);
            }}
            className="t-body min-h-11 rounded-control border border-outline bg-surface px-3 text-on-surface"
          >
            <option value="">Choose the account</option>
            {data.accounts
              .filter((a) => a.active)
              .map((a) => (
                <option key={a.accountId} value={a.accountId}>
                  {a.name}
                  {a.last4 ? ` (${a.last4})` : ""}
                </option>
              ))}
          </select>
          {account && foundBy && (
            <span className="t-body-sm text-on-surface-muted">Found by the last digits on the statement, {foundBy}.</span>
          )}
          {account && read && account.last4 && read.about.last4 && account.last4 !== read.about.last4 && (
            <span className="t-body-sm text-error">
              The statement is for an account ending in {read.about.last4}, this one ends in {account.last4}.
            </span>
          )}
        </label>
      )}
      {busy && (
        <p role="status" className="t-body text-on-surface-muted">
          Reading it…
        </p>
      )}
      {error && (
        <p role="alert" className="t-body text-error">
          {error}
        </p>
      )}

      {read && !busy && !done && (read.problem === "password" || read.problem === "wrong-password") && (
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            setTried(password);
            setPassword("");
          }}
        >
          <label className="flex flex-col gap-1">
            <span className="t-label text-on-surface">
              {read.problem === "password" ? "This PDF needs its password" : "That password didn't open it"}
            </span>
            <input
              {...FIELDS.readPdf.password}
              type="password"
              autoComplete="off"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="t-body min-h-11 rounded-control border border-outline bg-surface px-3 text-on-surface"
            />
          </label>
          <Button look="main" type="submit" disabled={!password}>
            Open it
          </Button>
          <p className="t-body-sm w-full text-on-surface-muted">Used once to open the file. It is never saved.</p>
        </form>
      )}
      {read && !busy && !done && problem && (
        <p role="alert" className="t-body rounded-control bg-warning-container px-3 py-2 text-on-warning-container">
          {problem}
        </p>
      )}

      {!account && read && !busy && !done && !read.problem && <NewAccount id={pending.id} read={read} onAdded={onAccount} />}

      {account && read && !busy && !done && read.rows.length > 0 && (
        <>
          <p className="t-body text-on-surface">
            {rows.length} transactions{read.periodStart ? `, ${periodText(read.periodStart, read.periodEnd, data.today)}` : ""}.{" "}
            {taking.length} to add{here > 0 ? `, ${here} already here` : ""}
            {unsure > 0 ? `, ${unsure} to look at` : ""}.{" "}
            <span className="num text-on-surface-muted">
              {show(out)} out, {show(into)} in.
            </span>
          </p>
          <div
            className={`flex items-start gap-2 rounded-control px-3 py-2 ${check.result === "match" ? "bg-primary-container text-on-primary-container" : "bg-warning-container text-on-warning-container"}`}
            role="status"
          >
            {check.result === "match" ? (
              <CircleCheck size={18} aria-hidden className="mt-0.5 shrink-0" />
            ) : (
              <CircleAlert size={18} aria-hidden className="mt-0.5 shrink-0" />
            )}
            <p className="t-body-sm num">
              {check.result === "match"
                ? `The balance matches: ${show(opening!)} plus and minus every row is ${show(closing!)}, as printed.`
                : check.result === "off"
                  ? `Off by ${show(Math.abs(check.offCents))}. The rows lead to ${show(check.computedCents!)}, but the statement says ${show(closing!)}. A row may be missing or the wrong way round.`
                  : "No opening and closing balance to check against. Look through the rows before you bring them in."}
              {(read.gaps ?? []).map(
                (g) => ` Nothing is here between ${shortDate(g.after)} and ${shortDate(g.before)}: a month may be missing.`,
              )}
              {read.skipped > 0 ? ` ${read.skipped} ${read.skipped === 1 ? "line" : "lines"} could not be read.` : ""}
            </p>
          </div>
          {editBalances || check.result === "off" ? (
            <div className="grid max-w-md grid-cols-2 gap-3">
              <AmountField
                id={`open-${pending.id}`}
                label={isCard ? "Owed at the start" : "Balance at the start"}
                value={openingText}
                onChange={setOpeningText}
                currency={currency}
              />
              <AmountField
                id={`close-${pending.id}`}
                label={isCard ? "Owed at the end" : "Balance at the end"}
                value={closingText}
                onChange={setClosingText}
                currency={currency}
              />
            </div>
          ) : (
            <button type="button" onClick={() => setEditBalances(true)} className="t-label self-start text-primary hover:underline">
              {check.result === "none" ? "Type the balances from the statement" : "Change the balances"}
            </button>
          )}

          <ul className="flex flex-col divide-y divide-outline-variant">
            {(showAll ? ordered : ordered.slice(0, 8)).map(({ r, i }) => (
              <li key={i} className={`flex items-center gap-3 py-2 ${r.take ? "" : "opacity-60"}`}>
                <input
                  type="checkbox"
                  checked={r.take}
                  onChange={(e) => change(i, { take: e.target.checked })}
                  aria-label={`Bring in ${r.description}`}
                  className="h-5 w-5 shrink-0 accent-[var(--color-primary)]"
                />
                <span className="min-w-0 flex-1">
                  <span className="t-body block truncate text-on-surface" title={r.description}>
                    {r.description}
                  </span>
                  <span className="t-body-sm block text-on-surface-muted">
                    {shortDate(r.date)}
                    {r.bookedId ? " · already here" : ""}
                    {r.unsure ? " · please check" : ""}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => change(i, { amountCents: -r.amountCents, unsure: false })}
                  title="Switch between money out and money in"
                  aria-label={`${r.amountCents > 0 ? "Money out" : "Money in"}, ${show(Math.abs(r.amountCents))}. Switch it.`}
                  className="shrink-0 rounded-control px-2 py-1 text-right hover:bg-surface-subtle"
                >
                  <span className={`num t-body block font-semibold ${r.amountCents < 0 ? "text-primary" : "text-on-surface"}`}>
                    {r.amountCents < 0 ? "+" : ""}
                    {show(Math.abs(r.amountCents))}
                  </span>
                  <span className="t-body-sm block text-on-surface-muted">{r.amountCents < 0 ? "in" : "out"}</span>
                </button>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            {rows.length > 8 && (
              <button type="button" onClick={() => setShowAll(!showAll)} className="t-label text-primary hover:underline">
                {showAll ? "Show fewer" : `Show all ${rows.length}`}
              </button>
            )}
            {check.result !== "match" && (
              <button type="button" onClick={() => void flipAll()} className="t-label text-primary hover:underline">
                In and out are the wrong way round
              </button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button look="main" disabled={taking.length === 0 || rows.length > 2000} onClick={() => void commit()}>
              Add {taking.length === rows.length && rows.length > 1 ? "all " : ""}
              {taking.length}
              {taking.length < rows.length ? ` of ${rows.length}` : ""} {rows.length === 1 ? "transaction" : "transactions"}
              {check.result === "off" ? " anyway" : ""}
            </Button>
            {closing !== null && <Button onClick={() => void balanceOnly()}>Use only the closing balance</Button>}
          </div>
          {rows.length > 2000 && (
            <p className="t-body-sm text-error">That is more than 2,000 rows. Download the statement in shorter periods.</p>
          )}
        </>
      )}
      {account && read && !busy && !done && read.rows.length === 0 && closing !== null && (
        <Button onClick={() => void balanceOnly()}>Use the closing balance, {show(closing)}</Button>
      )}

      {done && "balance" in done && <p className="t-body text-on-surface">The closing balance is saved for {account?.name}.</p>}
      {done && "importId" in done && (
        <>
          <p className="t-body text-on-surface">
            Added {done.committed} {done.committed === 1 ? "transaction" : "transactions"} to {account?.name}.
            {done.needsReview > 0 ? ` ${done.needsReview} still ${done.needsReview === 1 ? "needs" : "need"} a category.` : ""}
          </p>
          <div className="flex flex-wrap gap-3">
            {done.needsReview > 0 && (
              <Button look="main" onClick={() => nav.go({ page: "review" })}>
                Review them
              </Button>
            )}
            <Button
              look="danger"
              onClick={() =>
                void onUndo(done.importId).then((ok) => {
                  if (ok) setDone(null);
                })
              }
            >
              Undo this import
            </Button>
          </div>
        </>
      )}
    </Section>
  );
}

/** A statement of an account the app doesn't have: add it with what the statement
 *  says. Nothing is added before the button is pressed. */
function NewAccount({ id, read, onAdded }: { id: number; read: ReadStatement; onAdded: (accountId: string) => void }) {
  const data = useData();
  const act = useAct();
  const h = read.about;
  const main = mainCurrencyOf(data);
  const [name, setName] = useState(() =>
    suggestNextName(
      data.accounts.filter((a) => a.active).map((a) => a.name),
      hintName(h),
    ),
  );
  const [kindValue, setKindValue] = useState<string>(h.kind || "bank");
  const [currency, setCurrency] = useState(h.currency || (h.dollars && !["USD", "CAD", "AUD"].includes(main) ? "USD" : main));
  const [balance, setBalance] = useState(read.closingCents === null ? "" : (read.closingCents / 100).toFixed(2));
  const [pick, setPick] = useState<boolean | null>(null);
  const [error, setError] = useState("");
  const kind = ACCOUNT_KINDS.find((k) => k.value === kindValue) ?? ACCOUNT_KINDS[0];
  const inBudget = pick ?? ["bank", "card"].includes(kind.value);
  const owed = kind.kind === "debt";
  const day = read.periodEnd && read.periodEnd <= data.today ? read.periodEnd : data.today;
  const cls = "t-body min-h-11 w-full rounded-control border border-outline bg-surface px-3 text-on-surface";

  const add = async (): Promise<void> => {
    const cents = parseAmountInput(balance);
    if (!name.trim()) return setError("Give it a name.");
    if (cents === null) return setError(owed ? "Enter what is owed on the statement." : "Enter the closing balance on the statement.");
    setError("");
    const args = {
      name: name.trim(),
      kind: kind.kind,
      acctType: kind.acctType,
      country: "",
      currency,
      cents,
      asOf: day,
      owner: "",
      sharePct: null,
      loanLinkId: "",
      paidCents: null,
      paidDate: "",
      note: "",
      showInBudget: inBudget,
      isDebt: owed,
      institution: h.bank,
      last4: h.last4,
    };
    const r = await act(() => api.createManualAccount(args), {
      optimistic: (d) => patchAddAccount(d, args),
      toast: `${args.name} added.`,
    });
    if (r?.accountId) onAdded(r.accountId);
    else if (r) setAdded(args.name);
  };
  // The made-up household answers without an id: find it by its name.
  const [added, setAdded] = useState("");
  const local = added ? data.accounts.find((a) => a.active && a.name === added)?.accountId : undefined;
  useEffect(() => {
    if (local) onAdded(local);
  }, [local, onAdded]);

  return (
    <div className="flex flex-col gap-4 rounded-card border border-outline-variant p-4">
      <div>
        <p className="t-title text-on-surface">Not one of your accounts yet?</p>
        <p className="t-body mt-1 text-on-surface-muted">
          {read.rows.length > 0 ? `This statement has ${read.rows.length} transactions` : "This statement has a balance"}
          {read.periodStart ? `, ${periodText(read.periodStart, read.periodEnd, data.today)}` : ""}.{" "}
          {h.bank || h.last4 || h.kind
            ? "This is what it says about the account. Check it, then add it."
            : "It doesn't say whose account it is."}
        </p>
      </div>
      <div className="grid gap-3 min-[560px]:grid-cols-2">
        <label className="flex flex-col gap-1">
          <span className="t-label text-on-surface">Name</span>
          <input {...FIELDS.createManualAccount.name} value={name} onChange={(e) => setName(e.target.value)} className={cls} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="t-label text-on-surface">Kind</span>
          <select value={kind.value} onChange={(e) => setKindValue(e.target.value)} className={cls}>
            {ACCOUNT_KINDS.filter((k) => k.value !== "cash").map((k) => (
              <option key={k.value} value={k.value}>
                {k.label}
              </option>
            ))}
          </select>
        </label>
        <div className="flex flex-col gap-1">
          <span className="t-label text-on-surface">Currency</span>
          <CurrencySelect label="Currency" value={currency} onChange={setCurrency} />
        </div>
        <AmountField
          id={`new-${id}`}
          label={`${owed ? "Owed" : "Balance"} on ${shortDate(day)}`}
          value={balance}
          onChange={setBalance}
          currency={currency}
        />
      </div>
      <div className="flex items-center justify-between gap-4">
        <p className="t-body text-on-surface">
          Count in the budget
          <span className="t-body-sm block text-on-surface-muted">It counts in net worth either way.</span>
        </p>
        <Switch label="Count in the budget" checked={inBudget} onChange={setPick} />
      </div>
      {error && (
        <p role="alert" className="t-body text-error">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button look="main" onClick={() => void add()}>
          Add this account
        </Button>
        <span className="t-body-sm text-on-surface-muted">Its purchases come next. Only the last four digits are kept.</span>
      </div>
    </div>
  );
}

const PROBLEMS: Partial<Record<ReadStatement["problem"], string>> = {
  scanned: "This one is a picture, with no text to read. Attach the same file in the Muse chat and say which account it belongs to.",
  "old-excel": "This is the old Excel format. Open it and save it as .xlsx, or download the CSV or PDF from the bank.",
  "no-rows": "No purchases were found in this file. If the statement has some, attach it in the Muse chat instead.",
  "not-a-statement": "This doesn't look like a statement: no column with dates and amounts was found.",
};
