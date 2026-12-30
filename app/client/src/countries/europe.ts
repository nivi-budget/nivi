import type { CountryFile } from "./types";

/** One file for all of Europe outside the United Kingdom: what its countries
 *  have in common. The currency comes from the time zone or the person, the
 *  payslip has lines that every country knows, and what a bank or an employer
 *  prints in another language is in `euwords.ts`. A country gets a file of its
 *  own only when this one doesn't fit it. */
export const EUROPE: CountryFile = {
  id: "europe",
  name: "Europe",
  mainCurrency: "EUR",
  sharedCurrency: true,
  numberLocale: "de-DE",
  numberStyle: "points",
  dateLocale: "en-GB",
  firstDayOfWeek: 1,
  payScheduleKind: "monthly",
  payScheduleLabel: "Once a month",
  payslipType: "europe",
  accountTypes: ["current account", "savings", "company pension", "funds"],
  starterCategories: ["Rent or mortgage", "Groceries", "Restaurants", "Electricity and gas", "Phone", "Subscriptions"],
};
