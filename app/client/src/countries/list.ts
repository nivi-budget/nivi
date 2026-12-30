// Every country the app can be set to, in one alphabetical list. A row is a
// name, a currency and, where it differs, how numbers look. What differs more
// than that (the payslip, the usual accounts) comes from a template that rows
// share: nobody has to choose a template, or see its name.

import { EUROPE } from "./europe";
import { INDIA } from "./india";
import { SIMPLE } from "./simple";
import type { CountryFile } from "./types";
import { UNITED_STATES } from "./united-states";

interface Row {
  /** The two letters a browser language carries (de-DE). */
  region: string;
  name: string;
  currency: string;
  template?: CountryFile;
  numberStyle?: CountryFile["numberStyle"];
}

const ROWS: Row[] = [
  { region: "AR", name: "Argentina", currency: "ARS", numberStyle: "points" },
  { region: "AU", name: "Australia", currency: "AUD" },
  { region: "AT", name: "Austria", currency: "EUR", template: EUROPE },
  { region: "BD", name: "Bangladesh", currency: "BDT", numberStyle: "lakhs" },
  { region: "BE", name: "Belgium", currency: "EUR", template: EUROPE },
  { region: "BR", name: "Brazil", currency: "BRL", numberStyle: "points" },
  { region: "BG", name: "Bulgaria", currency: "EUR", template: EUROPE },
  { region: "CA", name: "Canada", currency: "CAD" },
  { region: "CL", name: "Chile", currency: "CLP", numberStyle: "points" },
  { region: "CN", name: "China", currency: "CNY" },
  { region: "CO", name: "Colombia", currency: "COP", numberStyle: "points" },
  { region: "HR", name: "Croatia", currency: "EUR", template: EUROPE },
  { region: "CY", name: "Cyprus", currency: "EUR", template: EUROPE },
  { region: "CZ", name: "Czechia", currency: "CZK", template: EUROPE },
  { region: "DK", name: "Denmark", currency: "DKK", template: EUROPE },
  { region: "EG", name: "Egypt", currency: "EGP" },
  { region: "EE", name: "Estonia", currency: "EUR", template: EUROPE },
  { region: "FI", name: "Finland", currency: "EUR", template: EUROPE },
  { region: "FR", name: "France", currency: "EUR", template: EUROPE },
  { region: "DE", name: "Germany", currency: "EUR", template: EUROPE },
  { region: "GR", name: "Greece", currency: "EUR", template: EUROPE },
  { region: "HK", name: "Hong Kong", currency: "HKD" },
  { region: "HU", name: "Hungary", currency: "HUF", template: EUROPE },
  { region: "IS", name: "Iceland", currency: "ISK", template: EUROPE },
  { region: "IN", name: "India", currency: "INR", template: INDIA },
  { region: "ID", name: "Indonesia", currency: "IDR", numberStyle: "points" },
  { region: "IE", name: "Ireland", currency: "EUR", template: EUROPE, numberStyle: "thousands" },
  { region: "IL", name: "Israel", currency: "ILS" },
  { region: "IT", name: "Italy", currency: "EUR", template: EUROPE },
  { region: "JP", name: "Japan", currency: "JPY" },
  { region: "KE", name: "Kenya", currency: "KES" },
  { region: "KW", name: "Kuwait", currency: "KWD" },
  { region: "LV", name: "Latvia", currency: "EUR", template: EUROPE },
  { region: "LT", name: "Lithuania", currency: "EUR", template: EUROPE },
  { region: "LU", name: "Luxembourg", currency: "EUR", template: EUROPE },
  { region: "MY", name: "Malaysia", currency: "MYR" },
  { region: "MT", name: "Malta", currency: "EUR", template: EUROPE, numberStyle: "thousands" },
  { region: "MX", name: "Mexico", currency: "MXN" },
  { region: "NP", name: "Nepal", currency: "NPR", numberStyle: "lakhs" },
  { region: "NL", name: "Netherlands", currency: "EUR", template: EUROPE },
  { region: "NZ", name: "New Zealand", currency: "NZD" },
  { region: "NG", name: "Nigeria", currency: "NGN" },
  { region: "NO", name: "Norway", currency: "NOK", template: EUROPE },
  { region: "PK", name: "Pakistan", currency: "PKR", numberStyle: "lakhs" },
  { region: "PE", name: "Peru", currency: "PEN" },
  { region: "PH", name: "Philippines", currency: "PHP" },
  { region: "PL", name: "Poland", currency: "PLN", template: EUROPE },
  { region: "PT", name: "Portugal", currency: "EUR", template: EUROPE },
  { region: "QA", name: "Qatar", currency: "QAR" },
  { region: "RO", name: "Romania", currency: "RON", template: EUROPE },
  { region: "RU", name: "Russia", currency: "RUB", numberStyle: "points" },
  { region: "SA", name: "Saudi Arabia", currency: "SAR" },
  { region: "SG", name: "Singapore", currency: "SGD" },
  { region: "SK", name: "Slovakia", currency: "EUR", template: EUROPE },
  { region: "SI", name: "Slovenia", currency: "EUR", template: EUROPE },
  { region: "ZA", name: "South Africa", currency: "ZAR" },
  { region: "KR", name: "South Korea", currency: "KRW" },
  { region: "ES", name: "Spain", currency: "EUR", template: EUROPE },
  { region: "LK", name: "Sri Lanka", currency: "LKR" },
  { region: "SE", name: "Sweden", currency: "SEK", template: EUROPE },
  { region: "CH", name: "Switzerland", currency: "CHF", template: EUROPE, numberStyle: "thousands" },
  { region: "TW", name: "Taiwan", currency: "TWD" },
  { region: "TH", name: "Thailand", currency: "THB" },
  { region: "TR", name: "Turkey", currency: "TRY", numberStyle: "points" },
  { region: "AE", name: "United Arab Emirates", currency: "AED" },
  { region: "GB", name: "United Kingdom", currency: "GBP" },
  { region: "US", name: "United States", currency: "USD", template: UNITED_STATES },
  { region: "VN", name: "Vietnam", currency: "VND", numberStyle: "points" },
];

const idOf = (name: string): string => name.toLowerCase().replace(/ /g, "-");

const LISTED: CountryFile[] = ROWS.map((r) => {
  const base = r.template ?? SIMPLE;
  return {
    ...base,
    id: idOf(r.name),
    name: r.name,
    mainCurrency: r.currency,
    sharedCurrency: ROWS.filter((x) => x.currency === r.currency).length > 1,
    numberStyle: r.numberStyle ?? base.numberStyle,
  };
});

/** By name, and last the answer for a country that isn't in the list. */
export const COUNTRIES: CountryFile[] = [...LISTED, SIMPLE];

const BY_REGION = new Map(ROWS.map((r, i) => [r.region, LISTED[i]!]));
/** The country somebody means who writes "India", "INDIA", "india", "IN" or
 *  "united states": by hand, so by name, id or two letters, in any case. */
export function countryNamed(written: string): CountryFile | null {
  const id = idOf(written.trim().replace(/[\s_-]+/g, " "));
  return LISTED.find((c) => c.id === id) ?? BY_REGION.get(written.trim().toUpperCase()) ?? null;
}
export const countryOfRegion = (region: string): CountryFile | null => BY_REGION.get(region) ?? null;
