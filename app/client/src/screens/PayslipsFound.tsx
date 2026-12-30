import { useMemo, useState } from "react";
import { mainCurrencyOf } from "../adapter";
import { countryById } from "../countries";
import { useData } from "../data";
import { formatMoneyCcy } from "../money";
import { type IncomeSource, paydaysBetween, scheduleSentence, takeHomeCents } from "../paychecks";
import { formOf, formTypeOf, type PayOf } from "../payslips";
import { shortDate } from "../say";
import { Button, SheetFoot } from "../ui";

interface Choice {
  take: boolean;
  /** The income source it goes to, or "new". */
  to: string;
  name: string;
  /** Pay date of the paycheck that stands for all. */
  usual: string;
  own: boolean;
}

const firstName = (person: string): string => {
  const word = person.trim().split(/[\s,]+/)[0] ?? "";
  return word === word.toUpperCase() ? word.charAt(0) + word.slice(1).toLowerCase() : word;
};

/** What a file of payslips holds, one card for each person, and one button that saves it (I10). */
export function PayslipsFound({
  people,
  sources,
  onSave,
}: {
  people: PayOf[];
  sources: IncomeSource[];
  onSave: (next: IncomeSource[], count: number) => void;
}) {
  const data = useData();
  const currency = mainCurrencyOf(data);
  const money = (cents: number) => formatMoneyCcy(cents, currency, { cents: true });
  const year = data.today.slice(0, 4);
  const day = (d: string) => (d.startsWith(year) ? shortDate(d) : `${shortDate(d)}, ${d.slice(0, 4)}`);
  const [choices, setChoices] = useState<Choice[]>(() =>
    people.map((p) => {
      const name = firstName(p.person);
      const same = sources.find(
        (s) =>
          (name && s.name.toLowerCase().startsWith(name.toLowerCase())) ||
          (p.employer && s.employer.toLowerCase() === p.employer.toLowerCase()),
      );
      return { take: true, to: same?.id ?? "new", name: name || p.employer || "Paycheck", usual: p.usual.payDate, own: true };
    }),
  );
  const change = (i: number, part: Partial<Choice>) => setChoices((all) => all.map((c, k) => (k === i ? { ...c, ...part } : c)));

  const made = useMemo(
    () =>
      people.map((p, i) => {
        const c = choices[i]!;
        const slip = p.paychecks.find((s) => s.payDate === c.usual) ?? p.usual;
        const was = sources.find((s) => s.id === c.to);
        const type = formTypeOf(slip) || (countryById(data.settings.country)?.payslipType ?? "simple");
        const form = formOf(slip, type);
        const source: IncomeSource = {
          id: was?.id ?? `src_${Date.now()}_${i}`,
          name: was?.name ?? (c.name.trim() || "Paycheck"),
          employer: p.employer || was?.employer || "",
          currency: was?.currency ?? currency,
          payslipType: type,
          ...form,
          schedule: p.schedule.kind === "varies" && was ? was.schedule : p.schedule,
          extraMode: was?.extraMode ?? "separate",
          budgetMode: was?.budgetMode,
          evenFromMonth: was?.evenFromMonth,
          countSaving: was?.countSaving ?? null,
          changes: [],
          placements: was?.placements ?? {},
        };
        // This year's paychecks that were not the usual amount keep their own.
        const paydays = new Map(paydaysBetween(source, `${year}-01-01`, `${year}-12-31`).map((d) => [d.date, d]));
        const own = p.paychecks.filter((s) => paydays.has(s.payDate) && Math.abs(s.netCents - takeHomeCents(source)) > 100);
        const changes = own.map((s) => ({ date: s.payDate, scope: "once" as const, takeHomeCents: s.netCents }));
        return { source: { ...source, changes: c.own ? changes : [] }, slip, own: own.length };
      }),
    [people, choices, sources, data.settings.country, currency, year],
  );

  const taken = made.filter((_, i) => choices[i]!.take);
  const twice = new Set(taken.map((m) => m.source.id)).size < taken.length;
  const save = () => {
    const next = [...sources];
    for (const { source } of taken) {
      const at = next.findIndex((s) => s.id === source.id);
      if (at >= 0) next[at] = source;
      else next.push(source);
    }
    onSave(next, taken.length);
  };

  return (
    <div className="flex flex-col gap-4">
      {people.map((p, i) => {
        const c = choices[i]!;
        const m = made[i]!;
        const later = p.paychecks.filter((s) => s.payDate > m.slip.payDate).length;
        const wrong = [...p.paychecks, ...p.unpaid].filter((s) => !s.addsUp).length;
        const first = p.paychecks[0]!.payDate;
        const last = p.paychecks[p.paychecks.length - 1]!.payDate;
        return (
          <section
            key={`${p.person}|${p.employer}`}
            aria-label={`Payslips of ${p.person || p.employer || "one person"}`}
            className="rounded-control border border-outline-variant px-4 py-3"
          >
            <label className="flex items-start gap-3">
              <input
                type="checkbox"
                checked={c.take}
                onChange={(e) => change(i, { take: e.target.checked })}
                className="mt-1 size-5 accent-primary"
              />
              <span>
                <span className="t-title block text-on-surface">{[p.person, p.employer].filter(Boolean).join(", ") || "Payslips"}</span>
                <span className="t-body-sm block text-on-surface-muted">
                  {p.paychecks.length === 1
                    ? `One paycheck, ${day(first)}.`
                    : `${p.paychecks.length} paychecks, ${scheduleSentence(m.source).toLowerCase()}, ${day(first)} to ${day(last)}.`}
                  {p.unpaid.length > 0 &&
                    ` ${p.unpaid.length} more paid nothing out, such as stock. ${p.unpaid.length === 1 ? "It is" : "They are"} left out.`}
                </span>
              </span>
            </label>
            {c.take && (
              <div className="mt-3 flex flex-col gap-3">
                <div className="grid gap-3 min-[600px]:grid-cols-2">
                  <label className="flex flex-col gap-1">
                    <span className="t-label text-on-surface">Save it as</span>
                    <select
                      value={c.to}
                      onChange={(e) => change(i, { to: e.target.value })}
                      className="t-body min-h-11 rounded-control border border-outline bg-surface px-3 text-on-surface"
                    >
                      <option value="new">A new income source</option>
                      {sources.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} (replaces the paycheck there)
                        </option>
                      ))}
                    </select>
                  </label>
                  {c.to === "new" && (
                    <label className="flex flex-col gap-1">
                      <span className="t-label text-on-surface">Name in the budget</span>
                      <input
                        value={c.name}
                        maxLength={40}
                        onChange={(e) => change(i, { name: e.target.value })}
                        className="t-body min-h-11 rounded-control border border-outline bg-surface px-3 text-on-surface"
                      />
                    </label>
                  )}
                </div>
                {p.paychecks.length > 1 && (
                  <label className="flex flex-col gap-1">
                    <span className="t-label text-on-surface">The usual paycheck</span>
                    <select
                      value={m.slip.payDate}
                      onChange={(e) => change(i, { usual: e.target.value })}
                      className="t-body min-h-11 rounded-control border border-outline bg-surface px-3 text-on-surface"
                    >
                      {[...p.paychecks].reverse().map((s) => (
                        <option key={s.payDate} value={s.payDate}>
                          {day(s.payDate)}: {money(s.netCents)}
                        </option>
                      ))}
                    </select>
                    {later > 0 && m.slip === p.usual && (
                      <span className="t-body-sm text-on-surface-muted">
                        The newest that has every usual line. Later ones miss some: late in the year a tax or a saving can reach its yearly
                        limit, and January begins with it again.
                      </span>
                    )}
                  </label>
                )}
                <ul className="divide-y divide-outline-variant">
                  <Line name="Gross pay" amount={money(m.source.grossCents)} strong />
                  {m.source.lines
                    .filter((l) => l.amountCents > 0 && l.payer === "you")
                    .map((l) => (
                      <Line key={l.id} name={l.name} amount={`\u2212${money(l.amountCents)}`} />
                    ))}
                  <Line name="Take-home" amount={money(takeHomeCents(m.source))} strong />
                  {m.source.lines
                    .filter((l) => l.amountCents > 0 && l.payer === "employer" && l.counts === "saving")
                    .map((l) => (
                      <Line key={l.id} name={`${l.name}, paid by the employer`} amount={money(l.amountCents)} />
                    ))}
                </ul>
                <p
                  className={`t-body-sm ${m.slip.addsUp ? "text-on-surface-muted" : "rounded-control bg-warning-container px-3 py-2 text-on-warning-container"}`}
                >
                  {m.slip.addsUp
                    ? "This is the pay printed on the payslip."
                    : `The payslip says ${money(m.slip.netCents)}. A line may be missing: check it in Paycheck setup after saving.`}
                  {wrong > 0 && m.slip.addsUp ? ` ${wrong} other ${wrong === 1 ? "payslip doesn't" : "payslips don't"} add up.` : ""}
                </p>
                {m.own > 0 && (
                  <label className="flex items-start gap-3">
                    <input
                      type="checkbox"
                      checked={c.own}
                      onChange={(e) => change(i, { own: e.target.checked })}
                      className="mt-1 size-5 accent-primary"
                    />
                    <span className="t-body text-on-surface">
                      Use the real amount for the {m.own} {m.own === 1 ? "paycheck" : "paychecks"} of {year} that{" "}
                      {m.own === 1 ? "was" : "were"} different
                    </span>
                  </label>
                )}
              </div>
            )}
          </section>
        );
      })}
      {twice && (
        <p role="alert" className="t-body-sm text-error">
          Two of them would be saved in the same place. Choose another for one of them.
        </p>
      )}
      <p className="t-body-sm text-on-surface-muted">Nothing is saved until you tap the button, and one Undo takes it back.</p>
      <SheetFoot>
        <Button look="main" className="flex-1" disabled={taken.length === 0 || twice} onClick={save}>
          {taken.length > 1 ? `Save ${taken.length} paychecks` : "Save the paycheck"}
        </Button>
      </SheetFoot>
    </div>
  );
}

function Line({ name, amount, strong = false }: { name: string; amount: string; strong?: boolean }) {
  return (
    <li className={`flex justify-between gap-3 py-1.5 ${strong ? "t-body-strong" : "t-body"} text-on-surface`}>
      <span className="min-w-0">{name}</span>
      <span className="num shrink-0">{amount}</span>
    </li>
  );
}
