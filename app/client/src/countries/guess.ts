// The first guess (C107, test copy only).
//
// On FIRST setup only, the app guesses the household's country from
// the device itself: the time zone first, the browser language second
// (many phones in India are set to US English, so the time zone comes
// first and wins). Nothing is asked for — no location permission, no
// internet-address lookup — and nothing is sent anywhere: this runs
// entirely on the device, and the guess only fills in the "Country
// and money" screen for the person to confirm or change.
//
//   a known time zone → that country and its currency
//   another zone      → the country in the browser language
//   nothing fits       → no guess at all (null): the screen asks,
//                        with nothing filled in.
//
// The answer the person confirms is saved in the household's sheet
// (the `country`, `currency` and `second_currency` settings) and wins
// from then on: traveling, a new phone or a partner in another
// country never changes it, and a household that already exists is
// never asked again. resolveCountryChoice is that rule: a saved
// choice beats any guess, always.

import { countryOfRegion } from "./list";

export interface CountryGuess {
  countryId: string;
  currency: string;
}

/** A choice as saved (in the household's settings, or held on the
 *  device until the household's sheet exists). */
export interface CountryChoice {
  countryId: string;
  currency: string;
  secondCurrency: string;
  /** Empty or missing: as usual for the currency and the country (household-style.ts). */
  numberStyle?: string;
  dateStyle?: string;
  paySchedule?: string;
}

const INDIA_ZONES = new Set(["Asia/Kolkata", "Asia/Calcutta"]);

const US_ZONES = new Set([
  "America/New_York",
  "America/Detroit",
  "America/Chicago",
  "America/Denver",
  "America/Boise",
  "America/Phoenix",
  "America/Los_Angeles",
  "America/Anchorage",
  "America/Juneau",
  "America/Sitka",
  "America/Nome",
  "Pacific/Honolulu",
  "America/Indiana/Indianapolis",
  "America/Indiana/Knox",
  "America/Indiana/Marengo",
  "America/Indiana/Petersburg",
  "America/Indiana/Tell_City",
  "America/Indiana/Vevay",
  "America/Indiana/Vincennes",
  "America/Indiana/Winamac",
  "America/Kentucky/Louisville",
  "America/Kentucky/Monticello",
  "America/North_Dakota/Beulah",
  "America/North_Dakota/Center",
  "America/North_Dakota/New_Salem",
  "America/Menominee",
  "US/Eastern",
  "US/Central",
  "US/Mountain",
  "US/Pacific",
  "US/Alaska",
  "US/Hawaii",
  "US/Arizona",
]);

/** Which country another time zone belongs to. */
const ZONE_REGION: Record<string, string> = {
  "Europe/Berlin": "DE",
  "Europe/Paris": "FR",
  "Europe/Madrid": "ES",
  "Europe/Rome": "IT",
  "Europe/Amsterdam": "NL",
  "Europe/Brussels": "BE",
  "Europe/Vienna": "AT",
  "Europe/Dublin": "IE",
  "Europe/Lisbon": "PT",
  "Europe/Helsinki": "FI",
  "Europe/Athens": "GR",
  "Europe/London": "GB",
  "Europe/Zurich": "CH",
  "Europe/Stockholm": "SE",
  "Europe/Oslo": "NO",
  "Europe/Copenhagen": "DK",
  "Europe/Warsaw": "PL",
  "Europe/Prague": "CZ",
  "Europe/Budapest": "HU",
  "Europe/Moscow": "RU",
  "Europe/Istanbul": "TR",
  "Asia/Tokyo": "JP",
  "Asia/Seoul": "KR",
  "Asia/Shanghai": "CN",
  "Asia/Hong_Kong": "HK",
  "Asia/Taipei": "TW",
  "Asia/Singapore": "SG",
  "Asia/Bangkok": "TH",
  "Asia/Jakarta": "ID",
  "Asia/Manila": "PH",
  "Asia/Ho_Chi_Minh": "VN",
  "Asia/Kuala_Lumpur": "MY",
  "Asia/Dubai": "AE",
  "Asia/Qatar": "QA",
  "Asia/Riyadh": "SA",
  "Asia/Kuwait": "KW",
  "Asia/Karachi": "PK",
  "Asia/Dhaka": "BD",
  "Asia/Kathmandu": "NP",
  "Asia/Colombo": "LK",
  "Asia/Jerusalem": "IL",
  "Asia/Tel_Aviv": "IL",
  "Australia/Sydney": "AU",
  "Australia/Melbourne": "AU",
  "Australia/Brisbane": "AU",
  "Australia/Perth": "AU",
  "Australia/Adelaide": "AU",
  "Pacific/Auckland": "NZ",
  "America/Toronto": "CA",
  "America/Vancouver": "CA",
  "America/Winnipeg": "CA",
  "America/Montreal": "CA",
  "America/Mexico_City": "MX",
  "America/Sao_Paulo": "BR",
  "America/Santiago": "CL",
  "America/Bogota": "CO",
  "America/Lima": "PE",
  "America/Argentina/Buenos_Aires": "AR",
  "Africa/Johannesburg": "ZA",
  "Africa/Lagos": "NG",
  "Africa/Cairo": "EG",
  "Africa/Nairobi": "KE",
  "Europe/Luxembourg": "LU",
  "Europe/Bratislava": "SK",
  "Europe/Ljubljana": "SI",
  "Europe/Zagreb": "HR",
  "Europe/Sofia": "BG",
  "Europe/Tallinn": "EE",
  "Europe/Riga": "LV",
  "Europe/Vilnius": "LT",
  "Europe/Malta": "MT",
  "Asia/Nicosia": "CY",
  "Europe/Bucharest": "RO",
  "Atlantic/Reykjavik": "IS",
  "Asia/Saigon": "VN",
  "Asia/Katmandu": "NP",
  "America/Edmonton": "CA",
  "America/Halifax": "CA",
  "Australia/Hobart": "AU",
  "Australia/Darwin": "AU",
};

/** The region subtag of a BCP-47 language ("en-IN" → "IN",
 *  "zh-Hans-CN" → "CN", "en" → ""). */
function regionOf(language: string): string {
  const parts = (language ?? "").split(/[-_]/);
  for (let i = 1; i < parts.length; i++) {
    const p = parts[i]!;
    if (/^[A-Za-z]{2}$/.test(p)) return p.toUpperCase();
    if (/^\d{3}$/.test(p)) return p; // a UN M.49 region — no file uses one
  }
  return "";
}

/** The guess for a device with this time zone and browser language.
 *  Pure — the device values are passed in, so every case is testable.
 *  Null when nothing fits: the setup screen then asks, with no guess
 *  filled in. */
export function guessCountry(timeZone: string, language: string): CountryGuess | null {
  const tz = (timeZone ?? "").trim();
  const region = INDIA_ZONES.has(tz) ? "IN" : US_ZONES.has(tz) ? "US" : (ZONE_REGION[tz] ?? regionOf(language ?? ""));
  const country = countryOfRegion(region);
  if (country) return { countryId: country.id, currency: country.mainCurrency };
  return null;
}

/** The guess for THIS device, read from the device itself — the time
 *  zone and the browser language, nothing else. Never a location
 *  request, never a network call. */
export function deviceGuess(): CountryGuess | null {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone ?? "";
    const language = typeof navigator !== "undefined" ? (navigator.language ?? "") : "";
    return guessCountry(tz, language);
  } catch {
    return null;
  }
}

/** The rule that makes a saved answer win (C107): when the household
 *  already has a choice saved, that is the choice — the device guess
 *  is not even consulted. Only a household with nothing saved gets
 *  the guess, and only a guess of nothing gets an empty screen. */
export function resolveCountryChoice(saved: CountryChoice | null, guess: CountryGuess | null): CountryChoice | null {
  if (saved && saved.countryId) return saved;
  if (guess) return { countryId: guess.countryId, currency: guess.currency, secondCurrency: "" };
  return null;
}
