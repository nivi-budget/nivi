import { countryById, type PayScheduleKind } from "./countries";

// How this household writes numbers and dates, and how often it is usually paid
// (U1). Asked at the first setup and changed in Settings. An empty answer means
// "as usual": numbers follow the currency, dates and pay follow the country.

export type NumberStyle = "thousands" | "lakhs" | "points";
export type DateStyle = "month-first" | "day-first";

export interface StyleAnswers {
  numberStyle?: string;
  dateStyle?: string;
  paySchedule?: string;
}

const NUMBER_LOCALE: Record<NumberStyle, string> = { thousands: "en-US", lakhs: "en-IN", points: "de-DE" };
const DATE_LOCALE: Record<DateStyle, string> = { "month-first": "en-US", "day-first": "en-IN" };

export const PAY_SCHEDULES: { kind: PayScheduleKind; label: string }[] = [
  { kind: "weekly", label: "Every week" },
  { kind: "biweekly", label: "Every 2 weeks" },
  { kind: "semimonthly", label: "Twice a month" },
  { kind: "monthly", label: "Once a month" },
  { kind: "varies", label: "It varies" },
];

export const numberStyleFor = (answer: string | undefined, currency: string): NumberStyle =>
  answer === "thousands" || answer === "lakhs" || answer === "points" ? answer : currency.toUpperCase() === "INR" ? "lakhs" : "thousands";

/** The answer, or what the country says when nobody answered. */
export const numberAnswer = (answer: string | undefined, countryId: string | undefined): string | undefined =>
  answer || countryById(countryId)?.numberStyle;

export const dateStyleFor = (answer: string | undefined, countryId: string | undefined): DateStyle => {
  if (answer === "month-first" || answer === "day-first") return answer;
  const locale = countryById(countryId)?.dateLocale ?? "en-US";
  return locale === "en-US" ? "month-first" : "day-first";
};

export const payScheduleFor = (answer: string | undefined, countryId: string | undefined): PayScheduleKind =>
  PAY_SCHEDULES.find((p) => p.kind === answer)?.kind ?? countryById(countryId)?.payScheduleKind ?? "varies";

export const payScheduleLabel = (kind: PayScheduleKind): string => PAY_SCHEDULES.find((p) => p.kind === kind)!.label;

export const numberLocaleOf = (style: string | undefined, currency: string): string => NUMBER_LOCALE[numberStyleFor(style, currency)];
export const dateLocaleOf = (settings: Record<string, string | undefined>): string =>
  DATE_LOCALE[dateStyleFor(settings.date_style, settings.country)];

/** A big round amount and a day, written in a style: what the setup screen shows. */
export const sampleNumber = (style: NumberStyle, currency: string): string => {
  try {
    return new Intl.NumberFormat(NUMBER_LOCALE[style], {
      style: "currency",
      currency,
      maximumFractionDigits: 0,
      minimumFractionDigits: 0,
    }).format(1234567);
  } catch {
    return style === "lakhs" ? "12,34,567" : style === "points" ? "1.234.567" : "1,234,567";
  }
};
export const sampleDate = (style: DateStyle): string =>
  new Date(2026, 11, 25).toLocaleDateString(DATE_LOCALE[style], { day: "numeric", month: "short", year: "numeric" });

let numbers: string | undefined;
let dates = "en-US";

/** Set while the data is rendered, like the main currency (money.ts). */
export function setHouseholdStyle(settings: Record<string, string | undefined>): void {
  numbers = numberAnswer(settings.number_style, settings.country);
  dates = dateLocaleOf(settings);
}
export const householdNumbers = (): string | undefined => numbers;
export const dateLocale = (): string => dates;
