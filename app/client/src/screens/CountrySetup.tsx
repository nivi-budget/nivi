import { Check } from "lucide-react";
import { useState } from "react";
import { mainCurrencyOf, plannedByCurrency } from "../adapter";
import { api } from "../api";
import { COUNTRIES, countryById, countryForCurrency } from "../countries";
import { type CountryChoice, deviceGuess, resolveCountryChoice } from "../countries/guess";
import { currencyWords } from "../currency";
import { useAct, useData } from "../data";
import { PageHeader } from "../design";
import {
  type DateStyle,
  dateStyleFor,
  type NumberStyle,
  numberAnswer,
  numberStyleFor,
  PAY_SCHEDULES,
  payScheduleFor,
  payScheduleLabel,
  sampleDate,
  sampleNumber,
} from "../household-style";
import { keepGet, keepSet } from "../keep";
import { Logo } from "../logo";
import { useNav } from "../nav";
import { patchSetting } from "../optimistic";
import { planInMain } from "../plan-currency";
import { CountrySelect, CurrencySelect } from "../searchlist";
import { Button } from "../ui";

// "Country and money" (C107 + C110, from the design screen of that
// name): the first-setup confirmation card, and the same card later
// from Settings → Country and money. The brand mark at the top is
// the app's OWN name and logo — the same mark and "Nivi Budget" the
// shell's sidebar carries. ("Alder" is only the design system's
// name; it never appears on this screen.)
//
// Everything the card shows comes from the country files (C106): the
// country's name, its main currency, its number and date styles and
// its usual pay schedule. No country is named in this file. The number
// style, date style and pay schedule can each be changed as well.
//
// A new country also sets the lines under it.

export type CountrySetupValue = CountryChoice;

const CHOICE_KEY = "budget-country-choice";

/** The choice held on this device until the household's sheet exists
 *  (first setup), and as this device's record of what was chosen. The
 *  household's own copy lives in its sheet's settings and wins. */
export function readSavedCountryChoice(): CountryChoice | null {
  try {
    const raw = keepGet(CHOICE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CountryChoice;
    return parsed && typeof parsed.countryId === "string" && parsed.countryId ? parsed : null;
  } catch {
    return null;
  }
}

export function writeSavedCountryChoice(choice: CountryChoice): void {
  try {
    keepSet(CHOICE_KEY, JSON.stringify(choice));
  } catch {
    // Storage unavailable: the choice still applies for this visit.
  }
}

const NUMBER_STYLES: NumberStyle[] = ["thousands", "points", "lakhs"];
const DATE_STYLES: DateStyle[] = ["month-first", "day-first"];

/** The choices of one line, opened right under it. */
function Choices<T extends string>({
  label,
  options,
  value,
  onPick,
}: {
  label: string;
  options: { value: T; name: string; note?: string }[];
  value: string;
  onPick: (value: T) => void;
}) {
  return (
    <div className="mt-3 flex flex-col gap-1" role="group" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onPick(o.value)}
          className={`flex min-h-11 items-center justify-between gap-3 rounded-control px-3 text-left ${value === o.value ? "bg-primary-container text-on-primary-container" : "hover:bg-surface-subtle"}`}
        >
          <span className="t-body text-on-surface">
            {o.name} {o.note && <span className="text-on-surface-muted">· {o.note}</span>}
          </span>
          {value === o.value && <Check size={17} aria-hidden className="text-primary" />}
        </button>
      ))}
    </div>
  );
}

function Row({
  label,
  value,
  changeLabel,
  open,
  onChange,
  action,
  children,
}: {
  label: string;
  value: string;
  changeLabel?: string;
  open?: boolean;
  onChange?: () => void;
  /** In place of the button that opens the choices under the line. */
  action?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <div className="px-5 py-2 min-[500px]:px-6">
      <div className="flex items-center justify-between gap-4">
        <span className="t-body text-on-surface-muted">{label}</span>
        <span className="flex items-center gap-4">
          <span className="t-label num text-right text-on-surface">{value}</span>
          {action ?? (
            <button
              type="button"
              aria-label={open ? `Close: ${changeLabel}` : changeLabel}
              aria-expanded={open}
              onClick={onChange}
              className="t-label min-h-11 text-primary hover:underline"
            >
              {open ? "Close" : "Change"}
            </button>
          )}
        </span>
      </div>
      {open && children}
    </div>
  );
}

export function Brand() {
  return (
    <div className="flex items-center justify-center gap-2.5">
      <Logo size={28} />
      <span className="t-title text-on-surface">Nivi Budget</span>
    </div>
  );
}

export function CountrySetupCard({
  initial,
  brand,
  heading,
  note,
  primaryLabel,
  onConfirm,
  hideHeading = false,
  onBack,
}: {
  /** The values to start from — a saved choice, or the device guess,
   *  or null when nothing fits and nothing may be filled in. */
  initial: CountrySetupValue | null;
  brand: boolean;
  heading: string;
  note: string;
  primaryLabel: string;
  onConfirm: (value: CountrySetupValue) => void;
  /** The Settings page carries the heading itself (PageHeader), so
   *  the card does not repeat it there. */
  hideHeading?: boolean;
  onBack?: () => void;
}) {
  const [countryId, setCountryId] = useState(initial?.countryId ?? "");
  const [currency, setCurrency] = useState(initial?.currency ?? "");
  const [secondCurrency, setSecondCurrency] = useState(initial?.secondCurrency ?? "");
  const [editing, setEditing] = useState<"numbers" | "dates" | "pay" | null>(null);
  const [numberStyle, setNumberStyle] = useState(initial?.numberStyle ?? "");
  const [dateStyle, setDateStyle] = useState(initial?.dateStyle ?? "");
  const [paySchedule, setPaySchedule] = useState(initial?.paySchedule ?? "");

  const country = countryById(countryId) ?? countryForCurrency(currency) ?? COUNTRIES[COUNTRIES.length - 1]!;
  const shownCurrency = currency || country.mainCurrency;
  const shownSecond = secondCurrency === shownCurrency ? "" : secondCurrency;

  const pickCountry = (id: string) => {
    const picked = countryById(id);
    if (!picked) return;
    setCountryId(id);
    // A country without a file of its own says nothing about the currency:
    // what was chosen stays.
    if (picked.id !== "simple" || !currency) setCurrency(picked.mainCurrency);
    setNumberStyle("");
    setDateStyle("");
    setPaySchedule("");
    setEditing(null);
  };
  const toggle = (row: NonNullable<typeof editing>) => setEditing(editing === row ? null : row);
  const shownNumbers = numberStyleFor(numberAnswer(numberStyle, country.id), shownCurrency);
  const shownDates = dateStyleFor(dateStyle, country.id);
  const shownPay = payScheduleFor(paySchedule, country.id);

  const confirm = () => {
    onConfirm({
      countryId: country.id,
      currency: shownCurrency,
      secondCurrency: shownSecond,
      numberStyle,
      dateStyle,
      paySchedule,
    });
  };

  return (
    <div className="flex w-full max-w-[560px] flex-col gap-5">
      {brand && <Brand />}

      <section className="card overflow-hidden" aria-label="Country and money">
        {!hideHeading && (
          <div className="px-5 pt-6 pb-4 min-[500px]:px-6">
            <h1 className="t-headline-lg text-on-surface">{heading}</h1>
            <p className="t-body mt-1.5 text-on-surface-muted">{note}</p>
          </div>
        )}

        <div className="divide-y divide-outline-variant border-y border-outline-variant">
          <Row
            label="Country"
            value={countryId ? country.name : "Not chosen yet"}
            action={<CountrySelect look="change" label="Country" value={countryId} onChange={pickCountry} />}
          />
          <Row
            label="Main currency"
            value={currency ? currencyWords(shownCurrency) : "Not chosen yet"}
            action={<CurrencySelect look="change" label="Main currency" value={currency} onChange={setCurrency} />}
          />
          <Row
            label="Numbers look like"
            value={sampleNumber(shownNumbers, shownCurrency)}
            changeLabel="Change how numbers look"
            open={editing === "numbers"}
            onChange={() => toggle("numbers")}
          >
            <Choices
              label="How numbers look"
              options={NUMBER_STYLES.map((n) => ({ value: n, name: sampleNumber(n, shownCurrency) }))}
              value={shownNumbers}
              onPick={(n) => {
                setNumberStyle(n);
                setEditing(null);
              }}
            />
          </Row>
          <Row
            label="Dates look like"
            value={sampleDate(shownDates)}
            changeLabel="Change how dates look"
            open={editing === "dates"}
            onChange={() => toggle("dates")}
          >
            <Choices
              label="How dates look"
              options={DATE_STYLES.map((d) => ({ value: d, name: sampleDate(d) }))}
              value={shownDates}
              onPick={(d) => {
                setDateStyle(d);
                setEditing(null);
              }}
            />
          </Row>
          <Row
            label="Pay is usually"
            value={payScheduleLabel(shownPay)}
            changeLabel="Change how often you are paid"
            open={editing === "pay"}
            onChange={() => toggle("pay")}
          >
            <p className="t-body-sm mt-1 text-on-surface-muted">Where a new paycheck starts. Each person's paycheck can have its own.</p>
            <Choices
              label="How often you are paid"
              options={PAY_SCHEDULES.map((p) => ({ value: p.kind, name: p.label }))}
              value={shownPay}
              onPick={(p) => {
                setPaySchedule(p);
                setEditing(null);
              }}
            />
          </Row>
          <Row
            label="Also show totals in"
            value={shownSecond ? currencyWords(shownSecond) : "None"}
            action={
              <CurrencySelect
                look="change"
                label="Second currency"
                none="None"
                value={shownSecond}
                exclude={[shownCurrency]}
                onChange={setSecondCurrency}
              />
            }
          />
        </div>

        <div className="flex items-center justify-end gap-4 px-5 py-4 min-[500px]:px-6">
          {onBack && (
            <button type="button" onClick={onBack} className="t-label mr-auto min-h-11 text-primary hover:underline">
              Back
            </button>
          )}
          <Button look="main" onClick={confirm}>
            {primaryLabel}
          </Button>
        </div>
      </section>
    </div>
  );
}

/** First setup (C107): the full-page form of the card, shown before
 *  the sheet step. The values start from the saved choice when one
 *  exists, else from the device guess; when neither fits, nothing is
 *  filled in. */
export function CountrySetupStandalone({ onConfirm, onBack }: { onConfirm: (value: CountrySetupValue) => void; onBack: () => void }) {
  const [start] = useState(() => {
    const saved = readSavedCountryChoice();
    const resolved = resolveCountryChoice(saved, null);
    return { saved, resolved };
  });
  // The guess is read here, once, from the device itself — time zone
  // first, browser language second (countries/guess.ts). It is only
  // consulted when nothing is saved.
  const [guess] = useState(() => (start.saved ? null : deviceGuess()));
  const initial = start.resolved ?? (guess ? { countryId: guess.countryId, currency: guess.currency, secondCurrency: "" } : null);
  const guessed = !start.saved && guess != null;
  return (
    <div className="flex min-h-dvh flex-col items-center px-4 py-10 min-[500px]:px-6">
      <CountrySetupCard
        brand
        initial={initial}
        heading={guessed ? "Is this right for you?" : "Country and money"}
        note={
          guessed
            ? "We guessed this from your device's time zone. We did not ask for your location, and nothing was sent anywhere."
            : start.saved
              ? "Change anything that isn't right."
              : "We couldn't guess a country from this device, so nothing is filled in — choose yours. Nothing was sent anywhere."
        }
        primaryLabel="Looks right"
        onBack={onBack}
        onConfirm={onConfirm}
      />
    </div>
  );
}

/** The same card from Settings → Country and money: the household's
 *  saved choice, changeable here. Saving writes the household's
 *  settings (country, currency, second_currency) — the saved answer
 *  that wins from then on (C107). */
export function CountrySetupPage() {
  const data = useData();
  const act = useAct();
  const nav = useNav();
  const main = mainCurrencyOf(data);
  const savedCountry = data.settings.country ?? "";
  const initial: CountrySetupValue = {
    countryId: savedCountry || countryForCurrency(main)?.id || "",
    currency: main,
    secondCurrency: data.settings.second_currency ?? "",
    numberStyle: data.settings.number_style,
    dateStyle: data.settings.date_style,
    paySchedule: data.settings.pay_schedule,
  };
  const save = async (v: CountrySetupValue) => {
    const before = data.settings;
    const answers: [string, string][] = [
      ["country", v.countryId],
      ["currency", v.currency],
      ["second_currency", v.secondCurrency],
      ["number_style", v.numberStyle ?? ""],
      ["date_style", v.dateStyle ?? ""],
      ["pay_schedule", v.paySchedule ?? ""],
    ];
    const changed = answers.filter(([key, value]) => (before[key] ?? "") !== value);
    for (const [i, [key, value]] of changed.entries()) {
      await act(() => api.saveSetting({ key, value }), {
        toast: i === changed.length - 1 ? "Country and money saved." : undefined,
        optimistic: (d) => patchSetting(d, key, value),
      });
    }
    // The plan goes along. Left behind, every category would still ask for the old currency.
    if (v.currency !== main && plannedByCurrency(data).has(main)) await planInMain(act, main, v.currency, true);
    nav.go({ page: "settings" });
  };
  return (
    <>
      <PageHeader onBack={() => nav.go({ page: "settings" })} backLabel="Settings">
        Country and money
      </PageHeader>
      <p className="t-body mx-auto mt-3 max-w-[560px] text-on-surface-muted">
        This is your household&apos;s country and money, saved in your sheet. It never changes on its own — traveling, a new phone or a
        partner in another country does not change it.
      </p>
      <div className="mt-4 flex justify-center">
        <CountrySetupCard
          brand={false}
          hideHeading
          initial={initial}
          heading="Country and money"
          note=""
          primaryLabel="Save"
          onConfirm={(v) => void save(v)}
        />
      </div>
    </>
  );
}
