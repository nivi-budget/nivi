// Accounts a connected bank reports for the first time. Nothing of them counts
// until somebody says what each one is.

import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "@space/server/actions";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronRight } from "lucide-react";
import { useState } from "react";
import { api } from "../api";
import { useAct, useData } from "../data";
import { formatMoneyCcy } from "../money";
import { wantsSignIn } from "../notices";
import { Button, Section } from "../ui";

const FIELDS = actionFields<typeof Actions>();

const KIND = {
  bank: "Bank account",
  card: "Card",
  investment: "Investment",
  retirement: "Retirement",
  loan: "Loan",
  other: "Account",
} as const;

export function NewBankAccounts() {
  const q = useQuery({ queryKey: ["bank-accounts"], queryFn: () => api.getNewBankAccounts({}) });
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

function Waiting({ list }: { list: Awaited<ReturnType<typeof api.getNewBankAccounts>>["accounts"] }) {
  // One form at a time: twelve open ones pushed the net worth itself far down the page.
  const [openId, setOpenId] = useState(list.length === 1 ? (list[0]?.id ?? "") : "");
  return (
    <Section title={list.length === 1 ? "A new account from your bank" : `${list.length} new accounts from your bank`}>
      <p className="t-body text-on-surface-muted">Nothing here counts until you say what it is. The last 30 days then come in at once.</p>
      <ul className="flex flex-col divide-y divide-outline-variant">
        {list.map((a) => (
          <NewAccount key={a.id} account={a} open={openId === a.id} onToggle={() => setOpenId(openId === a.id ? "" : a.id)} />
        ))}
      </ul>
    </Section>
  );
}

function NewAccount({
  account,
  open,
  onToggle,
}: {
  account: Awaited<ReturnType<typeof api.getNewBankAccounts>>["accounts"][number];
  open: boolean;
  onToggle: () => void;
}) {
  const data = useData();
  const act = useAct();
  const qc = useQueryClient();
  const [name, setName] = useState(account.name);
  const [same, setSame] = useState("");
  const [busy, setBusy] = useState(false);
  const byHand = data.accounts.filter(
    (a) => a.active && a.ingestionMode !== "plaid" && !["property", "vehicle", "gold", "valuables"].includes(a.kind),
  );
  const answer = async (choice: "add" | "link" | "ignore"): Promise<void> => {
    setBusy(true);
    const r = await act(() => api.answerBankAccount({ bankId: account.id, choice, accountId: same, name }), {
      toast: choice === "ignore" ? "Left out. The budget won't ask about it again." : "Added. Its last 30 days are here.",
    });
    if (r) await qc.invalidateQueries({ queryKey: ["bank-accounts"] });
    setBusy(false);
  };
  return (
    <li className="flex flex-col py-1">
      <button type="button" aria-expanded={open} onClick={onToggle} className="flex min-h-14 w-full items-center gap-3 py-2 text-left">
        <span className="t-body min-w-0 flex-1 text-on-surface">
          <b>{account.name}</b>
          {account.mask ? ` (${account.mask})` : ""}
          <span className="t-body-sm block text-on-surface-muted">{KIND[account.kind]}</span>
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
          <span className="grid gap-3 min-[600px]:grid-cols-2">
            <label className="flex flex-col gap-1">
              <span className="t-label text-on-surface">Is it here already?</span>
              <select
                value={same}
                onChange={(e) => setSame(e.target.value)}
                className="t-body min-h-11 rounded-control border border-outline bg-surface px-3 text-on-surface"
              >
                <option value="">No, it is new</option>
                {byHand.map((a) => (
                  <option key={a.accountId} value={a.accountId}>
                    Yes, it is {a.name}
                  </option>
                ))}
              </select>
            </label>
            {same === "" && (
              <label className="flex flex-col gap-1">
                <span className="t-label text-on-surface">Name in the budget</span>
                <input
                  {...FIELDS.answerBankAccount.name}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="t-body min-h-11 rounded-control border border-outline bg-surface px-3 text-on-surface"
                />
              </label>
            )}
          </span>
          <span className="flex flex-wrap gap-3">
            <Button look="main" disabled={busy || (same === "" && !name.trim())} onClick={() => void answer(same ? "link" : "add")}>
              {busy ? "Bringing it in…" : same ? "Join them" : "Add it"}
            </Button>
            <Button disabled={busy} onClick={() => void answer("ignore")}>
              Leave it out
            </Button>
          </span>
        </div>
      )}
    </li>
  );
}
