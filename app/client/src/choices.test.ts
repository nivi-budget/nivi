import { describe, expect, test } from "bun:test";
import { COUNTRY_CHOICES, currencyChoice, currencyChoices, findChoices, LISTED_CURRENCIES } from "./choices";
import { currencySign, currencyWords } from "./currency";

const all = (own: string[] = []) => currencyChoices(own);
const codes = (typed: string) => findChoices(all(), typed).map((c) => c.value);

describe("U31. The list of currencies", () => {
  test("holds the currencies of the listed countries, once each, and no old or odd ones", () => {
    expect(LISTED_CURRENCIES.length).toBeLessThan(50);
    expect(new Set(LISTED_CURRENCIES).size).toBe(LISTED_CURRENCIES.length);
    for (const c of ["EUR", "USD", "INR", "GBP", "JPY", "PLN"]) expect(LISTED_CURRENCIES).toContain(c);
    for (const c of ["ADP", "DEM", "XAU", "XTS", "USN", "CHE"]) expect(LISTED_CURRENCIES).not.toContain(c);
  });
  test("is one alphabetical list: none stands apart at the top, and nothing twice", () => {
    const names = all(["SEK", "usd", ""]).map((c) => c.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
    expect(names).toHaveLength(LISTED_CURRENCIES.length);
    expect(names.indexOf("Euro")).toBeLessThan(names.indexOf("Indian Rupee"));
    expect(names.indexOf("Indian Rupee")).toBeLessThan(names.indexOf("US Dollar"));
  });
  test("one that is in use already is in its place, even when no listed country has it; one left out is left out", () => {
    const names = all(["GEL"]).map((c) => c.name);
    expect(names).toContain("Georgian Lari");
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
    expect(currencyChoices(["USD"], ["USD"]).some((c) => c.value === "USD")).toBe(false);
  });
  test("each has a sign, a name and a code", () => {
    expect(currencyChoice("EUR")).toMatchObject({ sign: "€", name: "Euro", note: "EUR" });
    expect([currencySign("PLN"), currencySign("SEK"), currencySign("CAD"), currencySign("CHF")]).toEqual(["zł", "kr", "CA$", "CHF"]);
    expect(currencyWords("INR")).toBe("Indian Rupee (₹)");
  });
});

describe("U31. Typing narrows a list", () => {
  test("by name, code, sign, a later word, and a country that uses it", () => {
    expect(codes("euro")).toEqual(["EUR"]);
    expect(codes("eu")[0]).toBe("EUR");
    expect(codes("€")).toEqual(["EUR"]);
    expect(codes("rupee")).toEqual(expect.arrayContaining(["INR", "PKR"]));
    expect(codes("germ")).toEqual(["EUR"]);
    expect(codes("UK")).toEqual(["GBP"]);
    expect(codes("  ZLOTY ")).toEqual(["PLN"]);
    expect(codes("qqq")).toEqual([]);
    expect(codes("")).toHaveLength(LISTED_CURRENCIES.length);
  });
  test("a country by its name, another name or its currency", () => {
    const at = (typed: string) => findChoices(COUNTRY_CHOICES, typed).map((c) => c.name);
    expect(at("ger")).toEqual(["Germany"]);
    expect(at("united")).toEqual(["United Arab Emirates", "United Kingdom", "United States"]);
    expect(at("usa")).toEqual(["United States"]);
    expect(at("holl")).toEqual(["Netherlands"]);
    expect(at("eur").length).toBeGreaterThan(15);
  });
});
