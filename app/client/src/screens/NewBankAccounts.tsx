// Accounts a connected bank reports for the first time. Nothing of them counts
// until somebody says what each one is.

import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "@space/server/actions";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronRight } from "lucide-react";
import { useMemo, useState } from "react";
import { type HandAccount, handAccounts, likelySame } from "../accountorigin";
import { accountGroupOf, balanceAsOfDate, isDebtAccount, mainCurrencyOf, type ServerAccount } from "../adapter";
import { api } from "../api";
import { useAct, useData, useMonth } from "../data";
import { formatMoneyCcy, toCents } from "../money";
import { wantsSignIn } from "../notices";
import { whenText } from "../say";
import { Button, Section, Sheet } from "../ui";

const FIELDS = actionFields<typeof Actions>();

const KIND = {
  bank: "Bank account",
  card: "Card",
  investment: "Investment",
  retirement: "Retirement",
  loan: "Loan",
  other: "Account",
} as const;

type Found = Awaited<ReturnType<typeof api.getNewBankAccounts>>["accounts"][number];
export const useBankAccounts = () => useQuery({ queryKey: ["bank-accounts"], queryFn: () => api.getNewBankAccounts({}) });

/** The accounts kept by hand it could be, the likeliest one, and why. */
function useSame(found: Found): { hands: HandAccount[]; likely: ReturnType<typeof likelySame> } {
  const data = useData();
  return useMemo(() => {
    const groups = new Map(data.accounts.map((a) => [a.accountId, accountGroupOf(a) as string]));
    const hands = handAccounts(found, data.accounts, (id) => groups.get(id) ?? "", mainCurrencyOf(data));
    return { hands, likely: likelySame(found, hands) };
  }, [data, found]);
}

export function NewBankAccounts() {
  const q = useBankAccounts();
  const list = q.data?.accounts ?? [];
  return (
    <>
      {q.data?.trouble && <BankTrouble why={q.data.trouble.why} accounts={q.data.trouble.accounts} />}
      {list.length > 0 && <Waiting list={list} />}
    </>
  );
}

/** Says which accounts stand still, so nobody trusts an old balance. */
function BankTrouble({ why, accounts }: { why: string; accounts: string[] }) {
  const signIn = wantsSignIn(why);
  return (
    <Section title={signIn ? "A bank wants you to sign in again" : "A bank didn't answer"}>
      <p className="t-body text-on-surface">
        {accounts.length > 0 ? `Not up to date: ${accounts.join(", ")}. ` : ""}
        {signIn
          ? 'Tell Muse in the chat: "Reconnect my bank". New purchases then come in by themselves.'
          : "The app asks again by itself. If this stays, check the bank in Muse, under Connections."}
      </p>
      {!signIn && <p className="t-body-sm mt-1 text-on-surface-muted">Reason: {why}</p>}
    </Section>
  );
}

function Waiting({ list }: { list: Found[] }) {
  // One form at a time: twelve open ones pushed the net worth itself far down the page.
  const [openId, setOpenId] = useState(list.length === 1 ? (list[0]?.id ?? "") : "");
  return (
    <Section title={list.length === 1 ? "A new account from your bank" : `${list.length} new accounts from your bank`}>
      <p className="t-body text-on-surface-muted">
        Muse found {list.length === 1 ? "it" : "them"} in the banks you connected. Nothing here counts until you say what it is. The last 30
        days then come in at once.
      </p>
      <ul className="flex flex-col divide-y divide-outline-variant">
        {list.map((a) => (
          <NewAccount key={a.id} account={a} open={openId === a.id} onToggle={() => setOpenId(openId === a.id ? "" : a.id)} />
        ))}
      </ul>
    </Section>
  );
}

function NewAccount({ account, open, onToggle }: { account: Found; open: boolean; onToggle: () => void }) {
  const data = useData();
  const act = useAct();
  const qc = useQueryClient();
  const { hands, likely } = useSame(account);
  const [name, setName] = useState(account.name);
  // Until somebody chooses, the likely answer stands.
  const [choice, setChoice] = useState<"new" | "same" | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);
  const [busy, setBusy] = useState(false);
  const what = choice ?? (likely ? "same" : "new");
  const same = picked ?? likely?.accountId ?? "";
  const target = data.accounts.find((a) => a.accountId === same);
  const likelyName = data.accounts.find((a) => a.accountId === likely?.accountId)?.name;
  const answer = async (how: "add" | "ignore"): Promise<void> => {
    setBusy(true);
    const r = await act(() => api.answerBankAccount({ bankId: account.id, choice: how, accountId: "", name }), {
      toast: how === "ignore" ? "Left out. The budget won't ask about it again." : "Added. Its last 30 days are here.",
    });
    if (r) await qc.invalidateQueries({ queryKey: ["bank-accounts"] });
    setBusy(false);
  };
  const radio = "flex min-h-11 items-start gap-3 py-2";
  return (
    <li className="flex flex-col py-1">
      <button type="button" aria-expanded={open} onClick={onToggle} className="flex min-h-14 w-full items-center gap-3 py-2 text-left">
        <span className="t-body min-w-0 flex-1 text-on-surface">
          <b>{account.name}</b>
          {account.mask ? ` (${account.mask})` : ""}
          <span className="t-body-sm block text-on-surface-muted">
            {KIND[account.kind]}
            {likelyName ? ` · looks like your ${likelyName}` : ""}
          </span>
        </span>
        {account.currentCents !== null && (
          <span className="num t-body text-on-surface">{formatMoneyCcy(account.currentCents, account.currency)}</span>
        )}
        {open ? (
          <ChevronDown size={18} aria-hidden className="shrink-0 text-on-surface-muted" />
        ) : (
          <ChevronRight size={18} aria-hidden className="shrink-0 text-on-surface-muted" />
        )}
      </button>
      {open && (
        <div className="flex flex-col gap-3 pb-3">
          {hands.length > 0 && (
            <fieldset className="flex flex-col">
              <legend className="t-label text-on-surface">What is it?</legend>
              <label className={radio}>
                <input
                  type="radio"
                  name={`what-${account.id}`}
                  checked={what === "same"}
                  onChange={() => setChoice("same")}
                  className="mt-0.5 size-5 shrink-0"
                />
                <span className="t-body text-on-surface">
                  An account I added by hand
                  <span className="t-body-sm block text-on-surface-muted">The two become one, and the bank keeps it up to date.</span>
                </span>
              </label>
              <label className={radio}>
                <input
                  type="radio"
                  name={`what-${account.id}`}
                  checked={what === "new"}
                  onChange={() => setChoice("new")}
                  className="mt-0.5 size-5 shrink-0"
                />
                <span className="t-body text-on-surface">
                  A new account
                  <span className="t-body-sm block text-on-surface-muted">It isn't in the budget yet.</span>
                </span>
              </label>
            </fieldset>
          )}
          {what === "same" ? (
            <label className="flex flex-col gap-1 min-[600px]:max-w-md">
              <span className="t-label text-on-surface">Which of your accounts?</span>
              <select
                value={same}
                onChange={(e) => setPicked(e.target.value)}
                className="t-body min-h-11 rounded-control border border-outline bg-surface px-3 text-on-surface"
              >
                <option value="">Choose the account</option>
                {hands.map((h) => (
                  <option key={h.accountId} value={h.accountId}>
                    {h.name}
                    {h.accountId === likely?.accountId ? " (likely)" : ""}
                  </option>
                ))}
              </select>
              {likely && same === likely.accountId && (
                <span className="t-body-sm text-on-surface-muted">Suggested because it has {likely.why}.</span>
              )}
            </label>
          ) : (
            <label className="flex flex-col gap-1 min-[600px]:max-w-md">
              <span className="t-label text-on-surface">What should Nivi call it?</span>
              <input
                {...FIELDS.answerBankAccount.name}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="t-body min-h-11 rounded-control border border-outline bg-surface px-3 text-on-surface"
              />
            </label>
          )}
          <span className="flex flex-wrap gap-3">
            {what === "same" ? (
              <Button look="main" disabled={busy || !target} onClick={() => setJoining(true)}>
                Join them
              </Button>
            ) : (
              <Button look="main" disabled={busy || !name.trim()} onClick={() => void answer("add")}>
                {busy ? "Bringing it in…" : "Add it"}
              </Button>
            )}
            <Button disabled={busy} onClick={() => void answer("ignore")}>
              Leave it out
            </Button>
          </span>
        </div>
      )}
      {target && <JoinSheet found={account} account={target} open={joining} onClose={() => setJoining(false)} />}
    </li>
  );
}

/** Asked before an account kept by hand goes over to the bank: what changes, what
 *  stays, and that there is no button back. */
function JoinSheet({ found, account, open, onClose }: { found: Found; account: ServerAccount; open: boolean; onClose: () => void }) {
  const data = useData();
  const { today } = useMonth();
  const act = useAct();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const money = (cents: number): string =>
    formatMoneyCcy(isDebtAccount(account) ? -Math.abs(cents) : cents, account.currency || mainCurrencyOf(data), { cents: true });
  const since = balanceAsOfDate(account);
  const join = async (): Promise<void> => {
    setBusy(true);
    const r = await act(() => api.answerBankAccount({ bankId: found.id, choice: "link", accountId: account.accountId, name: "" }), {
      toast: `${account.name} now updates from your bank.`,
    });
    if (r) {
      onClose();
      await qc.invalidateQueries({ queryKey: ["bank-accounts"] });
    }
    setBusy(false);
  };
  return (
    <Sheet title={`Let the bank update ${account.name}?`} open={open} onClose={onClose}>
      <p className="t-body text-on-surface">
        {found.name}
        {found.mask ? ` (${found.mask})` : ""} and {account.name} become one account.
      </p>
      <dl className="mt-3 flex flex-col divide-y divide-outline-variant">
        <div className="flex min-h-11 items-center justify-between gap-3">
          <dt className="t-body text-on-surface-muted">Now, by hand{since ? ` (${whenText(since, today)})` : ""}</dt>
          <dd className="t-body num text-on-surface">
            {account.currentBalance === null ? "No balance" : money(toCents(account.currentBalance))}
          </dd>
        </div>
        <div className="flex min-h-11 items-center justify-between gap-3">
          <dt className="t-body text-on-surface-muted">From your bank</dt>
          <dd className="t-body num text-on-surface">{found.currentCents === null ? "Not said" : money(found.currentCents)}</dd>
        </div>
      </dl>
      <ul className="t-body mt-3 flex list-disc flex-col gap-1 pl-5 text-on-surface">
        <li>Its balance and purchases come in by themselves from now on.</li>
        <li>Its name, purchases and balance history stay.</li>
        <li>Purchases that are here already are recognized, not added twice.</li>
        <li>There is no button to turn this back.</li>
      </ul>
      <span className="mt-4 flex flex-wrap gap-3">
        <Button look="main" disabled={busy} onClick={() => void join()}>
          {busy ? "Joining…" : "Yes, join them"}
        </Button>
        <Button disabled={busy} onClick={onClose}>
          Not now
        </Button>
      </span>
    </Sheet>
  );
}

/** On the page of an account kept by hand: a waiting bank account that is probably this one. */
export function JoinOffer({ account }: { account: ServerAccount }) {
  const list = useBankAccounts().data?.accounts ?? [];
  return (
    <>
      {list.map((f) => (
        <Offer key={f.id} found={f} account={account} />
      ))}
    </>
  );
}
function Offer({ found, account }: { found: Found; account: ServerAccount }) {
  const { likely } = useSame(found);
  const [open, setOpen] = useState(false);
  if (likely?.accountId !== account.accountId) return null;
  return (
    <article className="card mt-4 flex flex-col gap-3 p-4 min-[900px]:p-5">
      <h2 className="t-title text-on-surface">Your bank can keep this up to date</h2>
      <p className="t-body text-on-surface-muted">
        Muse found {found.name}
        {found.mask ? ` (${found.mask})` : ""} in your bank. It has {likely.why}, so it is probably this account.
      </p>
      <span>
        <Button onClick={() => setOpen(true)}>Join them</Button>
      </span>
      <JoinSheet found={found} account={account} open={open} onClose={() => setOpen(false)} />
    </article>
  );
}
