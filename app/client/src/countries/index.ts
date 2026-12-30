// The country registry (C106): screens import from here, never a country file
// directly, and never name a country themselves.

import { COUNTRIES } from "./list";
import type { CountryFile } from "./types";

export { COUNTRIES } from "./list";
export type { CountryFile, CountryPayslipType, PayScheduleKind } from "./types";

export const countryById = (id: string | null | undefined): CountryFile | null => COUNTRIES.find((c) => c.id === (id ?? "")) ?? null;

/** The country a currency belongs to, when it is the only one (USD, INR). */
export const countryForCurrency = (currency: string): CountryFile | null =>
  COUNTRIES.find((c) => c.id !== "simple" && !c.sharedCurrency && c.mainCurrency === (currency ?? "").toUpperCase()) ?? null;
