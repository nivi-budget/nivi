// What Muse suggests for purchases, answered here with one tap (SPEC M9), and
// the switch in Settings that lets it look (M11).
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Sparkles } from "lucide-react";
import { useState } from "react";
import type { AppData } from "../adapter";
import { api } from "../api";
import { useAct, useData, useMonth } from "../data";
import { OutlineButton, PageHeader, PrimaryButton } from "../design";
import { copyText } from "../download";
import { formatMoneyCcy, toCents } from "../money";
import { BRIEFING_REQUEST } from "../muse-help";
import { useNav } from "../nav";
import { patchCategorize } from "../optimistic";
import { whenText } from "../say";
import { Button, Section } from "../ui";
import { Message } from "./Invite";

type Idea = AppData["ideas"][number];

export function IdeaCards() {
  const data = useData();
  if (data.ideas.length === 0) return null;
  return (
    <section aria-label="Muse suggests" className="mt-4 flex flex-col gap-3">
      {data.ideas.map((i) => (
        <IdeaCard key={i.id} idea={i} />
      ))}
    </section>
  );
}

function IdeaCard({ idea }: { idea: Idea }) {
  const data = useData();
  const { today } = useMonth();
  const act = useAct();
  const [off, setOff] = useState<string[]>([]);
  const to = data.categories.find((c) => c.categoryId === idea.categoryId)?.name ?? "";
  const purchases = idea.txnIds.flatMap((id) => data.transactions.find((t) => t.txnId === id) ?? []);
  const yes = purchases.map((t) => t.txnId).filter((id) => !off.includes(id));
  const answer = (yesIds: string[]): void => {
    void act(() => api.answerIdea({ id: idea.id, yesIds }), {
      undoToast:
        yesIds.length > 0 ? `Filed ${yesIds.length} ${yesIds.length === 1 ? "purchase" : "purchases"} under ${to}.` : "Left as it was.",
      optimistic: (d) => ({ ...patchCategorize(d, yesIds, idea.categoryId), ideas: d.ideas.filter((i) => i.id !== idea.id) }),
    });
  };
  return (
    <article className="card flex flex-col gap-3 p-4 min-[900px]:p-5">
      <div className="flex items-start gap-3">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-control bg-primary-container text-on-primary-container">
          <Sparkles size={17} aria-hidden />
        </span>
        <div className="min-w-0">
          <h2 className="t-title text-on-surface">
            {idea.title}: file under {to}?
          </h2>
          <p className="t-body text-on-surface-muted">Muse suggests this. {idea.reason}</p>
        </div>
      </div>
      <ul className="divide-y divide-outline-variant">
        {purchases.map((t) => {
          const ccy = data.accounts.find((a) => a.accountId === t.accountId)?.currency ?? "USD";
          return (
            <li key={t.txnId}>
              <label className="flex min-h-12 items-center gap-3 py-1.5">
                <input
                  type="checkbox"
                  className="size-5 shrink-0"
                  checked={!off.includes(t.txnId)}
                  onChange={(e) => setOff((now) => (e.target.checked ? now.filter((x) => x !== t.txnId) : [...now, t.txnId]))}
                />
                <span className="min-w-0 flex-1">
                  <span className="t-body line-clamp-2 break-words text-on-surface">{t.merchant || "Purchase"}</span>
                  <span className="t-body-sm line-clamp-2 break-words text-on-surface-muted">
                    {whenText(t.date, today)} · now {t.category || "without a category"}
                  </span>
                </span>
                <span className="t-body num shrink-0 text-on-surface">{formatMoneyCcy(toCents(t.amount), ccy, { cents: true })}</span>
              </label>
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap gap-3">
        <PrimaryButton disabled={yes.length === 0} onClick={() => answer(yes)}>
          {yes.length === purchases.length ? "Yes, file them" : `File ${yes.length} of ${purchases.length}`}
        </PrimaryButton>
        <OutlineButton onClick={() => answer([])}>No, leave them</OutlineButton>
      </div>
    </article>
  );
}

export function MuseHelp() {
  const nav = useNav();
  const act = useAct();
  const qc = useQueryClient();
  const { today } = useMonth();
  const state = useQuery({ queryKey: ["muse-help"], queryFn: () => api.getMuseHelp({}) }).data;
  const [text, setText] = useState("");
  const [copied, setCopied] = useState<"" | "yes" | "no">("");
  const set = async (on: boolean): Promise<void> => {
    setCopied("");
    const r = await act(() => api.setMuseHelp({ on }), on ? {} : { toast: "Muse no longer looks at your purchases." });
    if (!r) return;
    setText(r.message);
    await qc.invalidateQueries({ queryKey: ["muse-help"] });
  };
  const turnOff = (
    <Button look="danger" className="self-start" onClick={() => void set(false)}>
      Turn off
    </Button>
  );
  return (
    <>
      <PageHeader onBack={nav.back} backLabel="Settings">
        Help from Muse
      </PageHeader>
      <section className="card mt-4 flex flex-col gap-4 p-4 min-[900px]:p-5">
        <p className="t-body text-on-surface">
          Once a day, Muse can look at new purchases and suggest where they belong, using what it knows about you. If you were on a trip, it
          can suggest Travel for the restaurants of those days.
        </p>
        <ul className="t-body flex list-disc flex-col gap-1.5 pl-5 text-on-surface-muted">
          <li>It only suggests. You say yes or no on the Review page.</li>
          <li>It sees the shop, day, amount and category of recent purchases. Not your balances, account names or notes.</li>
          <li>Each look uses some of your Muse tokens. Muse gives you an estimate before it starts.</li>
        </ul>
        {!state ? null : text ? (
          <>
            <p className="t-body text-on-surface">Copy this message and send it in your Muse chat.</p>
            <textarea
              readOnly
              aria-label="Message for Muse"
              value={text}
              rows={8}
              className="t-body-sm w-full rounded-control border border-outline bg-surface-subtle px-3 py-2 text-on-surface"
            />
            <div className="flex flex-wrap items-center gap-3">
              <PrimaryButton onClick={() => void copyText(text).then((ok) => setCopied(ok ? "yes" : "no"))}>Copy the message</PrimaryButton>
              {copied && (
                <span role="status" className="t-body text-on-surface">
                  {copied === "yes" ? "Copied. Paste it into your Muse chat." : "This device would not copy it. Select the text instead."}
                </span>
              )}
            </div>
            {turnOff}
          </>
        ) : state.state === "on" ? (
          <>
            <p role="status" className="t-body-strong text-on-surface">
              On since {whenText(state.since || today, today)}.{" "}
              {state.lastLook ? `Last look: ${whenText(state.lastLook.slice(0, 10), today)}.` : "Muse hasn't looked yet."}
            </p>
            <p className="t-body text-on-surface-muted">Didn't send the message, or lost it? You can see it again.</p>
            <div className="flex flex-wrap gap-3">
              <Button onClick={() => void set(true)}>Show the message</Button>
              {turnOff}
            </div>
          </>
        ) : state.state === "new" ? (
          <>
            <p role="status" className="t-body-strong text-on-surface">
              Ready. One step is left: Muse needs a yes from you.
            </p>
            <p className="t-body text-on-surface-muted">
              Tell Muse in your chat: “Turn on purchase suggestions for this budget.” If it can't, get the message here and send that.
            </p>
            <div className="flex flex-wrap gap-3">
              <PrimaryButton onClick={() => void set(true)}>Get the message</PrimaryButton>
              {turnOff}
            </div>
          </>
        ) : (
          <>
            <p role="status" className="t-body-strong text-on-surface">
              Turned off.
            </p>
            <div>
              <PrimaryButton onClick={() => void set(true)}>Turn on</PrimaryButton>
            </div>
          </>
        )}
      </section>
      <Section title="A daily briefing">
        <p className="t-body text-on-surface-muted">
          Muse can send you a few lines each morning: yesterday's spending, the month against your plan, trends, goals and anything unusual.
          It only looks and changes nothing. Each briefing uses some of your Muse tokens. Copy this into your Muse chat:
        </p>
        <Message text={BRIEFING_REQUEST} label="Message for a daily briefing" />
      </Section>
    </>
  );
}
