import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "@space/server/actions";
import { useQueryClient } from "@tanstack/react-query";
import { ChevronRight } from "lucide-react";
import { useState } from "react";
import { api } from "../api";
import { SHEET_NAME, VIDEOS } from "../build";
import { countryById } from "../countries";
import { formatCcy } from "../currency";
import { useData } from "../data";
import {
  type ExampleLine,
  type ExampleThing,
  exampleName,
  examplePlanFor,
  linesFor,
  monthOfPlan,
  thingsFor,
  worthOf,
} from "../exampleplan";
import { EMPTY_SETUP_ANSWERS, type SetupAnswers } from "../groups";
import { budgetName } from "../invite";
import { type Route, useNav } from "../nav";
import { whyNotOpened } from "../notices";
import { Button, Section, VideoLink } from "../ui";
import { Brand, CountrySetupStandalone, type CountrySetupValue, readSavedCountryChoice, writeSavedCountryChoice } from "./CountrySetup";

const FIELDS = actionFields<typeof Actions>();

/** Shown when no deployment config exists: the app never carries the
 *  workbook's address in its code (X3). One workbook only. Two ways in:
 *  let the app create the sheet, or connect one that already exists.
 *
 *  First setup asks whether there is a budget already: whoever joins one
 *  needs its link and nothing else, because the sheet knows the rest. A new
 *  one goes on with "Country and money" (C107): the country is
 *  guessed from the device (time zone first, browser language second)
 *  and confirmed or changed on that screen BEFORE any sheet exists.
 *  The confirmed answer is held on this device until the sheet is
 *  connected, then saved into the household's settings — from then on
 *  the saved answer wins and this step never shows again. A household
 *  that already exists (a config is present) never reaches this
 *  screen at all, so it is never asked again. */
export function SetupScreen() {
  const qc = useQueryClient();
  const [choice, setChoice] = useState<CountrySetupValue | null>(() => readSavedCountryChoice());
  const [step, setStep] = useState<"start" | "country" | "sheet" | "join">(choice ? "sheet" : "start");
  const [workbook, setWorkbook] = useState("");
  // C141 point 6: at most four quick questions before the sheet is
  // made — they only settle which starter categories start on.
  const [answers, setAnswers] = useState<SetupAnswers>(EMPTY_SETUP_ANSWERS);
  const [wantsExample, setWantsExample] = useState(true);
  const [household, setHousehold] = useState("");
  const [firstName, setFirstName] = useState("");
  const [sheetName, setSheetName] = useState(SHEET_NAME);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<"create" | "connect" | null>(null);

  const confirmCountry = (value: CountrySetupValue) => {
    writeSavedCountryChoice(value);
    setChoice(value);
    setStep("sheet");
  };

  const openBudget = async () => {
    await qc.invalidateQueries({ queryKey: ["data"] });
    await qc.invalidateQueries({ queryKey: ["bootstrap"] });
  };
  const goTo = (next: typeof step) => {
    setError("");
    setStep(next);
  };
  const afterConnect = async () => {
    // The confirmed country answer is saved into the household's
    // sheet settings now that a sheet exists (C107). If a save is
    // refused (say, an identity-less first connect), the choice stays
    // on this device and can be set again in Settings → Country and
    // money — setup itself must not fail over it.
    const saved = readSavedCountryChoice();
    if (saved) {
      for (const [key, value] of [
        ["country", saved.countryId],
        ["currency", saved.currency],
        ["second_currency", saved.secondCurrency],
        ["number_style", saved.numberStyle ?? ""],
        ["date_style", saved.dateStyle ?? ""],
        ["pay_schedule", saved.paySchedule ?? ""],
      ] as const) {
        try {
          await api.saveSetting({ key, value });
        } catch {
          // Left for Settings; see the note above.
        }
      }
    }
    await openBudget();
  };

  if (step === "start") {
    return (
      <div className="flex min-h-dvh flex-col items-center px-4 py-10 min-[500px]:px-6">
        <div className="flex w-full max-w-[560px] flex-col gap-5">
          <Brand />
          <section className="card px-5 py-6 min-[500px]:px-6">
            <h1 className="t-headline-lg text-on-surface">Is there a budget already?</h1>
            <p className="t-body mt-1.5 text-on-surface-muted">A budget lives in one Google Sheet. Partners use the same one.</p>
            <div className="mt-5 flex flex-col gap-3">
              {(
                [
                  ["country", "Start a new budget", "A few questions, then the app makes the sheet for you."],
                  ["join", "Join a budget that exists", "Your partner made one, or you have one from another copy. You need its link."],
                ] as const
              ).map(([to, title, text]) => (
                <button
                  key={to}
                  type="button"
                  onClick={() => goTo(to)}
                  className="flex min-h-16 items-center justify-between gap-3 rounded-control border border-outline px-4 py-3 text-left hover:bg-surface-subtle"
                >
                  <span>
                    <span className="t-body-strong block text-on-surface">{title}</span>
                    <span className="t-body-sm block text-on-surface-muted">{text}</span>
                  </span>
                  <ChevronRight size={18} aria-hidden className="shrink-0 text-on-surface-muted" />
                </button>
              ))}
            </div>
          </section>
          <VideoLink href={VIDEOS} className="self-center">
            New here? Watch the video
          </VideoLink>
        </div>
      </div>
    );
  }
  if (step === "country") {
    return <CountrySetupStandalone onConfirm={confirmCountry} onBack={() => setStep(choice ? "sheet" : "start")} />;
  }

  const example = choice ? examplePlanFor(choice.countryId, choice.currency) : null;
  const create = async () => {
    setBusy("create");
    setError("");
    try {
      await api.createWorkbook({
        name: sheetName,
        householdName: household,
        setupAnswers: answers,
        country: choice?.countryId ?? "",
        currency: choice?.currency ?? "",
        examplePlan: wantsExample && example !== null,
      });
      // Muse doesn't tell the app who this is. Left empty, the server refuses it, and that is no reason to stop.
      // The platform build takes no "only when something was typed" around this call (M191).
      await api.setWriterId({ writerId: firstName }).catch(() => undefined);
      await afterConnect();
    } catch (e) {
      setError(e instanceof Error ? e.message : "The new sheet couldn't be created just now. Check your connection and try again.");
    } finally {
      setBusy(null);
    }
  };

  const connect = async () => {
    setBusy("connect");
    setError("");
    try {
      await api.saveDeploymentConfig({ workbook: workbook.trim() });
      // The sheet knows its country, currency and the rest. Nothing chosen here goes in.
      await openBudget();
    } catch (e) {
      setError(whyNotOpened(e instanceof Error ? e.message : ""));
    } finally {
      setBusy(null);
    }
  };

  const back = (
    <button
      type="button"
      onClick={() => goTo("start")}
      disabled={busy !== null}
      className="t-label mb-2 min-h-11 text-primary hover:underline"
    >
      Back
    </button>
  );
  if (step === "join") {
    return (
      <div className="mx-auto w-full max-w-2xl px-5 pt-6 pb-16">
        {back}
        <h1 className="t-headline-lg text-on-surface">Join a budget</h1>
        <Section title="The link to the budget">
          <p className="t-body text-on-surface-muted">
            Your partner copies it in their app under Settings, “Google Sheet”, and shares the sheet with you as an editor. The country, the
            currency, the categories and all amounts come with it.
          </p>
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              void connect();
            }}
          >
            <label className="flex flex-col gap-1">
              <span className="t-label text-on-surface">Link to the budget sheet</span>
              <input
                {...FIELDS.saveDeploymentConfig.workbook}
                value={workbook}
                onChange={(e) => setWorkbook(e.target.value)}
                required
                className="t-body min-h-11 rounded-control border border-outline bg-surface px-3 text-on-surface"
              />
            </label>
            <Button type="submit" look="main" disabled={busy !== null}>
              {busy === "connect" ? "Reading it…" : "Connect"}
            </Button>
            {error && busy === null && (
              <p role="alert" className="t-body text-error">
                {error}
              </p>
            )}
          </form>
        </Section>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-2xl px-5 pt-6 pb-16">
      {back}
      <h1 className="t-headline-lg text-on-surface">Start your budget</h1>
      <p className="t-body mt-2 text-on-surface-muted">Everything is kept in one private Google Sheet in your own Google Drive.</p>
      {choice && (
        <p className="t-body mt-2 text-on-surface-muted">
          {countryById(choice.countryId)?.name ?? choice.countryId} · {choice.currency}
          {choice.secondCurrency ? ` and ${choice.secondCurrency}` : ""}.{" "}
          <button type="button" className="t-label text-primary hover:underline" onClick={() => setStep("country")}>
            Change
          </button>
        </p>
      )}

      <Section title="Make a new sheet">
        <p className="t-body text-on-surface-muted">The app makes the sheet with a set of usual categories. You never need to open it.</p>
        <label className="flex flex-col gap-1">
          <span className="t-label text-on-surface">Your first name</span>
          <input
            {...FIELDS.setWriterId.writerId}
            value={firstName}
            onChange={(e) => setFirstName(e.target.value)}
            className="t-body min-h-11 rounded-control border border-outline bg-surface px-3 text-on-surface"
          />
          <span className="t-body-sm text-on-surface-muted">Shows whose change it was. You can leave it empty.</span>
        </label>
        <label className="flex flex-col gap-1">
          <span className="t-label text-on-surface">What is your household called?</span>
          <input
            {...FIELDS.createWorkbook.householdName}
            value={household}
            placeholder="Garden Street family"
            onChange={(e) => setHousehold(e.target.value)}
            className="t-body min-h-11 rounded-control border border-outline bg-surface px-3 text-on-surface"
          />
          <span className="t-body-sm text-on-surface-muted">Shown as “{budgetName(household)}”. You can leave it empty.</span>
        </label>
        <label className="flex flex-col gap-1">
          <span className="t-label text-on-surface">Name of the sheet</span>
          <input
            {...FIELDS.createWorkbook.name}
            value={sheetName}
            onChange={(e) => setSheetName(e.target.value)}
            className="t-body min-h-11 rounded-control border border-outline bg-surface px-3 text-on-surface"
          />
        </label>
        <fieldset>
          <legend className="t-label text-on-surface">Four quick questions</legend>
          <p className="t-body-sm mt-1 text-on-surface-muted">
            They switch on the categories that fit your home. You can change every one later.
          </p>
          {(
            [
              {
                key: "home",
                label: "Do you rent or own?",
                options: [
                  ["rent", "Rent"],
                  ["own", "Own"],
                ],
              },
              {
                key: "car",
                label: "Is there a car?",
                options: [
                  [true, "Yes"],
                  [false, "No"],
                ],
              },
              {
                key: "kids",
                label: "Any kids?",
                options: [
                  [true, "Yes"],
                  [false, "No"],
                ],
              },
              {
                key: "pets",
                label: "Any pets?",
                options: [
                  [true, "Yes"],
                  [false, "No"],
                ],
              },
            ] as const
          ).map((q) => (
            <div key={q.key} className="mt-3 flex min-h-11 flex-wrap items-center justify-between gap-3">
              <span>{q.label}</span>
              <span className="inline-flex items-center gap-2" role="group" aria-label={q.label}>
                {q.options.map(([value, label]) => {
                  const current = answers[q.key];
                  const on = current === value;
                  return (
                    <button
                      key={label}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setAnswers((a) => ({ ...a, [q.key]: on ? null : value }))}
                      className={`t-label min-h-10 rounded-control px-4 ${on ? "bg-primary text-white" : "border border-outline bg-surface text-on-surface"}`}
                    >
                      {label}
                    </button>
                  );
                })}
              </span>
            </div>
          ))}
        </fieldset>
        {example && choice && (
          <ExampleChoice
            on={wantsExample}
            onChange={setWantsExample}
            lines={linesFor(example, answers)}
            things={thingsFor(example, answers)}
            countryId={choice.countryId}
            currency={choice.currency}
          />
        )}
        <Button look="main" disabled={busy !== null} onClick={() => void create()}>
          {busy === "create" ? "Making your sheet, about half a minute…" : "Make the sheet"}
        </Button>
        {error && busy === null && (
          <p role="alert" className="t-body text-error">
            {error}
          </p>
        )}
      </Section>
    </div>
  );
}

/** The example plan or an empty one, with all that is in it to look at first. */
export function ExampleChoice({
  on,
  onChange,
  lines,
  things,
  countryId,
  currency,
  recommended = true,
}: {
  on: boolean;
  onChange: (on: boolean) => void;
  lines: ExampleLine[];
  things: ExampleThing[];
  countryId: string;
  currency: string;
  /** In first setup: chosen for people, and fitted to the four answers. */
  recommended?: boolean;
}) {
  const money = (n: number) => formatCcy(n * 100, currency);
  return (
    <fieldset>
      <legend className="t-label text-on-surface">What the budget starts with</legend>
      {(
        [
          [
            true,
            "An example plan",
            `Amounts and listed items for a household${recommended ? ", fitted to your answers" : ""}: about ${money(monthOfPlan(lines))} a month. Also example accounts and things you own, worth ${money(worthOf(things))} together. They are examples. Change them to yours.`,
          ],
          [false, "Categories only", "You fill in every amount yourself."],
        ] as const
      ).map(([value, title, text]) => (
        <label
          key={title}
          className={`mt-3 flex cursor-pointer items-start gap-3 rounded-control border px-4 py-3 ${on === value ? "border-primary bg-primary-container/40" : "border-outline"}`}
        >
          <input type="radio" name="starts-with" checked={on === value} onChange={() => onChange(value)} className="mt-1 accent-primary" />
          <span>
            <span className="t-body-strong block text-on-surface">
              {title}
              {value && recommended && <span className="t-label text-primary"> Recommended</span>}
            </span>
            <span className="t-body-sm block text-on-surface-muted">{text}</span>
          </span>
        </label>
      ))}
      <details className="mt-3">
        <summary className="t-label flex min-h-11 cursor-pointer items-center text-primary">See what is in the example plan</summary>
        <ul className="divide-y divide-outline-variant">
          {lines.map((l) => (
            <li key={l.id} className="py-2">
              <span className="t-body flex justify-between gap-3 text-on-surface">
                <span>{exampleName(l.id, countryId)}</span>
                <span className="num shrink-0">{l.month ? money(l.month) : `${money(l.year ?? 0)} a year`}</span>
              </span>
              {l.items?.map((i) => (
                <span key={i.name} className="t-body-sm flex justify-between gap-3 pl-4 text-on-surface-muted">
                  <span>{i.name}</span>
                  <span className="num shrink-0">{money(i.amount)}</span>
                </span>
              ))}
            </li>
          ))}
        </ul>
        <h3 className="t-label mt-4 text-on-surface">What you own and owe</h3>
        <ul className="divide-y divide-outline-variant">
          {things.map((t) => (
            <li key={t.id} className="t-body flex justify-between gap-3 py-2 text-on-surface">
              <span>{t.name}</span>
              <span className="num shrink-0">{money(t.kind === "debt" ? -t.amount : t.amount)}</span>
            </li>
          ))}
        </ul>
      </details>
    </fieldset>
  );
}

/** Shown when the workbooks are connected but hold no transactions yet. */
export function FirstRun({ onDone }: { onDone: () => void }) {
  const nav = useNav();
  const qc = useQueryClient();
  const example = useData().settings.example_plan === "yes";
  const [busy, setBusy] = useState(false);
  const [sampleOn, setSampleOn] = useState(false);
  const [error, setError] = useState("");

  const addSample = async () => {
    setBusy(true);
    try {
      await api.seedSampleData({});
      setSampleOn(true);
      await qc.invalidateQueries({ queryKey: ["data"] });
    } catch (e) {
      setError(e instanceof Error ? e.message : "The sample data couldn't be added just now.");
    } finally {
      setBusy(false);
    }
  };

  const removeSample = async () => {
    setBusy(true);
    try {
      await api.removeSampleData({});
      setSampleOn(false);
      await qc.invalidateQueries({ queryKey: ["data"] });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-2xl px-5 pt-10 pb-16">
      <h1 className="t-headline-lg text-on-surface">Your budget is ready</h1>
      <p className="t-body mt-2 text-on-surface-muted">Four things make it yours. In any order, and none has to be finished today.</p>
      <Section title="Set it up">
        <ol className="flex flex-col divide-y divide-outline-variant">
          {(
            [
              example
                ? [
                    "Your accounts",
                    "Change the example accounts and things to yours, or remove them and add your own.",
                    { page: "accounts" },
                  ]
                : ["Your accounts", "Add them by hand, bring in a statement, or connect a bank through Muse.", { page: "accounts" }],
              [
                "Your paychecks",
                "How often you are paid and what is taken out. The app works out the months.",
                { page: "income", setup: true },
              ],
              example
                ? ["Your monthly amounts", "Go through the example amounts and change them to yours.", { page: "budget" }]
                : ["Your monthly amounts", "What you plan for each category.", { page: "budget" }],
              [
                "Help from Muse",
                "It suggests where new purchases belong. Say yes to start, or turn it off.",
                { page: "settings", section: "muse" },
              ],
            ] as [string, string, Route][]
          ).map(([title, text, route], i) => (
            <li key={title} className="flex items-center gap-3 py-3">
              <span className="t-label num flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary-container text-on-primary-container">
                {i + 1}
              </span>
              <span className="min-w-0 flex-1">
                <span className="t-body block font-semibold text-on-surface">{title}</span>
                <span className="t-body-sm block text-on-surface-muted">{text}</span>
              </span>
              <Button
                onClick={() => {
                  onDone();
                  nav.go(route);
                }}
              >
                Start
              </Button>
            </li>
          ))}
        </ol>
        <button type="button" onClick={onDone} className="t-label self-start text-primary hover:underline">
          Skip and open the app
        </button>
      </Section>
      <Section title="Or look around first">
        <p className="t-body text-on-surface-muted">
          A made-up month with a shop, a few charges and a goal. It is marked as sample data, and one tap takes it out again.
        </p>
        {sampleOn ? (
          <div className="flex flex-wrap gap-3">
            <Button look="main" onClick={onDone}>
              Look around
            </Button>
            <Button look="danger" disabled={busy} onClick={() => void removeSample()}>
              Remove the sample data
            </Button>
          </div>
        ) : (
          <Button className="self-start" disabled={busy} onClick={() => void addSample()}>
            {busy ? "Adding…" : "Add sample data"}
          </Button>
        )}
        {error && (
          <p role="alert" className="t-body text-error">
            {error}
          </p>
        )}
      </Section>
    </div>
  );
}
