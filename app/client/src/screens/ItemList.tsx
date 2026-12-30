// The item list inside a budget category (C33–C39), laid out from the
// Design screens "Budget with item lists" (desktop and phone): the
// category opens in place, its items sit under its name with a Paid
// tick when the bank shows the charge, "Everything else" carries the
// unlisted part of the total, and a form of its own — name, amount, how
// often — takes the next item. An amount is changed where it stands; the
// name opens the rest. Amounts here are the item rules
// in items.ts; the category's total itself never lives in this panel.
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "@space/server/actions";
import { Check, X } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { itemsForTotals, mainCurrencyOf, storedCurrencyOf } from "../adapter";
import { MONTH_NAMES } from "../annual";
import { api } from "../api";
import { currencySymbol } from "../currency";
import { useAct, useData } from "../data";
import {
  everythingElseCents,
  type Item,
  type ItemValues,
  itemCaption,
  itemExpectedCents,
  itemMonthlyCents,
  itemPayment,
  itemRhythm,
  itemsForMonth,
  itemsTotalCents,
  itemsYearlyTotalCents,
  linkedRecurring,
  toItem,
} from "../items";
import { type CategoryLine, formatMoney, formatMoneyCcy, getMainCurrency, toCents } from "../money";
import { patchItemChange } from "../optimistic";
import { monthlyNextDate, type Rhythm, rhythmLabel, serializeRhythmFull } from "../rhythm";
import { RhythmFields } from "../rhythm-ui";
import { CurrencySelect } from "../searchlist";
import { AmountField, Button, parseAmountInput, Sheet, Switch } from "../ui";

const FIELDS = actionFields<typeof Actions>();

type Scope = "month" | "onwards";

function ScopeSwitch({ scope, setScope, label }: { scope: Scope; setScope: (s: Scope) => void; label: string }) {
  const segCls = (active: boolean) =>
    `t-label-sm rounded-sm px-2.5 py-1.5 transition-colors ${active ? "bg-surface font-bold text-on-surface shadow-[0_1px_2px_rgba(24,24,23,0.04)]" : "text-on-surface-muted hover:text-on-surface"}`;
  return (
    <div
      className="inline-flex items-center rounded-control border border-outline-variant bg-surface-muted p-0.5"
      role="group"
      aria-label={label}
    >
      <button type="button" aria-pressed={scope === "month"} onClick={() => setScope("month")} className={segCls(scope === "month")}>
        This month
      </button>
      <button type="button" aria-pressed={scope === "onwards"} onClick={() => setScope("onwards")} className={segCls(scope === "onwards")}>
        This + future
      </button>
    </div>
  );
}

export function ItemListPanel({
  line,
  month,
  today,
  variant = "panel",
  cols,
}: {
  line: CategoryLine;
  month: string;
  today: string;
  /** "panel" is the block used on the phone card; "rows" renders the
   *  list as rows of the Budget table itself, so each item's amount
   *  sits in the Budget column (C50) instead of at the far right under
   *  Left, where it read as money left over. */
  variant?: "panel" | "rows";
  /** C127: which of the Budget table's flexible columns are currently
   *  shown (Progress drops first at narrow app widths, then Spent), so
   *  the item rows span and align with the columns that exist. */
  cols?: { progress: boolean; spent: boolean };
}) {
  const data = useData();
  const act = useAct();
  const [scope, setScope] = useState<Scope>("onwards");
  const main = mainCurrencyOf(data);
  // A category somebody keeps in another currency on purpose offers both; the
  // household's own, which the page is in, comes first.
  const catCcy = storedCurrencyOf(data.categories.find((c) => c.categoryId === line.id)?.currency);
  const planned = line.kind === "annual" && line.entryBasis !== "month" ? "yearly" : "monthly";
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [period, setPeriod] = useState<"monthly" | "yearly">(planned);
  const [dueMonth, setDueMonth] = useState("");
  const [ccy, setCcy] = useState(main);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<{ item: Item; prefillCents?: number } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const allItems = useMemo(() => (data.items ?? []).map(toItem), [data]);
  // Totals are reckoned in the main currency (C104): an item typed in
  // another currency keeps its stored amount — the copies here carry
  // the converted cents for the totals only. Paid matching below uses
  // the stored (native) items, against the bank's own amounts.
  const totalsItems = useMemo(() => itemsForTotals(data, month, mainCurrencyOf(data)), [data, month]);
  const items = useMemo(() => itemsForMonth(allItems, line.id, month), [allItems, line.id, month]);
  // The items' basis follows the category's total: the year for a
  // year-entered Annual category, the month for everything else —
  // including an Annual category entered by month (C75), whose total
  // lives in its months like any monthly category's.
  const isAnnual = line.kind === "annual" && line.entryBasis !== "month";
  const year = month.slice(0, 4);
  // The total the items break down: the month's amount, or — in the
  // Annual group, whose total is the yearly amount — the year's.
  const totalCents = isAnnual ? (line.yearlyCents ?? 0) : line.planned;
  const itemsCents = isAnnual ? itemsYearlyTotalCents(totalsItems, line.id, year) : itemsTotalCents(totalsItems, line.id, month);
  const elseCents = everythingElseCents(totalCents, itemsCents);
  const editable = month >= today.slice(0, 7);
  const monthTxns = useMemo(
    () =>
      data.transactions
        .filter((t) => t.categoryId === line.id && t.date.slice(0, 7) === month && !t.deletedAt)
        .map((t) => ({ merchant: t.merchant, amount: toCents(t.amount), date: t.date })),
    [data, line.id, month],
  );

  const amountOf = (item: Item): number => {
    // The amount in the totals' currency: the converted copy of this
    // item, falling back to the item itself when there is no rate.
    const conv = totalsItems.find((i) => i.itemId === item.itemId) ?? item;
    return isAnnual ? itemsYearlyTotalCents([conv], line.id, year) : itemMonthlyCents(conv, month);
  };
  const itemCcy = (item: Item): string => item.currency || catCcy;
  const captionOf = (item: Item): string => {
    // C131/C135: a switched-on item says when it comes back — on its
    // own rhythm when it has one.
    const autoNote =
      item.autoCharge && item.chargeDay != null
        ? item.rhythm
          ? `Comes back ${rhythmLabel(itemRhythm(item))}`
          : item.period === "yearly"
            ? `Comes back on ${MONTH_NAMES[(item.chargeMonth ?? item.dueMonth ?? 1) - 1]} ${item.chargeDay}`
            : `Comes back on the ${item.chargeDay}${item.chargeDay === 1 ? "st" : item.chargeDay === 2 ? "nd" : item.chargeDay === 3 ? "rd" : "th"}`
        : "";
    // An item typed in another currency says so, in its own currency —
    // its row amount above is the converted figure in the totals.
    const ownCcy = itemCcy(item);
    const ownNote =
      ownCcy !== mainCurrencyOf(data)
        ? `${formatMoneyCcy(item.amountCents, ownCcy)} ${item.period === "yearly" ? "a year" : "a month"} in ${ownCcy}`
        : "";
    const base = isAnnual
      ? item.period === "yearly"
        ? itemCaption(item, ownCcy === mainCurrencyOf(data) ? "" : ownCcy)
        : ownNote || `${formatMoney(item.amountCents)} a month`
      : item.period === "yearly"
        ? itemCaption(item, ownCcy === mainCurrencyOf(data) ? "" : ownCcy)
        : ownNote;
    return [base, autoNote].filter(Boolean).join(" · ");
  };

  const add = async () => {
    const cents = parseAmountInput(amount);
    if (name.trim() === "" || cents == null || cents <= 0) {
      setError(name.trim() === "" ? "Give it a name." : "Type an amount above zero.");
      return;
    }
    setError("");
    const values: ItemValues = {
      name: name.trim(),
      amountCents: cents,
      period,
      dueMonth: period === "yearly" && dueMonth !== "" ? Number(dueMonth) : null,
      currency: ccy,
    };
    const r = await act(
      () =>
        api.saveItem({
          itemId: "",
          categoryId: line.id,
          name: values.name,
          cents,
          period,
          dueMonth: values.dueMonth,
          month,
          scope,
          currency: ccy,
        }),
      {
        undoToast: `Added ${values.name} to ${line.name}.`,
        optimistic: (d) => patchItemChange(d, { change: "save", itemId: "", categoryId: line.id, values, month, scope }),
        failText: `Adding ${values.name}`,
      },
    );
    if (r) {
      setName("");
      setAmount("");
      setDueMonth("");
      // Back at the name, so several items can be typed in a row.
      inputRef.current?.focus();
    }
  };

  /** What one unit of an item's own amount comes to in the column it stands in:
   *  a twelfth of a yearly one in a month, the months it runs in a year. */
  const shareOf = (item: Item): number => {
    const one = { ...item, amountCents: 1_200_000 };
    return (isAnnual ? itemsYearlyTotalCents([one], line.id, year) : itemMonthlyCents(one, month)) / 1_200_000;
  };

  /** The amount typed over the one in the row: in the page's currency, and for
   *  the time the column is about. */
  const saveAmount = async (item: Item, text: string) => {
    const typed = parseAmountInput(text);
    if (typed === null || typed <= 0) {
      setError(`${item.name} needs an amount above zero. To take it out, tap the cross.`);
      return;
    }
    if (typed === amountOf(item)) return;
    setError("");
    const values: ItemValues = {
      name: item.name,
      amountCents: Math.round(typed / shareOf(item)),
      period: item.period,
      dueMonth: item.dueMonth,
      currency: main,
      autoCharge: item.autoCharge ?? false,
      chargeDay: item.chargeDay ?? null,
      chargeMonth: item.chargeMonth ?? null,
      rhythm: item.rhythm ?? "",
    };
    await act(
      () =>
        api.saveItem({
          itemId: item.itemId,
          categoryId: line.id,
          name: values.name,
          cents: values.amountCents,
          period: values.period,
          dueMonth: values.dueMonth,
          month,
          scope,
          currency: main,
          autoCharge: item.autoCharge ?? false,
          chargeDay: item.chargeDay ?? null,
          chargeMonth: item.chargeMonth ?? null,
          rhythm: item.rhythm ?? "",
        }),
      {
        undoToast: `${item.name} is now ${formatMoney(typed)} ${isAnnual ? "a year" : "a month"}.`,
        optimistic: (d) => patchItemChange(d, { change: "save", itemId: item.itemId, categoryId: line.id, values, month, scope }),
        failText: `Saving ${item.name}`,
      },
    );
  };
  const amountBox = (item: Item) =>
    editable && shareOf(item) > 0 ? (
      <ItemAmount name={item.name} cents={amountOf(item)} onSave={(text) => void saveAmount(item, text)} />
    ) : (
      <span className={`t-body num ${amountOf(item) === 0 ? "text-on-surface-subtle" : "text-on-surface"}`}>
        {formatMoney(amountOf(item))}
      </span>
    );

  const remove = async (item: Item) => {
    await act(() => api.removeItem({ itemId: item.itemId, month, scope }), {
      undoToast: `Removed ${item.name} from ${line.name}.`,
      optimistic: (d) => patchItemChange(d, { change: "remove", itemId: item.itemId, categoryId: line.id, month, scope }),
      failText: `Removing ${item.name}`,
    });
  };

  /** One item's name block: name, its caption, the price-change note
   *  and the Paid tick — shared by the panel and the table rows. */
  const itemLabel = (item: Item) => {
    const payment = itemPayment(item, monthTxns);
    const expected = payment ? itemExpectedCents(item, month, payment.paidCents) : 0;
    const priceChanged = payment != null && payment.paidCents !== expected;
    const caption = captionOf(item);
    return { payment, expected, priceChanged, caption };
  };

  const boxCls =
    "t-body min-h-11 rounded-control border border-outline-variant bg-surface px-2.5 text-on-surface outline-none focus:border-primary";
  const quickAdd = editable ? (
    <form
      className="mt-2"
      aria-label={`Add an item to ${line.name}`}
      onSubmit={(e) => {
        e.preventDefault();
        void add();
      }}
    >
      <div className="flex flex-wrap items-end gap-2.5">
        <label className="flex min-w-40 flex-1 basis-40 flex-col gap-1">
          <span className="t-label-sm text-on-surface-muted">New item</span>
          <input
            {...FIELDS.saveItem.name}
            ref={inputRef}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setError("");
            }}
            className={boxCls}
          />
        </label>
        <label className="flex w-32 flex-col gap-1">
          <span className="t-label-sm text-on-surface-muted">Amount</span>
          <span className={`${boxCls} flex items-center gap-1 focus-within:border-primary`}>
            <span className="text-on-surface-muted">{currencySymbol(ccy)}</span>
            <input
              inputMode="decimal"
              value={amount}
              onChange={(e) => {
                setAmount(e.target.value);
                setError("");
              }}
              className="num w-full min-w-0 bg-transparent text-right outline-none"
            />
          </span>
        </label>
        {catCcy !== main && (
          <label className="flex flex-col gap-1">
            <span className="t-label-sm text-on-surface-muted">Currency</span>
            <select value={ccy} onChange={(e) => setCcy(e.target.value)} className={boxCls}>
              <option value={main}>{main}</option>
              <option value={catCcy}>{catCcy}</option>
            </select>
          </label>
        )}
        <label className="flex flex-col gap-1">
          <span className="t-label-sm text-on-surface-muted">How often</span>
          <select value={period} onChange={(e) => setPeriod(e.target.value as "monthly" | "yearly")} className={boxCls}>
            <option value="monthly">Monthly</option>
            <option value="yearly">Yearly</option>
          </select>
        </label>
        {period === "yearly" && (
          <label className="flex flex-col gap-1">
            <span className="t-label-sm text-on-surface-muted">Due in</span>
            <select value={dueMonth} onChange={(e) => setDueMonth(e.target.value)} className={boxCls}>
              <option value="">Any month</option>
              {MONTH_NAMES.map((m, i) => (
                <option key={m} value={i + 1}>
                  {m}
                </option>
              ))}
            </select>
          </label>
        )}
        <Button type="submit" className="min-h-11">
          Add
        </Button>
      </div>
      {!isAnnual && (
        <div className="mt-2.5">
          <ScopeSwitch scope={scope} setScope={setScope} label="How long a change lasts" />
        </div>
      )}
      {error && (
        <p role="alert" className="t-body-sm mt-1.5 text-error">
          {error}
        </p>
      )}
    </form>
  ) : (
    <p className="t-label-sm mt-1.5 text-on-surface-subtle">Past months don&apos;t change — this is the list as it stood.</p>
  );

  const editSheet = editing && (
    <ItemEditSheet
      line={line}
      item={{ ...editing.item, currency: itemCcy(editing.item) }}
      month={month}
      today={today}
      linkedName={linkedRecurring(editing.item, data.recurring)?.merchant ?? null}
      initialScope={editing.item.lastMonth === "" ? "onwards" : scope}
      prefillCents={editing.prefillCents}
      onClose={() => setEditing(null)}
    />
  );

  if (variant === "rows") {
    // Rows of the Budget table: name under the category name, amount
    // in the Budget column, the remove button over by Left. The
    // quick-add line spans the table under the items.
    const rowCls = "border-b border-outline-variant bg-surface-subtle/50";
    const nameSpan = 1 + (cols?.progress === false ? 0 : 1);
    const totalSpan = 3 + (cols?.progress === false ? 0 : 1) + (cols?.spent === false ? 0 : 1);
    const showSpentCol = cols?.spent !== false;
    return (
      <>
        {items.length === 0 && (
          <tr className={rowCls}>
            <td colSpan={totalSpan} className="py-1.5 pr-5 pl-[5.9rem]">
              <p className="t-body-sm text-on-surface-subtle">No items yet — the whole amount is unlisted.</p>
            </td>
          </tr>
        )}
        {items.map((item) => {
          const { payment, expected, priceChanged, caption } = itemLabel(item);
          return (
            <tr key={item.itemId} className={rowCls}>
              <td colSpan={nameSpan} className="py-0.5 pr-3 pl-[5.9rem] align-middle">
                <span className="flex min-w-0 items-center gap-1">
                  <button
                    type="button"
                    disabled={!editable}
                    onClick={() => setEditing({ item })}
                    aria-label={editable ? `Change ${item.name}` : item.name}
                    className="flex min-h-9 min-w-0 flex-1 items-center gap-2 py-0.5 text-left"
                  >
                    <span className="min-w-0">
                      <span className="t-body block truncate text-on-surface">{item.name}</span>
                      {caption && <span className="t-label-sm num block text-on-surface-subtle">{caption}</span>}
                      {priceChanged && payment && (
                        <span className="t-label-sm block text-on-surface-muted">
                          {item.name} went from {formatMoney(expected)} to {formatMoney(payment.paidCents)}
                        </span>
                      )}
                    </span>
                    {payment && (
                      <span className="t-label-sm inline-flex shrink-0 items-center gap-1 font-bold text-primary">
                        <Check size={14} aria-hidden /> Paid
                      </span>
                    )}
                  </button>
                  {priceChanged && payment && editable && (
                    <button
                      type="button"
                      onClick={() => setEditing({ item, prefillCents: payment.paidCents })}
                      className="t-label-sm min-h-9 shrink-0 px-1 font-bold text-primary hover:underline"
                    >
                      Use {formatMoney(payment.paidCents)}
                    </button>
                  )}
                </span>
              </td>
              <td className="py-0.5 pr-5 pl-1 text-right align-middle">{amountBox(item)}</td>
              {showSpentCol && <td aria-hidden />}
              <td className="py-0.5 pr-5 pl-3 align-middle">
                {editable && (
                  <span className="flex justify-end">
                    <button
                      type="button"
                      aria-label={`Remove ${item.name}`}
                      onClick={() => void remove(item)}
                      className="flex size-9 shrink-0 items-center justify-center rounded-full text-on-surface-muted transition-colors hover:bg-surface-muted hover:text-error"
                    >
                      <X size={18} aria-hidden />
                    </button>
                  </span>
                )}
              </td>
            </tr>
          );
        })}
        {elseCents > 0 && (
          <tr className={rowCls}>
            <td colSpan={nameSpan} className="py-0.5 pr-3 pl-[5.9rem] align-middle">
              <span className="t-body text-on-surface-muted">Everything else</span>
            </td>
            <td className="t-body num py-0.5 pr-5 pl-3 text-right align-middle text-on-surface-muted">{formatMoney(elseCents)}</td>
            {showSpentCol && <td aria-hidden />}
            <td aria-hidden />
          </tr>
        )}
        <tr className={rowCls}>
          <td colSpan={totalSpan} className="pr-5 pb-3 pl-[5.9rem]">
            {quickAdd}
          </td>
        </tr>
        {editSheet}
      </>
    );
  }

  return (
    <div>
      {items.length === 0 && <p className="t-body-sm py-1 text-on-surface-subtle">No items yet — the whole amount is unlisted.</p>}
      <ul>
        {items.map((item) => {
          const payment = itemPayment(item, monthTxns);
          const expected = payment ? itemExpectedCents(item, month, payment.paidCents) : 0;
          const priceChanged = payment != null && payment.paidCents !== expected;
          const caption = captionOf(item);
          return (
            <li key={item.itemId} className="flex min-h-11 items-center gap-1 py-0.5">
              <button
                type="button"
                disabled={!editable}
                onClick={() => setEditing({ item })}
                aria-label={editable ? `Change ${item.name}` : item.name}
                className="flex min-h-11 min-w-0 flex-1 items-center gap-2 py-1 text-left"
              >
                <span className="min-w-0">
                  <span className="t-body block truncate text-on-surface">{item.name}</span>
                  {caption && <span className="t-label-sm num block text-on-surface-subtle">{caption}</span>}
                  {priceChanged && (
                    <span className="t-label-sm block text-on-surface-muted">
                      {item.name} went from {formatMoney(expected)} to {formatMoney(payment.paidCents)}
                    </span>
                  )}
                </span>
                {payment && (
                  <span className="t-label-sm inline-flex shrink-0 items-center gap-1 font-bold text-primary">
                    <Check size={14} aria-hidden /> Paid
                  </span>
                )}
              </button>
              {priceChanged && editable && (
                <button
                  type="button"
                  onClick={() => setEditing({ item, prefillCents: payment.paidCents })}
                  className="t-label-sm min-h-11 shrink-0 px-1 font-bold text-primary hover:underline"
                >
                  Use {formatMoney(payment.paidCents)}
                </button>
              )}
              <span className="shrink-0 text-right">{amountBox(item)}</span>
              {editable && (
                <button
                  type="button"
                  aria-label={`Remove ${item.name}`}
                  onClick={() => void remove(item)}
                  className="flex size-11 shrink-0 items-center justify-center rounded-full text-on-surface-muted transition-colors hover:bg-surface-muted hover:text-error"
                >
                  <X size={18} aria-hidden />
                </button>
              )}
            </li>
          );
        })}
      </ul>

      {elseCents > 0 && (
        <div className="flex min-h-11 items-center gap-1 py-0.5">
          <span className="t-body min-w-0 flex-1 text-on-surface-muted">Everything else</span>
          <span className="t-body num w-16 shrink-0 text-right text-on-surface-muted">{formatMoney(elseCents)}</span>
          {editable && <span aria-hidden className="size-11 shrink-0" />}
        </div>
      )}

      {quickAdd}
      {editSheet}
    </div>
  );
}

/** The item list as rows of the Budget table (desktop): amounts in
 *  the Budget column. Same component, rows variant. */
export function ItemListRows({
  line,
  month,
  today,
  cols,
}: {
  line: CategoryLine;
  month: string;
  today: string;
  cols?: { progress: boolean; spent: boolean };
}) {
  return <ItemListPanel line={line} month={month} today={today} variant="rows" cols={cols} />;
}

/** An item's amount, changed where it stands. Enter or leaving the box saves,
 *  Escape puts the old one back. */
function ItemAmount({ name, cents, onSave }: { name: string; cents: number; onSave: (text: string) => void }) {
  const [text, setText] = useState<string | null>(null);
  const sign = currencySymbol(getMainCurrency());
  const before = String(cents / 100);
  return (
    <label className="t-body num inline-flex min-h-9 w-24 items-center gap-1 rounded-control border border-outline-variant bg-surface px-2 text-on-surface focus-within:border-primary max-[899px]:min-h-11">
      <span className="t-body-sm text-on-surface-subtle">{sign}</span>
      <input
        inputMode="decimal"
        aria-label={`Amount for ${name}`}
        value={text ?? formatMoney(cents).replace(sign, "").trim()}
        onFocus={(e) => {
          setText(before);
          const box = e.currentTarget;
          requestAnimationFrame(() => box.select());
        }}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
          if (e.key === "Escape") {
            e.stopPropagation();
            setText(before);
            const box = e.currentTarget;
            requestAnimationFrame(() => box.blur());
          }
        }}
        onBlur={() => {
          if (text !== null && text !== before) onSave(text);
          setText(null);
        }}
        className="w-full min-w-0 bg-transparent text-right outline-none"
      />
    </label>
  );
}

/** Tapping an item opens this sheet: name, amount, monthly or yearly,
 *  an optional due month for a yearly item, and the same "how long"
 *  choice the budget amounts use. Remove lives here too, as well as on
 *  the row itself. */
function ItemEditSheet({
  line,
  item,
  month,
  today,
  initialScope,
  prefillCents,
  linkedName,
  onClose,
}: {
  line: CategoryLine;
  item: Item;
  month: string;
  today: string;
  initialScope: Scope;
  prefillCents?: number;
  /** C131: the tracked recurring charge this item is already linked
   *  to, when there is one — the switch then simply shows on. */
  linkedName?: string | null;
  onClose: () => void;
}) {
  const act = useAct();
  const [name, setName] = useState(item.name);
  const [amountText, setAmountText] = useState(() => String((prefillCents ?? item.amountCents) / 100));
  const [period, setPeriod] = useState<"monthly" | "yearly">(item.period);
  const [dueMonth, setDueMonth] = useState<string>(item.dueMonth != null ? String(item.dueMonth) : "");
  const [itemCurrency, setItemCurrency] = useState<string>(item.currency ?? "");
  const [scope, setScope] = useState<Scope>(initialScope);
  // C131: charged automatically — off by default; on when the item
  // already carries it, or when it is a tracked recurring charge.
  // C135: when it is on, the SAME "How often" choices as the
  // recurring-charge form decide the rhythm; the item's period and
  // charge day/month follow from it (yearly rhythm → yearly item).
  const [autoOn, setAutoOn] = useState<boolean>(item.autoCharge === true || linkedName != null);
  const [rhythm, setRhythm] = useState<Rhythm>(() => {
    const r = itemRhythm(item);
    if (r.anchor) return r;
    // A plain monthly item's next landing is its day, this month or
    // next — the day and the anchor are derived from the SAME value.
    const day = r.day ?? (Number(today.slice(8, 10)) || null);
    return { ...r, day, anchor: monthlyNextDate(day, today) };
  });
  const [error, setError] = useState("");
  const cents = parseAmountInput(amountText);
  const effPeriod: "monthly" | "yearly" = autoOn ? (rhythm.kind === "yearly" ? "yearly" : "monthly") : period;
  const anchorDay = rhythm.anchor ? Number(rhythm.anchor.slice(8, 10)) || null : null;
  const anchorMonth = rhythm.anchor ? Number(rhythm.anchor.slice(5, 7)) || null : null;
  const effChargeDay = rhythm.day ?? anchorDay;
  const rhythmOk =
    !autoOn ||
    (rhythm.kind === "semimonthly"
      ? rhythm.day != null && rhythm.day2 != null
      : rhythm.kind === "monthly"
        ? rhythm.day != null || rhythm.anchor !== ""
        : rhythm.anchor !== "");
  // Items have no separate next-date column, so a rhythm whose anchor
  // matters (weekly, twice a month, last-day, an end date…) stores its
  // full spec; a plain monthly item stores nothing, as before.
  const serialized = autoOn ? serializeRhythmFull(rhythm) : "";
  const values: ItemValues | null =
    cents != null && cents > 0 && name.trim() !== "" && rhythmOk
      ? {
          name: name.trim(),
          amountCents: cents,
          period: effPeriod,
          dueMonth: effPeriod === "yearly" ? (anchorMonth ?? (dueMonth !== "" ? Number(dueMonth) : null)) : null,
          currency: itemCurrency,
          autoCharge: autoOn,
          chargeDay: autoOn ? effChargeDay : null,
          chargeMonth: autoOn && effPeriod === "yearly" ? anchorMonth : null,
          rhythm:
            autoOn && !(rhythm.kind === "monthly" && rhythm.day != null && !rhythm.endsOn) && rhythm.kind !== "yearly" ? serialized : "",
        }
      : null;

  const save = async () => {
    if (!values) {
      setError(autoOn && !rhythmOk ? "Say when the charge lands — pick its next date or its day." : "An item needs a name and an amount.");
      return;
    }
    const r = await act(
      () =>
        api.saveItem({
          itemId: item.itemId,
          categoryId: line.id,
          name: values.name,
          cents: values.amountCents,
          period: values.period,
          dueMonth: values.dueMonth,
          month,
          scope,
          currency: values.currency ?? "",
          autoCharge: values.autoCharge ?? false,
          chargeDay: values.chargeDay ?? null,
          chargeMonth: values.chargeMonth ?? null,
          rhythm: values.rhythm ?? "",
        }),
      {
        undoToast: `${values.name} is now ${formatMoneyCcy(values.amountCents, itemCurrency)} ${values.period === "yearly" ? "a year" : "a month"} in ${line.name}.`,
        optimistic: (d) => patchItemChange(d, { change: "save", itemId: item.itemId, categoryId: line.id, values, month, scope }),
        failText: `Saving ${values.name}`,
      },
    );
    if (r) onClose();
  };

  const remove = async () => {
    const r = await act(() => api.removeItem({ itemId: item.itemId, month, scope }), {
      undoToast: `Removed ${item.name} from ${line.name}.`,
      optimistic: (d) => patchItemChange(d, { change: "remove", itemId: item.itemId, categoryId: line.id, month, scope }),
      failText: `Removing ${item.name}`,
    });
    if (r) onClose();
  };

  const periodCls = (active: boolean) =>
    `min-h-11 rounded-lg border px-3 text-left ${active ? "border-[var(--acc)] bg-[var(--mark)] font-semibold" : "border-[var(--rule)]"}`;

  return (
    <Sheet title={`Change ${item.name}`} open onClose={onClose}>
      <label className="block">
        <span className="t-label text-on-surface">Name</span>
        <input
          {...FIELDS.saveItem.name}
          aria-label="Item name"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setError("");
          }}
          className="t-body mt-1 min-h-12 w-full rounded-control border border-outline-variant bg-surface px-3 text-on-surface outline-none focus:border-primary"
        />
      </label>
      <div className="mt-4">
        <AmountField
          id={`item-amount-${item.itemId}`}
          label={period === "yearly" ? "Amount per year" : "Amount per month"}
          value={amountText}
          onChange={(v) => {
            setAmountText(v);
            setError("");
          }}
          autoFocus
          onEnter={() => void save()}
          currency={itemCurrency}
        />
      </div>
      <label className="mt-4 block">
        <span className="t-label text-on-surface">Amount is in</span>
        <span className="mt-1 block">
          <CurrencySelect
            label="Currency the item's amount is in"
            value={itemCurrency}
            onChange={(code) => {
              setItemCurrency(code);
              setError("");
            }}
          />
        </span>
        <span className="t-body-sm mt-1 block text-on-surface-muted">
          The amount is stored exactly as typed, in that currency; the category&apos;s totals convert it at each month&apos;s rate.
        </span>
      </label>
      {!autoOn && (
        <fieldset className="mt-5">
          <legend className="t-label text-on-surface">How often</legend>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <button
              type="button"
              aria-pressed={period === "monthly"}
              onClick={() => setPeriod("monthly")}
              className={periodCls(period === "monthly")}
            >
              Monthly
            </button>
            <button
              type="button"
              aria-pressed={period === "yearly"}
              onClick={() => setPeriod("yearly")}
              className={periodCls(period === "yearly")}
            >
              Yearly
            </button>
          </div>
        </fieldset>
      )}
      {!autoOn && period === "yearly" && (
        <label className="mt-4 block">
          <span className="t-label text-on-surface">Due month (if there is one)</span>
          <select
            aria-label="Due month"
            value={dueMonth}
            onChange={(e) => setDueMonth(e.target.value)}
            className="t-body mt-1 min-h-12 w-full rounded-control border border-outline-variant bg-surface px-2 text-on-surface"
          >
            <option value="">No due month</option>
            {MONTH_NAMES.map((n, i) => (
              <option key={n} value={i + 1}>
                {n}
              </option>
            ))}
          </select>
          <span className="t-body-sm mt-1 block text-on-surface-muted">
            With a due month, the forecast takes the whole bill in that month, and the payment comes from the money set aside.
          </span>
        </label>
      )}
      <div className="mt-5 flex items-start justify-between gap-4">
        <div>
          <p className="t-label text-on-surface">Charged automatically</p>
          <p className="t-body-sm mt-0.5 text-on-surface-muted">It comes back by itself, like a membership</p>
          {linkedName != null && (
            <p className="t-body-sm mt-0.5 text-on-surface-muted">Already a recurring charge — {linkedName} on the Recurring page.</p>
          )}
        </div>
        <Switch
          checked={autoOn}
          onChange={(v) => {
            if (linkedName == null) {
              setAutoOn(v);
              setError("");
            }
          }}
          label="Charged automatically"
        />
      </div>
      {autoOn && (
        <div className="mt-4">
          <RhythmFields
            rhythm={rhythm}
            onChange={(r) => {
              setRhythm(r);
              setError("");
            }}
            cents={cents ?? 0}
          />
          <p className="t-body-sm mt-2 text-on-surface-muted">
            {rhythm.kind === "yearly"
              ? "It stands in “Once a year” on the Recurring page, and the forecast takes the whole amount that month."
              : "It joins the Recurring page and the forecast on its dates, and its money is held back from everyday spending until it is paid."}
          </p>
        </div>
      )}
      {line.kind === "annual" && line.entryBasis !== "month" ? (
        <p className="t-body-sm mt-5 text-on-surface-muted">{line.name} is planned by the year, so a change counts for the whole year.</p>
      ) : (
        <div className="mt-5">
          <p className="t-label mb-2 text-on-surface">How long the change lasts</p>
          <ScopeSwitch scope={scope} setScope={setScope} label="How long the change lasts" />
        </div>
      )}
      {error && (
        <p role="alert" className="t-body-sm mt-2 text-error">
          {error}
        </p>
      )}
      <div className="mt-5 flex gap-3">
        <Button look="main" className="flex-1" onClick={() => void save()}>
          Save
        </Button>
        <Button onClick={onClose}>Not now</Button>
      </div>
      <div className="mt-3">
        <Button look="danger" onClick={() => void remove()}>
          Remove {item.name}
        </Button>
      </div>
    </Sheet>
  );
}
