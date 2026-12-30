// The example plans a new budget can start with (SPEC U32, U33): a family of four
// that rents, has a car and two children, with round amounts and listed items. A
// plan only: no purchases, no accounts, no income. Where the amounts come from
// stands in docs/EXAMPLE_PLANS.md. They are examples to change, never advice.

import { COUNTRY_CATEGORY_RENAMES } from "./groups";

export type Needs = "car" | "own";
/** Name, amount, and for a yearly one the month it falls in. */
export interface ExampleItem {
  name: string;
  amount: number;
  due?: number;
  needs?: Needs;
}
export interface ExampleLine {
  /** The id of a starting category. */
  id: string;
  /** Whole units of the currency: a month, or a year. */
  month?: number;
  year?: number;
  needs?: Needs;
  items?: ExampleItem[];
}
/** Something a household owns or owes, with a round value to change. */
export interface ExampleThing {
  id: string;
  name: string;
  /** Whole units of the currency; what is owed is a plain number too. */
  amount: number;
  kind: "bank" | "investment" | "property" | "vehicle" | "gold" | "debt";
  type: string;
  /** Left out for somebody who rents, or has no car. */
  needs?: "home" | "car";
}
export interface ExamplePlan {
  id: "india" | "united-states" | "europe";
  name: string;
  currencies: string[];
  lines: ExampleLine[];
  things: ExampleThing[];
}
export interface HomeAnswers {
  home: "rent" | "own" | null;
  car: boolean | null;
  kids: boolean | null;
}

const each = (...items: [string, number, number?, Needs?][]): ExampleItem[] =>
  items.map(([name, amount, due, needs]) => ({ name, amount, due, needs }));

const thing = (id: string, name: string, amount: number, kind: ExampleThing["kind"], type: string, needs?: ExampleThing["needs"]) => ({
  id,
  name,
  amount,
  kind,
  type,
  needs,
});

const INDIA: ExamplePlan = {
  id: "india",
  name: "India, a big city",
  currencies: ["INR"],
  things: [
    thing("savings", "Savings account", 100_000, "bank", "bank"),
    thing("fund_1", "Index mutual fund", 700_000, "investment", "investment"),
    thing("fund_2", "Flexi-cap mutual fund", 600_000, "investment", "investment"),
    thing("fund_3", "Tax-saving mutual fund (ELSS)", 500_000, "investment", "investment"),
    thing("home", "House", 5_000_000, "property", "property", "home"),
    thing("car", "Car", 1_000_000, "vehicle", "vehicle", "car"),
    thing("gold", "Gold jewelry", 1_000_000, "gold", "gold"),
  ],
  lines: [
    { id: "rent_or_mortgage", month: 35_000 },
    { id: "society_maintenance", month: 3_500, needs: "own" },
    { id: "domestic_help", month: 6_500, items: each(["House help", 3_000], ["Cook", 3_000], ["Car cleaner", 500, undefined, "car"]) },
    { id: "electricity_and_gas", month: 3_000 },
    { id: "cooking_gas", month: 950 },
    { id: "internet", month: 900 },
    { id: "phone", month: 1_000 },
    { id: "subscriptions", month: 500, items: each(["Streaming", 500]) },
    {
      id: "groceries",
      month: 15_000,
      items: each(["Milk delivery", 1_800], ["Fruit and vegetables", 4_000], ["Rice, flour and dal", 3_500]),
    },
    { id: "restaurants", month: 4_000 },
    { id: "car_payment", month: 12_000 },
    { id: "gas_and_charging", month: 4_000 },
    { id: "car_insurance", month: 1_000 },
    { id: "car_maintenance", year: 12_000 },
    { id: "public_transit", month: 1_500, items: each(["Metro or train pass", 1_500]) },
    { id: "school", month: 14_000, items: each(["First child", 7_000], ["Second child", 7_000]) },
    { id: "school_bus_and_meals", month: 3_000, items: each(["School bus", 3_000]) },
    { id: "tutoring", month: 3_000, items: each(["Tuition classes", 3_000]) },
    { id: "extracurricular", month: 2_000, items: each(["Swimming", 1_000], ["Music or dance", 1_000]) },
    { id: "school_supplies", year: 12_000, items: each(["Books", 6_000, 4], ["Stationery", 1_500, 4], ["Uniforms and shoes", 4_500, 4]) },
    { id: "health_insurance", month: 2_500 },
    { id: "medical_and_dental", month: 1_500 },
    { id: "personal_care", month: 1_000 },
    { id: "household_supplies", month: 1_500 },
    { id: "clothes", year: 24_000 },
    { id: "entertainment", month: 500, items: each(["Movies", 500]) },
    { id: "travel", year: 40_000, items: each(["Trip to the home town", 15_000, 5], ["Family holiday", 25_000, 12]) },
    { id: "festivals", year: 20_000, items: each(["Holi", 10_000, 3], ["Diwali", 10_000, 10]) },
    { id: "gifts", year: 10_000, items: each(["Weddings", 6_000], ["Birthdays", 4_000]) },
  ],
};

const UNITED_STATES: ExamplePlan = {
  id: "united-states",
  name: "United States",
  currencies: ["USD"],
  things: [
    thing("checking", "Checking account", 5_000, "bank", "bank"),
    thing("savings", "Savings account", 20_000, "bank", "bank"),
    thing("workplace", "401(k)", 90_000, "investment", "retirement"),
    thing("ira", "Roth IRA", 30_000, "investment", "retirement"),
    thing("fund_1", "Brokerage, index funds", 25_000, "investment", "investment"),
    thing("home", "House", 400_000, "property", "property", "home"),
    thing("mortgage", "Mortgage", 280_000, "debt", "loan", "home"),
    thing("car", "Car", 25_000, "vehicle", "vehicle", "car"),
  ],
  lines: [
    { id: "rent_or_mortgage", month: 1_900 },
    { id: "home_or_renters_insurance", month: 20 },
    { id: "electricity_and_gas", month: 200 },
    { id: "water_and_trash", month: 90 },
    { id: "internet", month: 75 },
    { id: "phone", month: 140 },
    { id: "subscriptions", month: 45, items: each(["Video streaming", 30], ["Music", 15]) },
    { id: "groceries", month: 900, items: each(["Supermarket", 750], ["Warehouse club", 150]) },
    { id: "restaurants", month: 350, items: each(["Family dinners", 200], ["Lunches at work", 150]) },
    { id: "car_payment", month: 420 },
    { id: "car_insurance", month: 170 },
    { id: "gas_and_charging", month: 210 },
    { id: "parking_and_tolls", month: 30 },
    { id: "car_maintenance", year: 900, items: each(["Oil changes", 200], ["Tires and repairs", 700]) },
    { id: "childcare", month: 600, items: each(["After-school care", 600]) },
    { id: "extracurricular", month: 120, items: each(["Swimming", 60], ["Music lessons", 60]) },
    { id: "school_supplies", year: 300, items: each(["Books", 100, 8], ["Stationery and backpacks", 200, 8]) },
    { id: "kids_clothes", year: 500 },
    { id: "medical_and_dental", year: 2_000, items: each(["Doctor and dentist", 1_400], ["Prescriptions", 600]) },
    { id: "fitness", month: 50 },
    { id: "personal_care", month: 80 },
    { id: "household_supplies", month: 70 },
    { id: "clothes", year: 1_500 },
    { id: "entertainment", month: 120, items: each(["Movies", 40], ["Days out", 80]) },
    { id: "travel", year: 2_500, items: each(["Summer vacation", 1_800, 7], ["Visiting family", 700, 11]) },
    { id: "gifts", year: 1_000, items: each(["Winter holidays", 600, 12], ["Birthdays", 400]) },
    { id: "donations", year: 600 },
  ],
};

const EUROPE: ExamplePlan = {
  id: "europe",
  name: "Europe",
  currencies: ["EUR", "GBP"],
  things: [
    thing("checking", "Current account", 3_000, "bank", "bank"),
    thing("savings", "Savings account", 15_000, "bank", "bank"),
    thing("fund_1", "Index funds (ETF)", 20_000, "investment", "investment"),
    thing("pension", "Private pension", 30_000, "investment", "retirement"),
    thing("home", "Home", 320_000, "property", "property", "home"),
    thing("mortgage", "Mortgage", 210_000, "debt", "loan", "home"),
    thing("car", "Car", 18_000, "vehicle", "vehicle", "car"),
  ],
  lines: [
    { id: "rent_or_mortgage", month: 1_250 },
    { id: "home_or_renters_insurance", month: 15 },
    { id: "electricity_and_gas", month: 190 },
    { id: "internet", month: 40 },
    { id: "phone", month: 40 },
    { id: "subscriptions", month: 35, items: each(["Video streaming", 20], ["Music", 15]) },
    { id: "groceries", month: 700, items: each(["Supermarket", 550], ["Bakery and market", 150]) },
    { id: "restaurants", month: 220 },
    { id: "car_payment", month: 200 },
    { id: "car_insurance", month: 65 },
    { id: "gas_and_charging", month: 160 },
    { id: "parking_and_tolls", month: 20 },
    { id: "car_maintenance", year: 900, items: each(["Service and inspection", 500], ["Tires", 400, 10]) },
    { id: "public_transit", month: 120, items: each(["Monthly passes", 120]) },
    { id: "childcare", month: 250, items: each(["Kindergarten or after-school care", 250]) },
    { id: "extracurricular", month: 80, items: each(["Swimming", 40], ["Music school", 40]) },
    { id: "school_supplies", year: 300, items: each(["Books", 150, 8], ["Stationery and bags", 150, 8]) },
    { id: "kids_clothes", year: 600 },
    { id: "medical_and_dental", year: 900 },
    { id: "personal_care", month: 70 },
    { id: "household_supplies", month: 60 },
    { id: "furniture_and_decor", year: 900 },
    { id: "clothes", year: 1_500 },
    { id: "entertainment", month: 100, items: each(["Movies", 30], ["Days out", 70]) },
    { id: "travel", year: 3_000, items: each(["Summer holiday", 2_400, 7], ["Visiting family", 600, 12]) },
    { id: "gifts", year: 800, items: each(["Christmas", 500, 12], ["Birthdays", 300]) },
  ],
};

const NAMES: Record<string, string> = {
  rent_or_mortgage: "Rent or mortgage",
  home_or_renters_insurance: "Home or renters insurance",
  society_maintenance: "Society maintenance",
  furniture_and_decor: "Furniture and decor",
  domestic_help: "Domestic help",
  electricity_and_gas: "Electricity and gas",
  water_and_trash: "Water and trash",
  cooking_gas: "Cooking gas",
  internet: "Internet",
  phone: "Phone",
  subscriptions: "Subscriptions",
  groceries: "Groceries",
  restaurants: "Restaurants",
  car_payment: "Auto payment / EMI",
  car_insurance: "Car insurance",
  gas_and_charging: "Gas and charging",
  parking_and_tolls: "Parking and tolls",
  car_maintenance: "Car maintenance",
  public_transit: "Public transit",
  childcare: "Childcare",
  school: "School fees",
  school_bus_and_meals: "School bus and meals",
  tutoring: "Tutoring and tuition classes",
  extracurricular: "Extracurricular activities",
  school_supplies: "School supplies and uniforms",
  kids_clothes: "Kids' clothes",
  health_insurance: "Health insurance",
  medical_and_dental: "Medical and dental",
  fitness: "Fitness",
  personal_care: "Personal care",
  household_supplies: "Household supplies",
  clothes: "Clothes",
  entertainment: "Entertainment",
  travel: "Travel",
  festivals: "Festivals",
  gifts: "Gifts",
  donations: "Donations",
};

/** What a line is called before there is a sheet, as the country says it. */
export function exampleName(id: string, countryId: string): string {
  const name = NAMES[id] ?? id;
  return COUNTRY_CATEGORY_RENAMES[countryId]?.[name] ?? name;
}

const CAR = ["car_payment", "car_insurance", "gas_and_charging", "parking_and_tolls", "car_maintenance"];
const KIDS = ["childcare", "school", "school_bus_and_meals", "tutoring", "extracurricular", "school_supplies", "kids_clothes"];

/** The plan for a country, when there is one in its currency. Amounts are never
 *  converted: rent in Zurich is no multiple of rent in Berlin. */
export function examplePlanFor(countryId: string, currency: string): ExamplePlan | null {
  if (countryId === "india") return currency === "INR" ? INDIA : null;
  return [UNITED_STATES, EUROPE].find((p) => p.currencies.includes(currency)) ?? null;
}

/** The lines that fit the four answers: no petrol without a car, no school without children. */
export function linesFor(plan: ExamplePlan, a: HomeAnswers | null | undefined): ExampleLine[] {
  const fits = (n?: Needs): boolean => n === undefined || (n === "own" ? a?.home === "own" : a?.car !== false);
  return plan.lines
    .filter((l) => fits(l.needs) && !(a?.car === false && CAR.includes(l.id)) && !(a?.kids === false && KIDS.includes(l.id)))
    .map((l) => {
      const items = (l.items ?? []).filter((i) => fits(i.needs));
      const less = (l.items ?? []).reduce((s, i) => s + i.amount, 0) - items.reduce((s, i) => s + i.amount, 0);
      return { ...l, items, ...(l.month !== undefined ? { month: l.month - less } : { year: (l.year ?? 0) - less }) };
    })
    .filter((l) => (l.month ?? l.year ?? 0) > 0);
}

/** What the plan costs in a usual month, the yearly lines as a twelfth. */
export const monthOfPlan = (lines: ExampleLine[]): number => Math.round(lines.reduce((s, l) => s + (l.month ?? (l.year ?? 0) / 12), 0));

/** What is owned and owed, by the answers: no house for somebody who rents. */
export const thingsFor = (plan: ExamplePlan, a: HomeAnswers | null | undefined): ExampleThing[] =>
  plan.things.filter((t) => (t.needs === "home" ? a?.home !== "rent" : t.needs === "car" ? a?.car !== false : true));

/** Whole units: what is owned less what is owed. */
export const worthOf = (things: ExampleThing[]): number => things.reduce((s, t) => s + (t.kind === "debt" ? -t.amount : t.amount), 0);

const THING = "example_start_";
export const thingAccountId = (t: ExampleThing): string => THING + t.id;

/** Still as the example plan put it there: same name, same value. One that was
 *  changed is the household's own from then on. */
export const isExampleAccount = (a: {
  accountId: string;
  name: string;
  currentBalance: number | null;
  active: boolean | number;
}): boolean => {
  if (!a.active || !a.accountId.startsWith(THING)) return false;
  const id = a.accountId.slice(THING.length);
  return [INDIA, UNITED_STATES, EUROPE].some((p) =>
    p.things.some((t) => t.id === id && t.name === a.name && Math.abs(a.currentBalance ?? 0) === t.amount),
  );
};
