// The countries an account or a thing you own can be in (C133 point 6): each one
// simply says where it is. The same list as for the household (countries/list.ts);
// the currency is a first guess that can always be changed.

import { COUNTRIES } from "./countries";

export const ACCOUNT_COUNTRIES = COUNTRIES.filter((c) => c.id !== "simple").map((c) => ({ name: c.name, currency: c.mainCurrency }));

/** The first-guess currency for a country name ("" when unknown). */
export const currencyGuessForCountry = (name: string): string => ACCOUNT_COUNTRIES.find((c) => c.name === name)?.currency ?? "";
