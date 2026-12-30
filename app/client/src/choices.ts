// What the searchable lists hold and how typing narrows them (U31). Countries
// come from countries/list.ts; the currencies are the ones those countries use,
// not every code a browser knows (there are over 150, old ones among them).

import type { ReactNode } from "react";
import { COUNTRIES } from "./countries";
import { currencyName, currencySign } from "./currency";

export interface Choice {
  value: string;
  name: string;
  /** The sign in front: $, €, ₹. */
  sign?: string;
  /** A small picture in front, instead of a sign. */
  icon?: ReactNode;
  /** Small and gray at the end: a code. */
  note?: string;
  /** Other words that find it. */
  also?: string[];
}

const plain = (s: string): string =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

/** Best fit first: the name or the code starts with what was typed, then a word
 *  in the name does, then the other words, such as a country for its currency. */
export function findChoices(choices: Choice[], typed: string): Choice[] {
  const q = plain(typed);
  if (!q) return choices;
  const rank = (c: Choice): number => {
    const name = plain(c.name);
    if (name.startsWith(q) || plain(c.note ?? "").startsWith(q) || c.sign === typed.trim()) return 0;
    if (name.split(/[\s(-]+/).some((w) => w.startsWith(q))) return 1;
    if ((c.also ?? []).some((w) => plain(w).startsWith(q))) return 2;
    return 3;
  };
  return choices
    .map((c) => ({ c, r: rank(c) }))
    .filter((x) => x.r < 3)
    .sort((a, b) => a.r - b.r)
    .map((x) => x.c);
}

const listed = COUNTRIES.filter((c) => c.id !== "simple");

const OTHER_NAMES: Record<string, string[]> = {
  "united-states": ["US", "USA", "America"],
  "united-kingdom": ["UK", "Great Britain", "England", "Scotland", "Wales"],
  "united-arab-emirates": ["UAE", "Dubai"],
  netherlands: ["Holland"],
  czechia: ["Czech Republic"],
  turkey: ["Türkiye"],
  "south-korea": ["Korea"],
};

/** The value is the country's id. The answer for "not in this list" always stays in sight. */
export const COUNTRY_CHOICES: Choice[] = COUNTRIES.map((c) => ({
  value: c.id,
  name: c.name,
  note: c.id === "simple" ? undefined : c.mainCurrency,
  also: OTHER_NAMES[c.id],
}));

/** The currencies to choose from, by name. */
export const LISTED_CURRENCIES: string[] = [...new Set(listed.map((c) => c.mainCurrency))].sort((a, b) =>
  currencyName(a).localeCompare(currencyName(b)),
);

export const currencyChoice = (code: string): Choice => ({
  value: code,
  name: currencyName(code),
  sign: currencySign(code),
  note: code,
  also: listed.filter((c) => c.mainCurrency === code).flatMap((c) => [c.name, ...(OTHER_NAMES[c.id] ?? [])]),
});

/** The currencies to choose from in one alphabetical list, with none set apart at
 *  the top. A code that is already in use is in it too, even one no listed country has. */
export function currencyChoices(own: string[], exclude: string[] = []): Choice[] {
  const codes = new Set([...LISTED_CURRENCIES, ...own.map((c) => c.trim().toUpperCase())]);
  return [...codes]
    .filter((c) => /^[A-Z]{3}$/.test(c) && !exclude.includes(c))
    .map(currencyChoice)
    .sort((a, b) => a.name.localeCompare(b.name));
}
