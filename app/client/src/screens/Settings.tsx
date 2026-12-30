import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "@space/server/actions";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Database,
  FilePlus2,
  FlaskConical,
  GripVertical,
  History,
  Info,
  Link2,
  type LucideProps,
  MessageSquare,
  Palette,
  Plus,
  RefreshCw,
  Shapes,
  Sparkles,
  Trash2,
  TriangleAlert,
  Type,
  UserPlus,
  Wallet,
} from "lucide-react";
import { type ComponentType, Fragment, type ReactNode, useMemo, useRef, useState } from "react";
import { annualInfoOf, basePlannedCents, hasSampleData, kindOf, mainCurrencyOf, rateFor } from "../adapter";
import { api } from "../api";
import { SHEET_NAME, VERSION } from "../build";
import { countryById } from "../countries";
import { currencyName, currencySymbol, currencyWords, rateQuote, storedRateFromQuote } from "../currency";
import { forgetCopy, useAct, useData, useMonth, useSync } from "../data";
import { readDemoHousehold } from "../demo-household";
import { CatTile, GroupTile, PageHeader, PrimaryButton, ViewBySwitch } from "../design";
import { FileMade, type Made, makeFile, startDownload } from "../download";
import { examplePlanFor, linesFor, thingsFor } from "../exampleplan";
import { GROUPS_SETTING_KEY, type GroupDef, groupIdOf, groupsOf, serializeGroups } from "../groups";
import { dateLocale } from "../household-style";
import { budgetName } from "../invite";
import { formatMoney, formatMoneyCcy, toCents } from "../money";
import { applyLook, LOOKS, type Look, savedLook, useNav } from "../nav";
import { SAMPLE_GONE } from "../notices";
import { patchCategoryFields, patchMergeCategories, patchNewCategory, patchSaveRate, patchSetPlan, patchSetting } from "../optimistic";
import { CategoryPicker, KIND_ORDER, kindSortIndex } from "../pickers";
import { versionName } from "../release";
import { shortMonthLabel } from "../say";
import { CurrencySelect } from "../searchlist";
import { AmountField, Button, Chips, EmptyState, parseAmountInput, Sheet, SheetFoot, Switch, TextButton, useToast } from "../ui";
import { About } from "../update";
import { useKept, useViewBy } from "../viewby";
import { MuseHelp } from "./Ideas";
import { Invite, Refer } from "./Invite";
import { openFeedback } from "./Messages";
import { RulesScreen } from "./Rules";
import { ExampleChoice } from "./Setup";

const FIELDS = actionFields<typeof Actions>();

export type SettingsSection =
  "categories" | "rules" | "household" | "connections" | "backup" | "activity" | "about" | "muse" | "invite" | "refer";

/** A Settings card with an icon (C71): every Settings page is built
 *  from these, so the pages share one look — a white card, a small
 *  tinted icon tile beside the title, then the content. */
function SettingsCard({ icon: Icon, title, children }: { icon: ComponentType<LucideProps>; title: string; children: ReactNode }) {
  return (
    <section className="card mt-4 flex break-inside-avoid flex-col gap-3 p-4 min-[900px]:mt-5 min-[900px]:p-5">
      <div className="flex min-h-8 items-center gap-2.5">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control bg-primary-container text-on-primary-container">
          <Icon size={17} aria-hidden />
        </span>
        <h2 className="t-title text-on-surface">{title}</h2>
      </div>
      {children}
    </section>
  );
}

const KIND_LABEL: Record<string, string> = {
  bill: "Monthly bills",
  everyday: "Everyday spending",
  annual: "Non-Monthly/Annual",
  irregular: "Non-Monthly/Annual",
  saving: "Saving",
  income: "Income",
  transfer: "Transfers",
};

export function Settings({ section }: { section?: SettingsSection }) {
  if (section === "categories") return <CategoriesManager />;
  if (section === "rules") return <RulesScreen />;
  if (section === "activity") return <ActivityLog />;
  if (section === "backup") return <BackupRestore />;
  if (section === "about") return <About />;
  if (section === "muse") return <MuseHelp />;
  if (section === "invite") return <Invite />;
  if (section === "refer") return <Refer />;
  if (section === "connections") return <Connections />;
  return <SettingsHome />;
}

function SettingsHome() {
  const data = useData();
  const { today } = useMonth();
  const nav = useNav();
  const act = useAct();
  const [yearOpen, setYearOpen] = useState(false);
  const [removeYearOpen, setRemoveYearOpen] = useState(false);
  const [disconnectOpen, setDisconnectOpen] = useState(false);
  const [look, setLook] = useState<Look>(() => savedLook());
  const [writerName, setWriterName] = useState(data.writerId === "owner-app" ? "" : data.writerId);
  const [household, setHousehold] = useState(data.settings.household_name ?? "");
  const mine = useMine();
  const dailyQ = useQuery({ queryKey: ["daily-message"], queryFn: () => api.getDailyMessage({ household: readDemoHousehold() }) });
  const thisYear = today.slice(0, 4); // the plan to copy from
  const nextYear = String(Number(thisYear) + 1);
  // Q17: a started year can be taken back while nothing in it has been
  // edited — the server refuses once a plan change lands in that year.
  const startedNext = data.planYears.includes(Number(nextYear));

  return (
    <>
      <PageHeader onBack={nav.back}>Settings</PageHeader>

      {/* Two columns on desktop (C71), so Settings is a page of cards,
          not one long list. */}
      <div className="min-[900px]:mt-5 min-[900px]:columns-2 min-[900px]:gap-x-5 min-[900px]:[&>section]:mt-0 min-[900px]:[&>section]:mb-5">
        {hasSampleData(data) && (
          <SettingsCard icon={FlaskConical} title="Sample data">
            <p className="text-sm text-[var(--ink-2)]">The made-up account, purchases and goal from the first setup are still here.</p>
            <Button className="mt-2" onClick={() => void act(() => api.removeSampleData({}), { toast: SAMPLE_GONE })}>
              Remove the sample data
            </Button>
          </SettingsCard>
        )}

        <SettingsCard icon={Palette} title="How it looks">
          <p className="text-sm text-[var(--ink-2)]">Yours alone: a partner can choose another.</p>
          <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Look">
            {LOOKS.map((l) => (
              <Button
                key={l.id}
                look={look === l.id ? "main" : "plain"}
                aria-pressed={look === l.id}
                onClick={() => {
                  setLook(l.id);
                  applyLook(l.id);
                }}
              >
                {l.name}
              </Button>
            ))}
          </div>
        </SettingsCard>

        <SettingsCard icon={Wallet} title="The budget">
          <SettingsLink
            label="Categories"
            hint="Add, rename, merge, turn rollover on"
            onClick={() => nav.go({ page: "settings", section: "categories" })}
          />
          <SettingsLink
            label="Rules"
            hint="How purchases get filed on their own"
            onClick={() => nav.go({ page: "settings", section: "rules" })}
          />
          <SettingsLink
            label={`Start ${nextYear}`}
            hint="Copies category names and monthly amounts, nothing else"
            onClick={() => setYearOpen(true)}
          />
          {startedNext && (
            <SettingsLink
              label={`Remove ${nextYear}`}
              hint="Takes back the year you started — only while nothing in it has been edited"
              onClick={() => setRemoveYearOpen(true)}
            />
          )}
          <SettingsLink
            label="Close a month"
            hint="Move what's left, check transfers, finish up"
            onClick={() => nav.go({ page: "close-month" })}
          />
        </SettingsCard>

        <CountryAndMoney />

        <SettingsCard icon={MessageSquare} title="Today's message">
          <p>{dailyQ.data?.text ? dailyQ.data.text : "Nothing needs you today."}</p>
          <p className="text-sm text-[var(--ink-2)]">
            One message a day, only when something needs you — written by the app from the numbers, never an AI.
          </p>
        </SettingsCard>

        <SettingsCard icon={Sparkles} title="Help from Muse">
          <SettingsLink
            label="Suggestions for new purchases"
            hint="Once a day, and only suggestions. Turn it off any time"
            onClick={() => nav.go({ page: "settings", section: "muse" })}
          />
        </SettingsCard>

        <SettingsCard icon={RefreshCw} title="Sync">
          <label className="block">
            <span className="font-semibold">Your first name</span>
            <span className="block text-sm font-normal text-[var(--ink-2)]">
              Your saves carry it in the sheet's Sync tab, so that you both see whose they are. Each of you has your own.
            </span>
            <span className="mt-1 flex gap-2">
              <input
                {...FIELDS.setWriterId.writerId}
                aria-label="Your first name"
                value={writerName}
                onChange={(e) => setWriterName(e.target.value)}
                className="min-h-11 min-w-0 flex-1 rounded-control border border-outline-variant bg-surface px-3 text-on-surface outline-none focus:border-primary text-base"
              />
              <Button onClick={() => void act(() => api.setWriterId({ writerId: writerName }), { toast: "Name saved." })}>Save</Button>
            </span>
          </label>
          <SettingsLink label="Google Sheet" hint="What's waiting, what failed, what was saved" onClick={() => nav.go({ page: "sheet" })} />
        </SettingsCard>

        <SettingsCard icon={Type} title="Section names">
          <p className="text-sm text-[var(--ink-2)]">
            The parts of the budget. Each name saves by itself when you leave the box — renaming changes it everywhere, for both of you.
          </p>
          {(["bill", "everyday", "nonmonthly", "saving"] as const).map((kind) => (
            <SectionNameRow key={kind} kind={kind} current={data.settings[`section_${kind}`] ?? ""} />
          ))}
        </SettingsCard>

        <SettingsCard icon={UserPlus} title="Your household">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void act(() => api.saveSetting({ key: "household_name", value: household.trim() }), {
                optimistic: (d) => patchSetting(d, "household_name", household.trim()),
                toast: "Name saved.",
              });
            }}
          >
            <label className="block">
              <span className="font-semibold">What your household is called</span>
              <span className="block text-sm font-normal text-[var(--ink-2)]">Shown as “{budgetName(household)}”, for both of you.</span>
              <span className="mt-1 flex gap-2">
                <input
                  {...FIELDS.saveSetting.value}
                  aria-label="What your household is called"
                  value={household}
                  placeholder="Garden Street family"
                  onChange={(e) => setHousehold(e.target.value.slice(0, 40))}
                  className="min-h-11 min-w-0 flex-1 rounded-control border border-outline-variant bg-surface px-3 text-on-surface outline-none focus:border-primary text-base"
                />
                <Button type="submit">Save</Button>
              </span>
            </label>
          </form>
          <SettingsLink
            label="Invite your partner"
            hint="Share this app, or send the link to the sheet"
            onClick={() => nav.go({ page: "settings", section: "invite" })}
          />
          <SettingsLink
            label="Tell a friend"
            hint="Send the install line. Nothing of your budget goes along"
            onClick={() => nav.go({ page: "settings", section: "refer" })}
          />
        </SettingsCard>

        <SettingsCard icon={Database} title="Your data">
          <SettingsLink
            label="Connections"
            hint="The one sheet this app reads and writes"
            onClick={() => nav.go({ page: "settings", section: "connections" })}
          />
          <SettingsLink
            label="Backup and restore"
            hint="Download everything as files, or bring a backup back"
            onClick={() => nav.go({ page: "settings", section: "backup" })}
          />
          <SettingsLink label="Activity" hint="Every change, with Undo" onClick={() => nav.go({ page: "settings", section: "activity" })} />
          <p className="text-sm text-[var(--ink-2)]">
            Everything comes from your one sheet{data.workbookTitle ? <>, “{data.workbookTitle}”</> : ""}; a working copy sits on this
            device and is refreshed from it. The app sends your data nowhere else. If you let Muse help, it looks at recent purchases
            itself.
          </p>
        </SettingsCard>

        <SettingsCard icon={Info} title="About">
          <SettingsLink
            label={versionName(VERSION)}
            hint="What's new, updates and all versions"
            onClick={() => nav.go({ page: "settings", section: "about" })}
          />
          <SettingsLink label="Send feedback" hint="An idea, or something that is wrong" onClick={openFeedback} />
        </SettingsCard>

        {mine && (
          <SettingsCard icon={TriangleAlert} title="Danger area">
            <div>
              <Button look="danger" onClick={() => setDisconnectOpen(true)}>
                Disconnect and delete my data
              </Button>
              <p className="mt-2 text-sm text-[var(--ink-2)]">
                Removes the working copy on this device and forgets which sheet the app uses. The sheet itself is not deleted.
              </p>
            </div>
          </SettingsCard>
        )}
      </div>

      <StartNextYear open={yearOpen} onClose={() => setYearOpen(false)} year={nextYear} fromYear={thisYear} />
      <Sheet title={`Remove ${nextYear}`} open={removeYearOpen} onClose={() => setRemoveYearOpen(false)}>
        <p>
          This deletes the {nextYear} plan and income tabs and unlinks their lines. It only works while no plan amount in {nextYear} has
          been edited since the year was started — if one has, you'll be told and nothing is removed.
        </p>
        <div className="mt-5 flex gap-3">
          <Button
            look="danger"
            onClick={() =>
              void act(() => api.removeStartedYear({ year: Number(nextYear) }), { toast: `${nextYear} removed.` }).then((r) => {
                if (r) setRemoveYearOpen(false);
              })
            }
          >
            Remove {nextYear}
          </Button>
          <Button onClick={() => setRemoveYearOpen(false)}>Keep it</Button>
        </div>
      </Sheet>
      <Sheet title="Disconnect and delete my data" open={disconnectOpen} onClose={() => setDisconnectOpen(false)}>
        <p>
          The app will forget the sheet's address and delete its working copy from this device. Your sheet, and everything in it, stays
          exactly as it is.
        </p>
        <div className="mt-5 flex gap-3">
          <Button
            look="danger"
            onClick={() =>
              void act(() => api.disconnectAndDelete({}), {}).then((done) => {
                if (!done) return; // it failed, and said so
                forgetCopy();
                window.location.reload();
              })
            }
          >
            Delete my data here
          </Button>
          <Button onClick={() => setDisconnectOpen(false)}>Keep everything</Button>
        </div>
      </Sheet>
    </>
  );
}

/** A quoted rate's number, the way a person would write it: whole
 *  numbers plain, small ones with enough decimals to be exact. */
const fmtQuoteValue = (v: number): string => (v <= 0 ? "" : String(Number(v.toFixed(v >= 100 ? 2 : v >= 1 ? 4 : 6))));

/** Country and money (C104): the main currency every total is shown
 *  in, an optional second currency shown beside net worth, and the
 *  exchange rates — today's from Frankfurter, each month keeping the
 *  rate it had, any of them fixable by hand. Changing a currency here
 *  changes only what is shown; stored amounts never move, and changing
 *  back loses nothing. */
function CountryAndMoney() {
  const data = useData();
  const act = useAct();
  const nav = useNav();
  const { month } = useMonth();
  const main = mainCurrencyOf(data);
  const second = data.settings.second_currency ?? "";
  const [rateCcy, setRateCcy] = useState("");
  const [rateMonth, setRateMonth] = useState(month);
  const [rateText, setRateText] = useState("");
  const [rateError, setRateError] = useState("");
  const [fetching, setFetching] = useState(false);
  // C124: one row per setting, each opening its own sheet.
  const [moneySheet, setMoneySheet] = useState<null | "rates">(null);

  const heldCurrencies = useMemo(() => {
    const set = new Set<string>();
    for (const a of data.accounts) if (a.currency) set.add(a.currency.toUpperCase());
    for (const h of data.holdings) if (h.currency) set.add(h.currency.toUpperCase());
    for (const o of data.owed) if (o.status === "open" && o.currency) set.add(o.currency.toUpperCase());
    if (second) set.add(second.toUpperCase());
    set.delete(main);
    set.delete("USD");
    return [...set].sort();
  }, [data, main, second]);
  const formCcy = rateCcy || heldCurrencies[0] || "";
  const recentRates = useMemo(
    () => [...data.rates].sort((a, b) => b.month.localeCompare(a.month) || a.currency.localeCompare(b.currency)).slice(0, 8),
    [data.rates],
  );

  // C119a: the rate is asked in the person's own terms — the main
  // currency against the other one, in the direction with the larger
  // number ("1 USD = ₹ …", also when the rupee is the main currency)
  // — and converted to the stored per-USD rate only when saving.
  const quote = formCcy ? rateQuote(main, formCcy, rateFor(data, rateMonth, main), rateFor(data, rateMonth, formCcy)) : null;
  const saveRate = async () => {
    const typed = Number(rateText);
    if (!formCcy || !quote) {
      setRateError("Choose a currency first.");
      return;
    }
    if (!Number.isFinite(typed) || typed <= 0) {
      setRateError(`Enter the rate: how many ${quote.to} make one ${quote.from}.`);
      return;
    }
    const stored = storedRateFromQuote(quote, main, formCcy, typed, rateFor(data, rateMonth, main));
    if (stored == null) {
      setRateError(`There is no rate for ${main} yet, so this one cannot be worked out. Fix a rate for ${main} against US dollars first.`);
      return;
    }
    setRateError("");
    const rate = Number(stored.toFixed(6));
    const r = await act(() => api.saveRate({ month: rateMonth, currency: formCcy, rate }), {
      toast: `Rate saved: 1 ${quote.from} = ${rateText} ${quote.to} for ${shortMonthLabel(rateMonth)}.`,
      optimistic: (d) => patchSaveRate(d, { month: rateMonth, currency: formCcy, rate }),
    });
    if (r) setRateText("");
  };

  const toast = useToast();
  const fetchRates = async () => {
    setFetching(true);
    const r = await act(() => api.refreshFxRates({}), {});
    setFetching(false);
    if (r) {
      const backfilled = r.backfilled ?? 0;
      toast(
        r.skipped
          ? "Today's rates are already saved — they are fetched once a day."
          : r.fetched + backfilled > 0
            ? `Saved ${r.fetched + backfilled} rate${r.fetched + backfilled === 1 ? "" : "s"} from Frankfurter${backfilled > 0 ? `, ${backfilled} of ${backfilled === 1 ? "it" : "them"} for a past month` : ""}.`
            : "No foreign currencies to price right now.",
      );
    }
  };

  const selectCls = "min-h-11 w-full rounded-control border border-[var(--outline)] bg-transparent px-2 text-base";
  const country = countryById(data.settings.country);
  const home = [country && country.id !== "simple" ? country.name : "", currencyWords(main)].filter(Boolean).join(", ");
  // C133 point 6: the hint names EVERY currency in use, not just
  // the first — choosing NOK as the second currency must not leave
  // the line reading "1 USD = 94 INR".
  const rateRowValue = (() => {
    if (heldCurrencies.length === 0) return "Only the main currency";
    return heldCurrencies.join(", ");
  })();
  return (
    <SettingsCard icon={Wallet} title="Country and money">
      {/* One page holds all of it: country, both currencies, numbers, dates and pay. */}
      <SettingsLink label="Country, currency, numbers and dates" hint={home} onClick={() => nav.go({ page: "country-setup" })} />
      <SettingsLink label="Exchange rates" hint={rateRowValue} onClick={() => setMoneySheet("rates")} />

      <Sheet title="Exchange rates" open={moneySheet === "rates"} onClose={() => setMoneySheet(null)}>
        <p className="text-sm text-[var(--ink-2)]">
          One line for each currency in use; each month keeps the rate it had. A currency with no rate keeps its own amount on screen and is
          not in the total — fix one by hand below.
        </p>
        {heldCurrencies.length > 0 && (
          <ul className="mt-2 flex flex-col gap-1">
            {heldCurrencies.map((c) => {
              const r = rateFor(data, month, c);
              // The latest saved line for this currency carries its
              // date and source.
              const latest = [...data.rates]
                .filter((x) => x.currency.toUpperCase() === c)
                .sort((x, y) => y.month.localeCompare(x.month))[0];
              // A row for the main currency itself quotes against the
              // dollar pivot — "1 INR = 1 INR" would say nothing.
              const q = c === main ? rateQuote("USD", c, 1, r) : rateQuote(main, c, rateFor(data, month, main), r);
              return (
                <li key={c} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-sm">
                  <span className="whitespace-nowrap">
                    {c} — {currencyName(c)}
                  </span>
                  <span className="num whitespace-nowrap text-[var(--ink-2)]">
                    {r == null
                      ? "no rate yet — not in the total"
                      : `1 ${q.from} = ${fmtQuoteValue(q.value)} ${q.to}${latest ? ` · ${shortMonthLabel(latest.month)} · ${latest.source || "rate"}` : ` (${shortMonthLabel(month)})`}`}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
        <div className="mt-2">
          <Button onClick={() => void fetchRates()} disabled={fetching}>
            {fetching ? "Getting rates…" : "Get today's rates"}
          </Button>
        </div>
        {recentRates.length > 0 && (
          <ul className="mt-3 flex flex-col gap-1 border-t border-[var(--rule)] pt-2">
            {recentRates.map((r, i) => {
              const q =
                r.currency === main
                  ? rateQuote("USD", r.currency, 1, r.rate)
                  : rateQuote(main, r.currency, rateFor(data, r.month, main), r.rate);
              return (
                <li
                  key={`${r.month}-${r.currency}-${i}`}
                  className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-sm"
                >
                  {/* C123: the month (and the quote) never breaks in
                      the middle of a word — a narrow row wraps
                      BETWEEN the two parts instead. */}
                  <span className="whitespace-nowrap">
                    {r.currency} · {shortMonthLabel(r.month)}
                  </span>
                  <span className="num whitespace-nowrap text-[var(--ink-2)]">
                    1 {q.from} = {fmtQuoteValue(q.value)} {q.to} — {r.source || "rate"}
                  </span>
                </li>
              );
            })}
          </ul>
        )}

        <div className="mt-4 border-t border-[var(--rule)] pt-3">
          <p className="font-semibold">Fix a rate by hand</p>
          <p className="text-sm text-[var(--ink-2)]">
            For one currency and one month. A rate fixed by hand is never overwritten by the daily fetch.
          </p>
          <div className="mt-2 grid grid-cols-1 items-end gap-2 min-[480px]:grid-cols-2">
            <div className="min-w-0">
              <CurrencySelect
                label="Currency for the hand-fixed rate"
                value={formCcy}
                exclude={["USD", main]}
                own={heldCurrencies}
                onChange={setRateCcy}
              />
            </div>
            <label className="block min-w-0">
              <span className="sr-only">Month for the hand-fixed rate</span>
              <input
                {...FIELDS.saveRate.month}
                type="month"
                aria-label="Month for the hand-fixed rate"
                className={`${selectCls} w-full min-w-0`}
                value={rateMonth}
                onChange={(e) => setRateMonth(e.target.value)}
              />
            </label>
            <label className="block min-w-0 min-[480px]:col-span-2">
              <span className="sr-only">{quote ? `Rate: how many ${quote.to} make one ${quote.from}` : "Rate"}</span>
              <span className="flex min-h-11 items-center gap-1.5 rounded-control border border-[var(--outline)] px-2">
                <span className="t-body shrink-0 whitespace-nowrap text-on-surface-muted">
                  1 {quote ? currencySymbol(quote.from) : main} =
                </span>
                <input
                  {...FIELDS.saveRate.rate}
                  type="number"
                  inputMode="decimal"
                  aria-label={quote ? `Rate: how many ${quote.to} make one ${quote.from}` : "Rate"}
                  className="t-body min-w-0 flex-1 bg-transparent outline-none"
                  value={rateText}
                  onChange={(e) => setRateText(e.target.value)}
                  placeholder={quote && quote.value > 0 ? fmtQuoteValue(quote.value) : ""}
                />
                <span className="t-body shrink-0 text-on-surface-muted">{quote ? currencySymbol(quote.to) : ""}</span>
              </span>
            </label>
          </div>
          {quote && (
            <p className="mt-1.5 text-sm text-[var(--ink-2)]">
              That reads: one {quote.from} is worth this many {quote.to} in {shortMonthLabel(rateMonth)}.
            </p>
          )}
          {rateError && <p className="mt-1 text-sm text-[var(--bad)]">{rateError}</p>}
          <div className="mt-2">
            <Button onClick={() => void saveRate()}>Save the rate</Button>
          </div>
          <p className="mt-2 text-sm text-[var(--ink-2)]">Amounts already stored are never changed by a rate; only the totals convert.</p>
        </div>
      </Sheet>
    </SettingsCard>
  );
}

function SettingsLink({ label, hint, onClick }: { label: string; hint: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-14 w-full items-center justify-between gap-3 border-b border-[var(--rule)] text-left"
    >
      <span>
        <span className="block font-semibold">{label}</span>
        <span className="block text-sm text-[var(--ink-2)]">{hint}</span>
      </span>
      <span aria-hidden className="text-xl text-[var(--ink-2)]">
        ›
      </span>
    </button>
  );
}

function StartNextYear({ open, onClose, year, fromYear }: { open: boolean; onClose: () => void; year: string; fromYear: string }) {
  const act = useAct();
  const [preview, setPreview] = useState<Awaited<ReturnType<typeof api.startNextYearPreview>> | null>(null);
  const [busy, setBusy] = useState(false);

  const [loadError, setLoadError] = useState("");
  const load = async () => {
    setBusy(true);
    setLoadError("");
    try {
      setPreview(await api.startNextYearPreview({ year: Number(fromYear) }));
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "That didn't go through.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet title={`Start ${year}`} open={open} onClose={onClose}>
      {!preview && (
        <>
          <p>
            Starting a new year copies category names and monthly amounts only. This month's edits, moves and balances don't carry over,
            except that categories with rollover on start January with what they have left.
          </p>
          <Button look="main" className="mt-4" disabled={busy} onClick={() => void load()}>
            {busy ? "Reading…" : "Show me what would be copied"}
          </Button>
        </>
      )}
      {loadError && (
        <p role="alert" className="mt-3 text-[var(--over)]">
          {loadError}
        </p>
      )}
      {preview && (
        <>
          <p className="font-semibold">
            {preview.lines.length} categories, {formatMoney(preview.lines.reduce((sum, l) => sum + l.monthlyCents, 0))} a month in total.
          </p>
          <ul className="mt-3 max-h-64 overflow-y-auto">
            {preview.lines.map((l) => {
              const opening = preview.rollover.find((r) => r.categoryId === l.categoryId);
              return (
                <li key={l.categoryId} className="flex min-h-10 items-center justify-between border-b border-[var(--rule)]">
                  <span>{l.name}</span>
                  <span className="num">
                    {formatMoney(l.monthlyCents)}
                    {opening && opening.decemberLeftCents > 0 ? ` · starts with ${formatMoney(opening.decemberLeftCents)}` : ""}
                  </span>
                </li>
              );
            })}
          </ul>
          <div className="mt-5 flex gap-3">
            <Button
              look="main"
              onClick={() =>
                void act(() => api.startNextYear({ year: Number(fromYear) }), { toast: `${year} is ready in the budget.` }).then((r) => {
                  if (r) onClose();
                })
              }
            >
              Start {year} with these
            </Button>
            <Button onClick={onClose}>Not yet</Button>
          </div>
        </>
      )}
    </Sheet>
  );
}

/** Whose app is it? A partner it is shared with changes the budget, not which sheet it uses (U60). */
function useMine(): boolean {
  return useQuery({ queryKey: ["bootstrap"], queryFn: () => api.getBootstrap({}) }).data?.mine !== false;
}

function Connections() {
  const data = useData();
  const mine = useMine();
  const nav = useNav();
  const act = useAct();
  const [workbook, setWorkbook] = useState("");
  const [sheetName, setSheetName] = useState(SHEET_NAME);
  const [ask, setAsk] = useState(false);
  // What the app is doing with a sheet right now, in words.
  const [doing, setDoing] = useState("");
  const saving = useSync().status === "saving";
  const still = doing !== "" || saving;
  const switchTo = async (what: string, run: () => Promise<unknown>): Promise<void> => {
    setDoing(what);
    await run();
    setDoing("");
  };
  const [wantsExample, setWantsExample] = useState(false);
  const country = data.settings.country ?? "";
  const currency = mainCurrencyOf(data);
  const example = examplePlanFor(country, currency);
  const create = async () => {
    setAsk(false);
    await act(
      async () => {
        const made = await api.createWorkbook({
          name: sheetName,
          replaceExisting: true,
          householdName: (data.settings.household_name ?? "").slice(0, 40),
          country,
          currency,
          examplePlan: wantsExample && example !== null,
        });
        // How this household reads numbers and dates goes along.
        for (const key of ["second_currency", "number_style", "date_style", "pay_schedule", "time_zone"]) {
          const value = data.settings[key];
          if (value) await api.saveSetting({ key, value });
        }
        return made;
      },
      { toast: "The new sheet is ready." },
    );
  };
  return (
    <>
      <PageHeader onBack={nav.back} backLabel="Settings">
        Connections
      </PageHeader>
      <p className="mt-2 text-[var(--ink-2)]">
        One Google Sheet{data.workbookTitle ? <> — “{data.workbookTitle}”</> : ""}. Its address is kept in the app's own settings, never in
        the app itself.
      </p>
      {mine && data.previousSheet !== "" && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-control border border-outline-variant bg-surface px-4 py-3">
          <p className="t-body min-w-0 flex-1 basis-64 text-on-surface">Before this one, the app showed “{data.previousSheet}”.</p>
          <Button
            disabled={still}
            onClick={() =>
              void switchTo(`Opening “${data.previousSheet}”. This takes a few seconds.`, () =>
                act(() => api.goBackToSheet({}), { toast: `Back to ${data.previousSheet}.` }),
              )
            }
          >
            Go back to it
          </Button>
        </div>
      )}
      <p role="status" className={still ? "t-body mt-4 rounded-control bg-surface-subtle px-4 py-3 text-on-surface" : "sr-only"}>
        {doing || (saving ? "Saving your last change first. Then you can change the sheet." : "")}
      </p>
      {!mine && <p className="t-body mt-4 text-on-surface">Only the person who installed this app can connect another sheet.</p>}
      <div hidden={!mine} className={mine ? "min-[900px]:grid min-[900px]:grid-cols-2 min-[900px]:items-start min-[900px]:gap-x-5" : ""}>
        <SettingsCard icon={Link2} title="Connect a sheet">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void switchTo("Connecting the sheet and reading it. This takes a few seconds.", () =>
                act(() => api.saveDeploymentConfig({ workbook: workbook.trim() }), { toast: "Sheet connected." }),
              );
            }}
          >
            <label className="block">
              <span className="font-semibold">Your budget sheet — any name is fine</span>
              <input
                {...FIELDS.saveDeploymentConfig.workbook}
                value={workbook}
                onChange={(e) => setWorkbook(e.target.value)}
                required
                className="mt-1 min-h-11 w-full rounded-control border border-outline-variant bg-surface px-3 text-on-surface outline-none focus:border-primary font-mono text-sm"
              />
            </label>
            {data.configured && (
              <p className="mt-2 text-sm text-[var(--ink-2)]">
                Connected now — paste a new address only to point the app at a different sheet.
              </p>
            )}
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <Button look="main" type="submit" disabled={still}>
                Save and read it
              </Button>
              <TextButton onClick={() => void act(() => api.refreshData({}), { toast: "Read fresh from the sheet." })}>
                Read the sheet again now
              </TextButton>
            </div>
            {workbook.trim().length >= 10 && (
              <a
                className="mt-2 inline-block min-h-11 font-semibold underline decoration-2 underline-offset-4"
                href={`https://docs.google.com/spreadsheets/d/${workbook.trim()}`}
                target="_blank"
                rel="noreferrer"
              >
                Open the sheet
              </a>
            )}
          </form>
        </SettingsCard>
        <SettingsCard icon={FilePlus2} title="Create a new sheet">
          <p className="text-[var(--ink-2)]">A brand-new sheet, with every tab and column in place, and the app pointed at it instead.</p>
          <label className="block">
            <span className="font-semibold">What the sheet is called</span>
            <input
              {...FIELDS.createWorkbook.name}
              value={sheetName}
              onChange={(e) => setSheetName(e.target.value)}
              aria-label="Name for the new sheet"
              className="mt-1 min-h-11 w-full rounded-control border border-outline-variant bg-surface px-3 text-on-surface outline-none focus:border-primary text-base"
            />
          </label>
          <p className="text-sm text-[var(--ink-2)]">“{SHEET_NAME}” is filled in as a suggestion — change it to any name you like.</p>
          <div>
            <Button disabled={still} onClick={() => setAsk(true)}>
              Create a new sheet
            </Button>
          </div>
        </SettingsCard>
      </div>
      <Sheet title="Start with a new sheet?" open={ask} onClose={() => setAsk(false)}>
        <p className="t-body text-on-surface-muted">
          The app will show “{sheetName}”, a new budget with no accounts and no purchases. The sheet you use now stays in your Google Drive.
          “Go back” on this page brings it back.
        </p>
        {example && (
          <div className="mt-4">
            <ExampleChoice
              on={wantsExample}
              onChange={setWantsExample}
              lines={linesFor(example, null)}
              things={thingsFor(example, null)}
              countryId={country}
              currency={currency}
              recommended={false}
            />
          </div>
        )}
        <SheetFoot>
          <Button
            look="main"
            onClick={() => void switchTo(`Making “${sheetName}” with all its tabs. This takes about 20 seconds.`, create)}
          >
            Make the new sheet
          </Button>
          <Button onClick={() => setAsk(false)}>Cancel</Button>
        </SheetFoot>
      </Sheet>
    </>
  );
}

function BackupRestore() {
  const nav = useNav();
  const act = useAct();
  const fileRef = useRef<HTMLInputElement>(null);
  const qc = useQueryClient();
  const data = useData();
  const [message, setMessage] = useState("");
  const [made, setMade] = useState<Made | null>(null);

  const download = async () => {
    setMessage("");
    try {
      const r = await api.exportBackup({});
      const file = makeFile(`budget-backup-${data.today}.json`, r.json, "application/json");
      setMade(file);
      startDownload(file);
    } catch {
      setMade(null);
      setMessage("The backup couldn't be made just now. Try again in a moment.");
    }
  };

  const restore = async (file: File) => {
    setMade(null);
    setMessage("");
    const json = await file.text().catch(() => "");
    try {
      const list = JSON.parse(json) as { transactions?: unknown; accounts?: unknown } | null;
      if (!Array.isArray(list?.transactions) || !Array.isArray(list.accounts)) throw new Error("not a backup");
    } catch {
      setMessage("That file doesn't look like a backup from this app.");
      return;
    }
    const r = await act(() => api.importBackup({ json }), {});
    if (!r) return;
    const total = Object.values(r.counts).reduce((sum, n) => sum + n, 0);
    setMessage(
      total === 0
        ? "Everything in that file is already here. Nothing was added."
        : `Restored ${total} ${total === 1 ? "row that was" : "rows that were"} missing. Rows already here were left alone.`,
    );
    // The rows are in the sheet or on their way: read it, so they show.
    await api.refreshData({}).catch(() => undefined);
    await qc.invalidateQueries({ queryKey: ["data"] });
  };

  return (
    <>
      <PageHeader onBack={nav.back} backLabel="Settings">
        Backup and restore
      </PageHeader>
      <SettingsCard icon={Database} title="One file with everything">
        <p className="text-[var(--ink-2)]">
          Purchases, accounts, goals and their history, rules, recurring charges, the plan for every year. Restoring adds back rows that are
          missing; it never overwrites what's here.
        </p>
        <div className="flex flex-wrap gap-3">
          <Button look="main" onClick={() => void download()}>
            Download a backup
          </Button>
          <Button onClick={() => fileRef.current?.click()}>Restore from a file</Button>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept=".json,application/json"
          className="sr-only"
          aria-label="Choose a backup file"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void restore(f);
          }}
        />
        {made && (
          <>
            <FileMade made={made} />
            <p className="t-body text-on-surface-muted">Keep it somewhere safe: it holds your whole budget.</p>
          </>
        )}
        {message && <p role="status">{message}</p>}
      </SettingsCard>
    </>
  );
}

function ActivityLog() {
  const data = useData();
  const nav = useNav();
  const act = useAct();
  // The daily exchange rate is nobody's change, and there is nothing to undo.
  const rows = data.actionLog.filter((r) => r.action !== "refreshFxRates");
  return (
    <>
      <PageHeader onBack={nav.back} backLabel="Settings">
        Activity
      </PageHeader>
      <p className="mt-2 text-[var(--ink-2)]">
        Every change made in the app, newest first. Anything with an Undo button can be taken back.
      </p>
      {rows.length === 0 && <EmptyState title="Nothing yet." body="Changes you make will be written down here." />}
      {rows.length > 0 && (
        <section className="card mt-4 p-4 min-[900px]:p-5" aria-label="Changes">
          <p className="flex items-center gap-2 text-sm font-semibold text-[var(--ink-2)]">
            <History size={15} aria-hidden /> Newest first
          </p>
          <ul>
            {rows.map((r) => (
              <li key={r.actionId} className="flex min-h-14 items-center justify-between gap-3 border-b border-[var(--rule)] py-2">
                <span className="min-w-0">
                  <span className="block">{r.summary}</span>
                  <span className="block text-sm text-[var(--ink-2)]">
                    {new Date(r.at).toLocaleString(dateLocale(), { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
                    {r.actor ? ` · by ${r.actor}` : ""}
                    {r.undoneBy ? " · undone" : ""}
                    {r.undoOf ? " · this was an undo" : ""}
                  </span>
                </span>
                {r.canUndo && (
                  <Button onClick={() => void act(() => api.undo({ actionId: r.actionId }), { toast: "Undone." })}>Undo</Button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function CategoriesManager() {
  const data = useData();
  const { month } = useMonth();
  const nav = useNav();
  const act = useAct();
  // C141: the list is headed by Type (as always) or by Group — the
  // Group view is where groups are made, renamed, reordered,
  // recoloured and removed, and where a category is dragged from
  // one group to another.
  const [viewBy, setViewBy] = useViewBy("settings");
  const [editId, setEditId] = useState<string | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [mergeFrom, setMergeFrom] = useState<string | null>(null);
  const [groupEdit, setGroupEdit] = useState<GroupDef | null>(null);
  const [newGroupOpen, setNewGroupOpen] = useState(false);
  const [removeGroup, setRemoveGroup] = useState<GroupDef | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [overGroup, setOverGroup] = useState<string | null>(null);
  const [open, setOpen] = useKept<string[]>("settings-groups-open", [], Array.isArray);
  const [find, setFind] = useState("");
  const [removeTo, setRemoveTo] = useState("");

  const groups = useMemo(() => groupsOf(data), [data]);
  const cats = useMemo(() => data.categories.filter((c) => c.categoryId), [data]);
  const editing = cats.find((c) => c.categoryId === editId);
  const wanted = find.trim().toLowerCase();
  const found = (c: CatRow) => c.name.toLowerCase().includes(wanted);
  const membersOf = (gid: string) => cats.filter((c) => groupIdOf(data, c) === gid).sort((a, b) => a.name.localeCompare(b.name));
  const monthlyOf = (c: CatRow) => (annualInfoOf(c) ? basePlannedCents(data, c.categoryId, month) : toCents(c.baseMonthlyAmount ?? 0));

  /** The saveCategory call for a field-only change: name and stored
   *  kind ride along unchanged, the one field differs. */
  const saveArgs = (c: CatRow, over: { kind?: string; groupId?: string; active?: boolean } = {}) => ({
    id: c.categoryId,
    name: c.name,
    kind: (over.kind ?? KIND_ORDER.find((k) => k === c.kind) ?? "everyday") as (typeof KIND_ORDER)[number],
    group: c.grp,
    ...(over.groupId !== undefined ? { groupId: over.groupId } : {}),
    ...(over.active !== undefined ? { active: over.active } : {}),
  });

  const saveGroups = async (next: GroupDef[], undoToast: string) => {
    const value = serializeGroups(next);
    await act(() => api.saveSetting({ key: GROUPS_SETTING_KEY, value }), {
      optimistic: (d) => patchSetting(d, GROUPS_SETTING_KEY, value),
      undoToast,
    });
  };

  const moveCategory = async (c: CatRow, gid: string) => {
    if (groupIdOf(data, c) === gid) return;
    const g = groups.find((x) => x.id === gid);
    await act(() => api.saveCategory(saveArgs(c, { groupId: gid })), {
      optimistic: (d) => patchCategoryFields(d, c.categoryId, { groupId: gid }),
      undoToast: `${c.name} is in ${g?.name ?? "the group"} now — no money moved.`,
    });
  };

  const changeKind = async (c: CatRow, kind: string) => {
    await act(() => api.saveCategory(saveArgs(c, { kind })), {
      optimistic: (d) => patchCategoryFields(d, c.categoryId, { kind }),
      undoToast: `${c.name} is ${KIND_LABEL[kind] ?? kind} now.`,
    });
  };

  const toggleActive = async (c: CatRow, on: boolean) => {
    await act(() => api.saveCategory(saveArgs(c, { active: on })), {
      optimistic: (d) => patchCategoryFields(d, c.categoryId, { active: on }),
      undoToast: on ? `${c.name} is back in use.` : `${c.name} is off — hidden from the lists, its history kept.`,
    });
  };

  const moveGroup = async (g: GroupDef, dir: -1 | 1) => {
    const at = groups.findIndex((x) => x.id === g.id);
    const to = at + dir;
    if (at < 0 || to < 0 || to >= groups.length) return;
    const next = [...groups];
    const [moved] = next.splice(at, 1);
    next.splice(to, 0, moved!);
    await saveGroups(next, `${g.name} moved ${dir < 0 ? "up" : "down"}.`);
  };

  /** Removing a group never loses a category: each one is moved to
   *  the group the person picks first, then the group goes. One
   *  change, one Undo. */
  const removeGroupTo = async (g: GroupDef, destId: string) => {
    const members = membersOf(g.id);
    const dest = groups.find((x) => x.id === destId);
    const value = serializeGroups(groups.filter((x) => x.id !== g.id));
    await act(
      async () => {
        for (const c of members) await api.saveCategory(saveArgs(c, { groupId: destId }));
        return api.saveSetting({ key: GROUPS_SETTING_KEY, value });
      },
      {
        optimistic: (d) => {
          let out = patchSetting(d, GROUPS_SETTING_KEY, value);
          for (const c of members) out = patchCategoryFields(out, c.categoryId, { groupId: destId });
          return out;
        },
        undoToast: `${g.name} is gone — its categories are in ${dest?.name ?? "another group"} now.`,
      },
    );
    setRemoveGroup(null);
  };

  const catControls = (c: CatRow) => (
    <>
      <select
        aria-label={`Type for ${c.name}`}
        value={KIND_ORDER.find((k) => k === c.kind) ?? "everyday"}
        onChange={(e) => void changeKind(c, e.target.value)}
        className="min-h-10 max-w-44 shrink-0 rounded-control border border-outline-variant bg-transparent px-1.5 text-sm max-[899px]:hidden"
      >
        {KIND_ORDER.map((k) => (
          <option key={k} value={k}>
            {KIND_LABEL[k]}
          </option>
        ))}
      </select>
      <Switch label={`Switch ${c.name} on or off`} checked={c.active} onChange={(on) => void toggleActive(c, on)} />
    </>
  );

  const catRow = (c: CatRow, tile: ReactNode, sub: string) => (
    <li
      key={c.categoryId}
      draggable
      onDragStart={(e) => {
        setDragId(c.categoryId);
        e.dataTransfer.effectAllowed = "move";
      }}
      onDragEnd={() => {
        setDragId(null);
        setOverGroup(null);
      }}
      className={dragId === c.categoryId ? "opacity-50" : ""}
    >
      <div className="flex min-h-12 items-center gap-x-2.5 border-b border-[var(--rule)] py-1.5">
        <span aria-hidden className="shrink-0 cursor-grab text-[var(--ink-2)] max-[899px]:hidden" title="Drag to another group">
          <GripVertical size={16} />
        </span>
        <button
          type="button"
          onClick={() => setEditId(c.categoryId)}
          className="flex min-h-11 min-w-0 flex-1 items-center gap-3 text-left"
          aria-label={`Change ${c.name}`}
        >
          {tile}
          <span className="min-w-0 flex-1">
            <span className={`block truncate ${c.active ? "" : "text-[var(--ink-2)]"}`}>
              {c.name}
              {!c.active && " · off"}
              {c.rollover ? " · rolls over" : ""}
            </span>
            <span className="block text-sm text-[var(--ink-2)]">{sub}</span>
          </span>
          <span className="num shrink-0 text-[var(--ink-2)]">{formatMoney(monthlyOf(c))}/mo</span>
        </button>
        <span className="ml-auto flex items-center gap-2.5">{catControls(c)}</span>
      </div>
    </li>
  );

  const typeCats = useMemo(
    () => [...cats].sort((a, b) => kindSortIndex(kindOf(a)) - kindSortIndex(kindOf(b)) || a.name.localeCompare(b.name)),
    [cats],
  );

  return (
    <>
      <PageHeader
        onBack={nav.back}
        backLabel="Settings"
        right={
          <PrimaryButton onClick={() => setNewOpen(true)}>
            <Plus size={17} aria-hidden /> New category
          </PrimaryButton>
        }
      >
        Categories
      </PageHeader>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <ViewBySwitch value={viewBy} onChange={setViewBy} />
        {viewBy === "group" && (
          <Button onClick={() => setNewGroupOpen(true)}>
            <Plus size={16} aria-hidden /> New group
          </Button>
        )}
      </div>
      <p className="mt-2 text-sm text-[var(--ink-2)]">
        Tap a category to change its name, group or kind. The switch hides one you don't need; its purchases and its history stay.
        <span className="max-[899px]:hidden"> Drag one by its handle to another group. No money moves.</span>
      </p>
      <input
        type="search"
        aria-label="Find a category"
        placeholder="Find a category"
        value={find}
        onChange={(e) => setFind(e.target.value)}
        className="t-body mt-3 min-h-11 w-full rounded-control border border-outline-variant bg-surface px-3 text-on-surface outline-none focus:border-primary"
      />
      {wanted !== "" && !cats.some(found) && <p className="t-body mt-3 text-on-surface-muted">No category has that in its name.</p>}

      {viewBy === "type" ? (
        <section className="card mt-4 p-4 min-[900px]:mt-5 min-[900px]:p-5" aria-label="All categories by type">
          <ul>
            {typeCats.filter(found).map((c, i, shown) => {
              const kind = kindOf(c);
              const header = i === 0 || KIND_LABEL[kindOf(shown[i - 1]!)] !== KIND_LABEL[kind];
              const group = groups.find((g) => g.id === groupIdOf(data, c));
              return (
                <Fragment key={c.categoryId}>
                  {header && (
                    <li aria-hidden>
                      <p className={`flex items-center gap-2 text-sm font-semibold text-[var(--ink-2)] ${i === 0 ? "" : "mt-5"}`}>
                        <Shapes size={15} aria-hidden /> {KIND_LABEL[kind]}
                      </p>
                    </li>
                  )}
                  {catRow(c, <CatTile name={c.name} kind={kind} size={28} iconSize={16} />, `Group: ${group?.name ?? "Other"}`)}
                </Fragment>
              );
            })}
          </ul>
        </section>
      ) : (
        <div className="mt-4 flex flex-col gap-4">
          {groups.map((g, gi) => {
            const all = membersOf(g.id);
            const members = all.filter(found);
            if (wanted !== "" && members.length === 0) return null;
            const unfolded = wanted !== "" || open.includes(g.id);
            const on = all.filter((c) => c.active).length;
            return (
              <section
                key={g.id}
                className={`card overflow-hidden ${overGroup === g.id && dragId ? "outline-2 outline-[var(--acc)]" : ""}`}
                aria-label={`${g.name} group`}
                onDragOver={(e) => {
                  if (dragId) {
                    e.preventDefault();
                    setOverGroup(g.id);
                  }
                }}
                onDragLeave={() => setOverGroup((cur) => (cur === g.id ? null : cur))}
                onDrop={(e) => {
                  e.preventDefault();
                  const c = cats.find((x) => x.categoryId === dragId);
                  setDragId(null);
                  setOverGroup(null);
                  if (c) void moveCategory(c, g.id);
                }}
              >
                <button
                  type="button"
                  aria-expanded={unfolded}
                  onClick={() => setOpen(open.includes(g.id) ? open.filter((x) => x !== g.id) : [...open, g.id])}
                  className="flex min-h-14 w-full items-center gap-2 bg-[var(--wash)] px-4 py-2 text-left"
                >
                  {unfolded ? <ChevronDown size={18} aria-hidden /> : <ChevronRight size={18} aria-hidden />}
                  <span aria-hidden className="size-3.5 shrink-0 rounded-full" style={{ backgroundColor: g.color }} />
                  <span className="t-title min-w-0 flex-1 text-[var(--ink)]">{g.name}</span>
                  <span className="t-body-sm shrink-0 text-on-surface-muted">
                    {!g.on ? "off" : on === all.length ? `${on} in use` : `${on} of ${all.length} in use`}
                  </span>
                </button>
                <div className={unfolded ? "flex flex-wrap items-center gap-2 border-y border-[var(--rule)] px-4 py-1.5" : "hidden"}>
                  <TextButton onClick={() => setGroupEdit(g)} aria-label={`Change the ${g.name} group — name, colour, one budget`}>
                    Change the group
                  </TextButton>
                  {g.budgetAsOne && g.budgetCents != null && (
                    <span className="text-sm text-[var(--ink-2)]">· one budget of {formatMoney(g.budgetCents)}</span>
                  )}
                  <span className="ml-auto flex items-center gap-1">
                    <button
                      type="button"
                      aria-label={`Move ${g.name} up`}
                      disabled={gi === 0}
                      onClick={() => void moveGroup(g, -1)}
                      className="flex size-9 items-center justify-center rounded-full text-[var(--ink-2)] disabled:opacity-35"
                    >
                      <ChevronUp size={17} aria-hidden />
                    </button>
                    <button
                      type="button"
                      aria-label={`Move ${g.name} down`}
                      disabled={gi === groups.length - 1}
                      onClick={() => void moveGroup(g, 1)}
                      className="flex size-9 items-center justify-center rounded-full text-[var(--ink-2)] disabled:opacity-35"
                    >
                      <ChevronDown size={17} aria-hidden />
                    </button>
                    <button
                      type="button"
                      aria-label={`Remove the ${g.name} group`}
                      disabled={groups.length <= 1}
                      onClick={() => {
                        setRemoveTo(
                          groups.find((x) => x.id === "other" && x.id !== g.id)?.id ?? groups.find((x) => x.id !== g.id)?.id ?? "",
                        );
                        setRemoveGroup(g);
                      }}
                      className="flex size-9 items-center justify-center rounded-full text-[var(--ink-2)] disabled:opacity-35"
                    >
                      <Trash2 size={16} aria-hidden />
                    </button>
                  </span>
                </div>
                <div className={unfolded ? "px-4" : "hidden"}>
                  {members.length === 0 ? (
                    <p className="py-3 text-sm text-[var(--ink-2)]">
                      No categories in this group yet — drag one here, or change a category's group from its own page.
                    </p>
                  ) : (
                    <ul>
                      {members.map((c, i) =>
                        catRow(
                          c,
                          <GroupTile name={c.name} kind={kindOf(c)} color={g.color} shadeIndex={i} size={28} iconSize={16} />,
                          KIND_LABEL[kindOf(c)] ?? "",
                        ),
                      )}
                    </ul>
                  )}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {editing && (
        <CategoryForm
          key={editing.categoryId}
          open
          onClose={() => setEditId(null)}
          category={editing}
          onMerge={() => {
            setMergeFrom(editing.categoryId);
            setEditId(null);
          }}
        />
      )}
      {newOpen && (
        <CategoryForm
          open
          onClose={() => setNewOpen(false)}
          // Whoever adds one wants to see it: its group unfolds.
          onAdded={(gid) => setOpen(open.includes(gid) ? open : [...open, gid])}
        />
      )}
      {groupEdit && (
        <GroupForm
          key={groupEdit.id}
          open
          group={groupEdit}
          onClose={() => setGroupEdit(null)}
          onSave={async (next) => {
            await saveGroups(
              groups.map((g) => (g.id === next.id ? next : g)),
              `${next.name} updated.`,
            );
          }}
        />
      )}
      {newGroupOpen && (
        <GroupForm
          open
          onClose={() => setNewGroupOpen(false)}
          onSave={async (next) => {
            await saveGroups([...groups, next], `${next.name} added.`);
          }}
        />
      )}
      <Sheet
        title={removeGroup ? `Remove ${removeGroup.name}?` : "Remove group"}
        open={removeGroup !== null}
        onClose={() => setRemoveGroup(null)}
      >
        {removeGroup && (
          <>
            {membersOf(removeGroup.id).length > 0 && (
              <label className="block">
                <span className="t-body block text-on-surface-muted">
                  The group goes away. Its {membersOf(removeGroup.id).length} categories stay, with everything in them.
                </span>
                <span className="t-label mt-4 block text-on-surface">Move them to</span>
                <select
                  value={removeTo}
                  onChange={(e) => setRemoveTo(e.target.value)}
                  className="mt-1 min-h-12 w-full rounded-control border border-outline-variant bg-surface px-2"
                >
                  {groups
                    .filter((g) => g.id !== removeGroup.id)
                    .map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                </select>
              </label>
            )}
            <Button look="main" className="mt-5 w-full" onClick={() => void removeGroupTo(removeGroup, removeTo)}>
              Remove the group
            </Button>
          </>
        )}
      </Sheet>
      <Sheet title="Merge into…" open={mergeFrom !== null} onClose={() => setMergeFrom(null)}>
        <p className="mb-3 text-[var(--ink-2)]">
          Every purchase, plan line and rule in {cats.find((c) => c.categoryId === mergeFrom)?.name} moves to the category you pick. The old
          category is switched off, never deleted, so Undo brings the whole merge back.
        </p>
        <CategoryPicker
          value={null}
          onPick={(c) => {
            if (!mergeFrom) return;
            const from = cats.find((x) => x.categoryId === mergeFrom);
            void (async () => {
              await act(() => api.mergeCategories({ fromId: mergeFrom, intoId: c.categoryId }), {
                optimistic: (d) => patchMergeCategories(d, mergeFrom, c.categoryId),
                undoToast: `${from?.name ?? "The category"} merged into ${c.name}.`,
              });
              setMergeFrom(null);
            })();
          }}
        />
      </Sheet>
    </>
  );
}

type CatRow = ReturnType<typeof useData>["categories"][number];

/** C141: one group's own form — its name, its colour, and the choice
 *  to budget the whole group as one amount. Saving writes the group
 *  list (the category_groups setting) once, with one Undo; renaming
 *  or recolouring touches no category, rule or purchase, because
 *  everything follows the group's hidden id. */
const GROUP_COLOR_CHOICES = [
  "#9C2B5E",
  "#4D4B8C",
  "#1F7A4D",
  "#B8432A",
  "#285E61",
  "#2D5BA9",
  "#C05621",
  "#8A6220",
  "#1B6E7D",
  "#B7791F",
  "#553C9A",
  "#4A5568",
  "#744210",
  "#0F6B4F",
  "#73736E",
  "#9AA0A6",
];

function GroupForm({
  open,
  onClose,
  group,
  onSave,
}: {
  open: boolean;
  onClose: () => void;
  group?: GroupDef;
  onSave: (g: GroupDef) => Promise<void>;
}) {
  const [groupName, setGroupName] = useState(group?.name ?? "");
  const [color, setColor] = useState(group?.color ?? "#2D5BA9");
  const [asOne, setAsOne] = useState(group?.budgetAsOne ?? false);
  const [amount, setAmount] = useState(group?.budgetCents != null ? String(group.budgetCents / 100) : "");
  const [error, setError] = useState("");
  const save = async () => {
    if (!groupName.trim()) {
      setError("Give the group a name.");
      return;
    }
    const cents = asOne ? parseAmountInput(amount || "0") : null;
    if (asOne && (cents === null || cents < 0)) {
      setError("The group budget doesn't read as a number.");
      return;
    }
    const id =
      group?.id ??
      `grp_${
        groupName
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "_")
          .replace(/^_+|_+$/g, "")
          .slice(0, 30) || "group"
      }_${Math.abs([...groupName].reduce((s, ch) => s + ch.charCodeAt(0), 0)) % 997}`;
    await onSave({ id, name: groupName.trim(), color, on: group?.on ?? true, budgetAsOne: asOne, budgetCents: asOne ? cents : null });
    onClose();
  };
  return (
    <Sheet title={group ? `Change ${group.name}` : "New group"} open={open} onClose={onClose}>
      <label className="block">
        <span className="font-semibold">Name</span>
        <input
          {...FIELDS.saveCategory.name}
          value={groupName}
          onChange={(e) => setGroupName(e.target.value)}
          className="mt-1 min-h-11 w-full rounded-control border border-outline-variant bg-surface px-3 text-on-surface outline-none focus:border-primary"
        />
      </label>
      <fieldset className="mt-4">
        <legend className="font-semibold">Colour</legend>
        <p className="text-sm text-[var(--ink-2)]">The group's categories use shades of this one colour.</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {GROUP_COLOR_CHOICES.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={`Colour ${c}`}
              aria-pressed={color === c}
              onClick={() => setColor(c)}
              className="size-10 rounded-full"
              style={{ backgroundColor: c, outline: color === c ? "3px solid var(--ink)" : undefined, outlineOffset: 2 }}
            />
          ))}
        </div>
      </fieldset>
      <div className="mt-5 flex min-h-12 items-center justify-between gap-3">
        <span>
          Budget the group as one amount
          <span className="block text-sm font-normal text-[var(--ink-2)]">
            On Budget, the group shows this one budget and its categories show spent only.
          </span>
        </span>
        <Switch label="Budget the group as one amount" checked={asOne} onChange={setAsOne} />
      </div>
      {asOne && (
        <div className="mt-3">
          <AmountField id="group-budget" label="The group's monthly budget" value={amount} onChange={setAmount} />
        </div>
      )}
      {error && (
        <p role="alert" className="mt-2 text-[var(--over)]">
          {error}
        </p>
      )}
      <Button look="main" className="mt-5 w-full" onClick={() => void save()}>
        {group ? "Save" : "Add the group"}
      </Button>
    </Sheet>
  );
}

function CategoryForm({
  open,
  onClose,
  category,
  onMerge,
  onAdded,
}: {
  open: boolean;
  onClose: () => void;
  category?: ReturnType<typeof useData>["categories"][number];
  onMerge?: () => void;
  onAdded?: (groupId: string) => void;
}) {
  const data = useData();
  const { month } = useMonth();
  const act = useAct();
  const [name, setName] = useState(category?.name ?? "");
  // The form edits the STORED kind; an Annual category keeps its stored
  // kind underneath (Annual is an attribute) and its annual fields are
  // left untouched by this form (annualType is not sent).
  const [kind, setKind] = useState<(typeof KIND_ORDER)[number]>(
    category ? (KIND_ORDER.find((k) => k === category.kind) ?? "everyday") : "everyday",
  );
  // C141: the category's group (what it is about) — picked here too,
  // and changed on its own from the Categories list.
  const [groupId, setGroupId] = useState(category ? groupIdOf(data, category) : "other");
  const [monthly, setMonthly] = useState(category ? String(category.baseMonthlyAmount ?? "") : "");
  const [rollover, setRollover] = useState(category?.rollover ?? false);
  const [error, setError] = useState("");
  const byYear = category ? annualInfoOf(category) !== null : false;

  const save = async () => {
    if (!name.trim()) {
      setError("Give the category a name.");
      return;
    }
    const cents = parseAmountInput(monthly || "0");
    if (cents === null || cents < 0) {
      setError("The monthly amount doesn't read as a number.");
      return;
    }
    const r = await act(
      () =>
        api.saveCategory({
          id: category?.categoryId ?? "",
          name: name.trim(),
          kind,
          group: category?.grp ?? "",
          ...(byYear ? {} : { monthlyCents: cents }),
          rollover,
          rolloverStartMonth: rollover ? category?.rolloverStartMonth || month : "",
          rolloverOpeningCents: rollover ? toCents(category?.rolloverOpening ?? 0) : 0,
          groupId,
        }),
      {
        undoToast: category ? "Category updated." : `Category added: ${name.trim()}.`,
        optimistic: (d) => {
          if (!category) return patchNewCategory(d, { name: name.trim(), kind, monthlyCents: cents, groupId });
          let out = patchCategoryFields(d, category.categoryId, { name: name.trim(), kind, groupId, rollover });
          if (!byYear && cents !== toCents(category.baseMonthlyAmount ?? 0)) {
            out = patchSetPlan(out, { categoryId: category.categoryId, month, cents, scope: "onwards" });
          }
          return out;
        },
      },
    );
    if (!r) return;
    if (!category) onAdded?.(groupId);
    onClose();
  };

  return (
    <Sheet title={category ? `Change ${category.name}` : "New category"} open={open} onClose={onClose}>
      <label className="block">
        <span className="font-semibold">Name</span>
        <input
          {...FIELDS.saveCategory.name}
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="mt-1 min-h-11 w-full rounded-control border border-outline-variant bg-surface px-3 text-on-surface outline-none focus:border-primary"
        />
      </label>
      <Chips legend="What kind?" options={KIND_ORDER.map((k) => ({ id: k, label: KIND_LABEL[k] ?? k }))} value={kind} onChange={setKind} />
      <fieldset className="mt-4">
        <legend className="font-semibold">Group — what it is about</legend>
        <select
          aria-label="Group"
          value={groupId}
          onChange={(e) => setGroupId(e.target.value)}
          className="mt-2 min-h-12 w-full rounded-control border border-outline-variant bg-transparent px-2"
        >
          {groupsOf(data).map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>
      </fieldset>
      <div className={byYear ? "hidden" : "mt-4"}>
        <AmountField
          id="cat-monthly"
          label="Monthly amount"
          value={monthly}
          onChange={setMonthly}
          currency={category?.currency || undefined}
          help={category ? "Changing this changes future months' plan." : "Its line in the budget starts with this amount."}
        />
      </div>
      {byYear && category && (
        <p className="t-body mt-4 text-on-surface-muted">
          Planned by the year: {formatMoneyCcy(toCents(category.yearlyAmount ?? 0), category.currency || mainCurrencyOf(data))}. Change it
          on the Budget page.
        </p>
      )}
      <div className="mt-4 flex min-h-12 items-center justify-between gap-3">
        <span>
          Roll over what's left
          <span className="block text-sm font-normal text-[var(--ink-2)]">
            For things bought now and then. Off is right for monthly spending.
          </span>
        </span>
        <Switch label="Roll over what's left" checked={rollover} onChange={setRollover} />
      </div>
      {error && (
        <p role="alert" className="mt-2 text-[var(--over)]">
          {error}
        </p>
      )}
      <Button look="main" className="mt-5 w-full" onClick={() => void save()}>
        {category ? "Save" : "Add the category"}
      </Button>
      {category && onMerge && (
        <div className="mt-4">
          <Button onClick={onMerge}>Merge into another</Button>
        </div>
      )}
      <p className="mt-3 text-sm text-[var(--ink-2)]">{data.categories.length} categories in total.</p>
    </Sheet>
  );
}

const SECTION_DEFAULTS: Record<string, string> = {
  bill: "Monthly bills",
  everyday: "Everyday spending",
  annual: "Non-Monthly/Annual",
  irregular: "Non-Monthly/Annual",
  nonmonthly: "Non-Monthly/Annual",
  saving: "Saving",
};

/** Renaming a budget section: a shared setting in the sheet, so both
 *  people's apps use the same names. Each name saves BY ITSELF when
 *  the box loses focus (or on Enter) — there is no row of Save
 *  buttons (C71). The merged Non-Monthly/Annual section is one row
 *  (C78): it reads the first of its keys that is set and writes all
 *  three, so the screens that still look up the older keys agree. */
function SectionNameRow({ kind, current }: { kind: string; current: string }) {
  const data = useData();
  const act = useAct();
  const merged = kind === "nonmonthly";
  const shown = merged ? current || data.settings["section_annual"] || data.settings["section_irregular"] || "" : current;
  const [value, setValue] = useState(shown || SECTION_DEFAULTS[kind]!);
  const save = () => {
    const next = value.trim() || SECTION_DEFAULTS[kind]!;
    if (next === (shown || SECTION_DEFAULTS[kind]!)) return;
    if (merged) {
      void (async () => {
        await act(() => api.saveSetting({ key: "section_nonmonthly", value: next }), {});
        await act(() => api.saveSetting({ key: "section_annual", value: next }), {});
        await act(() => api.saveSetting({ key: "section_irregular", value: next }), { toast: "Section renamed." });
      })();
      return;
    }
    void act(() => api.saveSetting({ key: `section_${kind}`, value: next }), { toast: "Section renamed." });
  };
  return (
    <label className="flex min-h-12 items-center justify-between gap-3 border-b border-[var(--rule)]">
      <span className="sr-only">Name for the {SECTION_DEFAULTS[kind]} section</span>
      <input
        {...FIELDS.saveSetting.value}
        aria-label={`Name for the ${SECTION_DEFAULTS[kind]} section`}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        }}
        className="min-h-12 min-w-0 flex-1 bg-transparent text-base outline-none"
      />
    </label>
  );
}
