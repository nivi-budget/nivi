// Turns an answer from the bank connection into changes for the budget. Pure:
// it reads nothing and saves nothing, so every case can be tested with a
// made-up bank. The household's rules are not here; the server runs them, with
// the one rule function, on what this adds.
import { isAtmCategory, saysCashOut } from "./cash";
import { matchBooked } from "./statement";

export interface FeedAccount {
  id: string;
  name: string;
  mask: string;
  type: string;
  subtype: string;
  currentCents: number | null;
  limitCents: number | null;
  currency: string;
}
export interface FeedTxn {
  id: string;
  pendingId: string;
  accountId: string;
  date: string;
  name: string;
  merchant: string;
  amountCents: number;
  pending: boolean;
  primary: string;
  detailed: string;
}
export interface Feed {
  accounts: FeedAccount[];
  transactions: FeedTxn[];
}

export interface HomeAccount {
  accountId: string;
  name: string;
  last4: string;
  acctType: string;
  /** There is a Cash account that money taken out of here goes to. */
  toCash?: boolean;
  bankId: string;
  fromBank: boolean;
  active: boolean;
}
export interface HomeTxn {
  txnId: string;
  ref: string;
  source: string;
  date: string;
  accountId: string;
  amountCents: number;
  text: string;
  pending: boolean;
  deleted: boolean;
  split: boolean;
  paired: boolean;
  transferLike: boolean;
}
export interface HomeCategory {
  categoryId: string;
  name: string;
  grp: string;
  type: string;
  excluded: boolean;
  active: boolean;
}
export interface Learned {
  merchant: string;
  category: string;
}

export interface NewTxn {
  txnId: string;
  ref: string;
  accountId: string;
  accountName: string;
  date: string;
  merchant: string;
  bankText: string;
  amountCents: number;
  pending: boolean;
  category: HomeCategory | null;
  source: "learned" | "bank" | "transfer_pair" | "none";
  pairId: string;
  excluded: boolean;
  /** "" = nothing to ask. */
  review: "" | "uncategorized" | "unpaired_transfer" | "split_candidate";
}
export interface FeedPlan {
  add: NewTxn[];
  /** A row that is here already gets the bank's final version. */
  settle: { txnId: string; ref: string; date: string; amountCents: number; bankText: string; pending: boolean; askSplit: boolean }[];
  /** Pending purchases the bank took back. */
  gone: string[];
  /** The other side of a transfer that was already here. */
  pair: { txnId: string; pairId: string; category: HomeCategory | null }[];
  balances: { accountId: string; cents: number; limitCents: number | null }[];
  link: { accountId: string; bankId: string }[];
  /** Accounts nobody has said what to do with yet. Their purchases wait. */
  unknown: FeedAccount[];
}

export const MIXED = "MIXED";
const norm = (s: string): string =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
const days = (a: string, b: string): number => Math.abs(Math.round((Date.parse(a) - Date.parse(b)) / 86_400_000));

// ------------------------------------------------------- the bank's own guess

/** Names a household may use for one meaning, best first. The first that exists
 *  and is switched on is taken; nothing is ever made up. */
const MEANS = {
  groceries: ["Groceries"],
  coffee: ["Coffee", "Coffee Shops", "Restaurants"],
  restaurants: ["Restaurants", "Restaurants & Bars", "Dining Out", "Dining out"],
  delivery: ["Food delivery", "Restaurants", "Restaurants & Bars"],
  gas: ["Gas and charging", "Petrol", "Gas", "Gas & Fuel"],
  ride: ["Taxi and rideshare", "Taxi & Ride Shares", "Public transit"],
  parking: ["Parking and tolls", "Parking & Tolls", "Parking"],
  transit: ["Public transit", "Taxi and rideshare"],
  car: ["Car maintenance", "Auto Maintenance", "Auto & Transport"],
  shopping: ["General shopping", "Shopping", "Household supplies"],
  clothes: ["Clothes", "Clothing"],
  electronics: ["Electronics", "General shopping", "Shopping"],
  home: ["Home repairs", "Home repairs and maintenance", "Home Improvement", "Furniture", "Household supplies"],
  fun: ["Entertainment", "Entertainment & Recreation", "Fun & Games"],
  subs: ["Subscriptions", "Entertainment"],
  rent: ["Rent or mortgage", "Rent", "Mortgage", "Rent & Mortgage"],
  power: ["Electricity and gas", "Gas & Electric", "Electricity", "Utilities"],
  internet: ["Internet", "Internet & Cable"],
  phone: ["Phone"],
  water: ["Water and trash", "Water", "Garbage"],
  fees: ["Bank fees", "Financial Fees", "Bank & Card Fees"],
  medical: ["Medical and dental", "Medical", "Medical & Pharmacy"],
  pharmacy: ["Pharmacy", "Medical and dental", "Medical"],
  fitness: ["Fitness"],
  care: ["Personal care", "Personal Care"],
  travel: ["Travel", "Travel & Vacation"],
  give: ["Donations", "Charitable Giving", "Charity", "Charity / Donations"],
  taxes: ["Taxes"],
  insurance: ["Insurance", "Car insurance"],
  childcare: ["Childcare", "Child Care"],
  school: ["Online courses and study fees", "Courses and books", "Education", "College tuition", "Tuition", "School fees", "School"],
  loan: ["Loan payment", "Loan Payment", "Loan Repayment"],
  student: ["Student loan", "Student Loans", "Loan payment"],
  carloan: ["Auto payment / EMI", "Car payment", "Auto Payment", "Loan payment"],
  cash: ["Cash withdrawn", "Cash & ATM"],
  pets: ["Pet food and supplies", "Pets"],
  vet: ["Vet", "Pets"],
  services: ["Legal and financial services", "Miscellaneous"],
  other: ["Miscellaneous"],
} as const;
type Meaning = keyof typeof MEANS;

/** Words in the shop's name say more than the bank's group. */
const WORDS: [RegExp, Meaning][] = [
  [
    /\b(costco|walmart|safeway|trader joe|whole foods|sprouts|kroger|aldi|h mart|99 ranch|grocer|supermarket|bigbasket|dmart)\b/,
    "groceries",
  ],
  [/\b(doordash|uber eats|grubhub|instacart|swiggy|zomato)\b/, "delivery"],
  [/\b(uber|lyft|taxi|ola)\b/, "ride"],
  [/\b(starbucks|philz|blue bottle|peets?|coffee|cafe)\b/, "coffee"],
  [/\b(shell|chevron|arco|valero|exxon|supercharg|chargepoint|electrify)\b/, "gas"],
  [/\b(netflix|spotify|hulu|disney|youtube|icloud|patreon)\b/, "subs"],
  [/\b(xfinity|comcast|broadband|fiber)\b/, "internet"],
  [/\b(t mobile|at t|verizon|airtel|jio)\b/, "phone"],
];
/** Everyday words, asked last: the only hint on a statement, where no bank says what kind
 *  of shop it is. Only words that hardly ever mean something else. */
const KINDS: [RegExp, Meaning][] = [
  [/\b(airlines?|airways|hotels?|hostel|motel|inn|airbnb|booking com)\b/, "travel"],
  [/\b(pharmacy|drugstore|walgreens|cvs|apotheke)\b/, "pharmacy"],
  [/\b(dental|dentist|orthodontics|clinic|hospital|zahnarzt)\b/, "medical"],
  [/\b(gym|fitness|yoga)\b/, "fitness"],
  [/\b(cinema|theat(er|re)|kino)\b/, "fun"],
  [/\b(restaurant|diner|grill|pizz(a|eria)|noodles?|sushi|tacos?|taqueria|burgers?|bistro|bakery|dhaba)\b/, "restaurants"],
  [/\b(market|groceries|supermarkt|kirana)\b/, "groceries"],
  [/\b(fuel|petrol|gas station|tankstelle)\b/, "gas"],
  [/\b(parking|toll)\b/, "parking"],
  [/\b(internet)\b/, "internet"],
  [/\b(electric|electricity|power)\b/, "power"],
  [/\b(subscription)\b/, "subs"],
  [/\b(rent|miete)\b(?! (a|the)\b)/, "rent"],
];
const DETAILED: [string, Meaning][] = [
  ["FOOD_AND_DRINK_GROCERIES", "groceries"],
  ["FOOD_AND_DRINK_COFFEE", "coffee"],
  ["FOOD_AND_DRINK", "restaurants"],
  ["TRANSPORTATION_GAS", "gas"],
  ["TRANSPORTATION_PARKING", "parking"],
  ["TRANSPORTATION_TOLLS", "parking"],
  ["TRANSPORTATION_TAXIS", "ride"],
  ["TRANSPORTATION_PUBLIC_TRANSIT", "transit"],
  ["TRANSPORTATION", "transit"],
  ["GENERAL_MERCHANDISE_CLOTHING", "clothes"],
  ["GENERAL_MERCHANDISE_ELECTRONICS", "electronics"],
  ["GENERAL_MERCHANDISE_PET", "pets"],
  ["GENERAL_MERCHANDISE", "shopping"],
  ["RENT_AND_UTILITIES_RENT", "rent"],
  ["RENT_AND_UTILITIES_GAS_AND_ELECTRICITY", "power"],
  ["RENT_AND_UTILITIES_INTERNET", "internet"],
  ["RENT_AND_UTILITIES_TELEPHONE", "phone"],
  ["RENT_AND_UTILITIES_WATER", "water"],
  ["RENT_AND_UTILITIES_SEWAGE", "water"],
  ["RENT_AND_UTILITIES", "power"],
  ["ENTERTAINMENT_TV", "subs"],
  ["ENTERTAINMENT_MUSIC", "subs"],
  ["ENTERTAINMENT", "fun"],
  ["HOME_IMPROVEMENT", "home"],
  ["BANK_FEES", "fees"],
  ["MEDICAL_PHARMAC", "pharmacy"],
  ["MEDICAL_VET", "vet"],
  ["MEDICAL", "medical"],
  ["PERSONAL_CARE_GYM", "fitness"],
  ["PERSONAL_CARE", "care"],
  ["TRAVEL", "travel"],
  ["GOVERNMENT_AND_NON_PROFIT_DONATIONS", "give"],
  ["GOVERNMENT_AND_NON_PROFIT_TAX", "taxes"],
  ["GENERAL_SERVICES_INSURANCE", "insurance"],
  ["GENERAL_SERVICES_CHILDCARE", "childcare"],
  ["GENERAL_SERVICES_EDUCATION", "school"],
  ["GENERAL_SERVICES_AUTOMOTIVE", "car"],
  ["GENERAL_SERVICES", "services"],
  ["LOAN_PAYMENTS_MORTGAGE", "rent"],
  ["LOAN_PAYMENTS_CAR", "carloan"],
  ["LOAN_PAYMENTS_STUDENT", "student"],
  ["LOAN_PAYMENTS", "loan"],
];
const MIXED_SHOPS = /\b(amazon|costco|target|walmart)\b/;

/** Money taken out of a machine. The bank's own code calls it a transfer. */
const cashOut = (t: Pick<FeedTxn, "name" | "merchant" | "detailed" | "amountCents">): boolean =>
  t.amountCents > 0 && (t.detailed.startsWith("TRANSFER_OUT_WITHDRAWAL") || saysCashOut(`${t.name} ${t.merchant}`));

export function bankGuess(
  t: Pick<FeedTxn, "name" | "merchant" | "primary" | "detailed" | "amountCents">,
  cats: HomeCategory[],
  toCash = false,
): HomeCategory | null {
  const on = new Map(cats.filter((c) => c.active && c.type !== "transfer").map((c) => [c.name.toLowerCase(), c]));
  const pick = (m: Meaning): HomeCategory | null => {
    for (const n of MEANS[m]) {
      const c = on.get(n.toLowerCase());
      if (c) return c;
    }
    return null;
  };
  if (cashOut(t)) return (toCash ? cats.find((c) => c.active && isAtmCategory(c)) : undefined) ?? pick("cash");
  // Income is never guessed: which person's pay it is, the household decides.
  if (t.primary === "INCOME" || t.primary.startsWith("TRANSFER")) return null;
  const shop = norm(t.merchant || t.name);
  for (const [re, m] of WORDS)
    if (re.test(shop)) {
      const c = pick(m);
      if (c) return c;
    }
  const code = t.detailed || t.primary;
  for (const [start, m] of DETAILED)
    if (code.startsWith(start) || (t.detailed === "" && start === t.primary)) {
      const c = pick(m);
      if (c) return c;
    }
  // A purchase the bank did put in a group stays with the bank's word.
  if (code === "" && t.amountCents > 0)
    for (const [re, m] of KINDS)
      if (re.test(shop)) {
        const c = pick(m);
        if (c) return c;
      }
  return null;
}

/** The guess for a line of a statement, which has nothing but its text. A shop that sells
 *  everything stays a question, and so does money in. */
export function statementGuess(description: string, amountCents: number, cats: HomeCategory[]): HomeCategory | null {
  if (amountCents <= 0 || MIXED_SHOPS.test(norm(description))) return null;
  return bankGuess({ name: description, merchant: "", primary: "", detailed: "", amountCents }, cats);
}

// -------------------------------------------------------------------- learned

/** What this household usually files a shop under. The longest name wins. */
export function learnedFor(shop: string, learned: Learned[]): Learned | null {
  const name = norm(shop);
  let best: Learned | null = null;
  let len = 0;
  for (const l of learned) {
    const key = norm(l.merchant);
    if (key.length < 3 || !l.category) continue;
    if ((name === key || name.startsWith(`${key} `)) && key.length > len) {
      best = l;
      len = key.length;
    }
  }
  return best;
}

/** Shops filed the same way at least twice, in three of five cases or more.
 *  What is known already, or was changed by a person, is left alone. */
export function learnShops(
  rows: { merchant: string; category: string }[],
  known: string[],
): { merchant: string; category: string; total: number; share: number }[] {
  const have = new Set(known.map(norm));
  const per = new Map<string, { name: string; counts: Map<string, number> }>();
  for (const r of rows) {
    const key = norm(r.merchant);
    if (key.length < 3 || have.has(key)) continue;
    const e = per.get(key) ?? { name: r.merchant, counts: new Map<string, number>() };
    e.counts.set(r.category, (e.counts.get(r.category) ?? 0) + 1);
    per.set(key, e);
  }
  const out: { merchant: string; category: string; total: number; share: number }[] = [];
  for (const { name, counts } of per.values()) {
    const total = [...counts.values()].reduce((a, b) => a + b, 0);
    const [category, n] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]!;
    if (total >= 2 && n / total >= 0.6) out.push({ merchant: name, category, total, share: Math.round((n / total) * 100) / 100 });
  }
  return out;
}

// ------------------------------------------------------------------ transfers

const transferText = (t: FeedTxn): boolean =>
  t.primary.startsWith("TRANSFER") ||
  t.detailed.startsWith("LOAN_PAYMENTS_CREDIT_CARD") ||
  /payment|transfer|autopay|online pymt|withdrawal to|deposit from/.test(norm(t.name));
const isCard = (a: { acctType: string }): boolean => /credit/i.test(a.acctType);
const isInvestment = (a: { acctType: string }): boolean => /invest|broker|ira|roth|401|hsa|retire/i.test(a.acctType);

// ----------------------------------------------------------------------- plan

export function planFeed(input: {
  feed: Feed;
  accounts: HomeAccount[];
  txns: HomeTxn[];
  categories: HomeCategory[];
  learned: Learned[];
  /** The first day the bank was asked about. */
  from: string;
  ignored: string[];
}): FeedPlan {
  const { feed, categories: cats } = input;
  const plan: FeedPlan = { add: [], settle: [], gone: [], pair: [], balances: [], link: [], unknown: [] };
  const byId = new Map(input.accounts.map((a) => [a.accountId, a]));

  // Which account is which. The bank's id decides; after a new sign-in ids can
  // change, then the last four digits do, when only one account fits.
  const home = new Map<string, HomeAccount>();
  const taken = new Set<string>();
  for (const f of feed.accounts) {
    const a = input.accounts.find((x) => x.bankId === f.id && f.id !== "");
    if (a) {
      home.set(f.id, a);
      taken.add(a.accountId);
    }
  }
  for (const f of feed.accounts) {
    if (home.has(f.id)) continue;
    const fits = f.mask
      ? input.accounts.filter((a) => a.active && a.fromBank && !taken.has(a.accountId) && a.last4.replace(/\D/g, "").slice(-4) === f.mask)
      : [];
    const twins = feed.accounts.filter((x) => x.mask === f.mask && !home.has(x.id));
    if (fits.length === 1 && twins.length === 1) {
      home.set(f.id, fits[0]!);
      taken.add(fits[0]!.accountId);
      plan.link.push({ accountId: fits[0]!.accountId, bankId: f.id });
    } else if (!input.ignored.includes(f.id)) plan.unknown.push(f);
  }
  for (const f of feed.accounts) {
    const a = home.get(f.id);
    if (a && f.currentCents !== null) plan.balances.push({ accountId: a.accountId, cents: f.currentCents, limitCents: f.limitCents });
  }

  const byRef = new Map(input.txns.filter((t) => t.ref !== "" && t.source === "plaid").map((t) => [t.ref, t]));
  const feedIds = new Set(feed.transactions.map((t) => t.id));
  const settled = new Set<string>();
  const settle = (row: HomeTxn, t: FeedTxn): void => {
    settled.add(row.txnId);
    plan.settle.push({
      txnId: row.txnId,
      ref: t.id,
      date: t.date,
      amountCents: t.amountCents,
      bankText: t.name,
      pending: t.pending,
      askSplit: row.split && row.amountCents !== t.amountCents,
    });
  };
  // A pending purchase whose final version is in the same answer is one purchase.
  const replaced = new Set(feed.transactions.map((t) => t.pendingId).filter((x) => x !== ""));
  const fresh: FeedTxn[] = [];
  for (const t of [...feed.transactions].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))) {
    const acct = home.get(t.accountId);
    if (!acct || t.amountCents === 0 || replaced.has(t.id)) continue;
    const here = byRef.get(t.id);
    if (here) {
      if (!here.deleted && here.pending && (!t.pending || here.amountCents !== t.amountCents)) settle(here, t);
      continue;
    }
    const before = t.pendingId ? byRef.get(t.pendingId) : undefined;
    if (before && !settled.has(before.txnId)) {
      // Taken out by hand while it was pending: it stays out.
      if (!before.deleted) settle(before, t);
      continue;
    }
    // Some banks don't say which pending purchase this was.
    const lost = t.pending
      ? undefined
      : input.txns.find(
          (x) =>
            x.pending &&
            !x.deleted &&
            x.source === "plaid" &&
            !settled.has(x.txnId) &&
            !feedIds.has(x.ref) &&
            x.accountId === acct.accountId &&
            x.amountCents === t.amountCents &&
            days(x.date, t.date) <= 7,
        );
    if (lost) {
      settle(lost, t);
      continue;
    }
    fresh.push(t);
  }

  // Already here from a statement or typed in by hand: the same row gets the
  // bank's id, so it is never counted twice.
  const byHand = input.txns.filter((t) => !t.deleted && t.source !== "plaid" && t.source !== "split" && !settled.has(t.txnId));
  const newRows: { t: FeedTxn; acct: HomeAccount }[] = [];
  for (const acct of new Set(fresh.map((t) => home.get(t.accountId)!))) {
    const mine = fresh.filter((t) => home.get(t.accountId) === acct);
    const hit = matchBooked(
      mine.map((t) => ({ date: t.date, description: `${t.merchant} ${t.name}`.trim(), amountCents: t.amountCents })),
      byHand
        .filter((h) => h.accountId === acct.accountId)
        .map((h) => ({ txnId: h.txnId, date: h.date, amountCents: h.amountCents, text: h.text })),
    );
    mine.forEach((t, i) => {
      const row = hit[i] ? byHand.find((h) => h.txnId === hit[i]) : undefined;
      if (row) settle(row, t);
      else newRows.push({ t, acct });
    });
  }

  // The bank took a pending purchase back: it was asked about that day, the
  // account answered, and the purchase is neither there nor final.
  const answered = new Set([...home.values()].map((a) => a.accountId));
  for (const x of input.txns) {
    if (
      x.pending &&
      !x.deleted &&
      x.source === "plaid" &&
      !settled.has(x.txnId) &&
      !feedIds.has(x.ref) &&
      answered.has(x.accountId) &&
      x.date >= input.from
    )
      plan.gone.push(x.txnId);
  }

  const transferCat =
    cats.find((c) => c.type === "transfer" && /transfer/i.test(c.name)) ?? cats.find((c) => c.type === "transfer") ?? null;
  const cardCat = cats.find((c) => c.type === "transfer" && /card/i.test(c.name)) ?? transferCat;
  const byName = new Map(cats.map((c) => [c.name.toLowerCase(), c]));

  // Filed as cash: neither one side of a transfer nor a question.
  const cashRows = new Set<string>();
  for (const { t, acct } of newRows) {
    const shop = t.merchant || t.name;
    const row: NewTxn = {
      txnId: `pl_${t.id}`,
      ref: t.id,
      accountId: acct.accountId,
      accountName: acct.name,
      date: t.date,
      merchant: shop,
      bankText: t.name,
      amountCents: t.amountCents,
      pending: t.pending,
      category: null,
      source: "none",
      pairId: "",
      excluded: true,
      review: "uncategorized",
    };
    const learned = learnedFor(shop, input.learned);
    const mixed = learned ? learned.category.toUpperCase().startsWith(MIXED) : MIXED_SHOPS.test(norm(shop));
    const usual = learned && !mixed ? (byName.get(learned.category.toLowerCase()) ?? null) : null;
    // Once there is a Cash account, a machine fills it, whatever was learned before.
    const intoCash = acct.toCash === true && cashOut(t);
    const guess = intoCash ? bankGuess(t, cats, true) : (usual ?? bankGuess(t, cats));
    if (guess) {
      row.category = guess;
      row.source = usual && !intoCash ? "learned" : "bank";
      row.excluded = guess.excluded || guess.type === "transfer";
      row.review = mixed ? "split_candidate" : "";
    }
    if (guess && cashOut(t)) cashRows.add(row.txnId);
    plan.add.push(row);
  }

  // Two sides of one move between own accounts.
  const looks = new Map(newRows.map(({ t }) => [`pl_${t.id}`, transferText(t)]));
  const open = [
    ...plan.add
      .filter((r) => !cashRows.has(r.txnId))
      .map((r) => ({
        txnId: r.txnId,
        accountId: r.accountId,
        date: r.date,
        cents: r.amountCents,
        like: looks.get(r.txnId)!,
        row: r as NewTxn | null,
      })),
    ...input.txns
      .filter((x) => !x.deleted && !x.paired && !x.split && !settled.has(x.txnId) && x.transferLike)
      .map((x) => ({ txnId: x.txnId, accountId: x.accountId, date: x.date, cents: x.amountCents, like: true, row: null })),
  ];
  const used = new Set<string>();
  for (const a of open) {
    if (!a.row || used.has(a.txnId)) continue;
    const other = open
      .filter(
        (b) =>
          b.txnId !== a.txnId &&
          !used.has(b.txnId) &&
          b.accountId !== a.accountId &&
          b.cents === -a.cents &&
          (a.like || b.like) &&
          days(a.date, b.date) <= 5,
      )
      .sort((x, y) => days(a.date, x.date) - days(a.date, y.date))[0];
    if (!other) continue;
    used.add(a.txnId);
    used.add(other.txnId);
    const card = [a, other].some((x) => {
      const h = byId.get(x.accountId);
      return h ? isCard(h) : false;
    });
    const category = card ? cardCat : transferCat;
    const pairId = `TP_${[a.txnId, other.txnId].sort()[0]}`;
    for (const side of [a, other]) {
      if (side.row) Object.assign(side.row, { pairId, category, source: "transfer_pair", excluded: true, review: "" });
      else plan.pair.push({ txnId: side.txnId, pairId, category });
    }
  }
  // One side only: moves inside an investment account are normal; anywhere else
  // it is a question. A shop we know is never a transfer.
  for (const r of plan.add) {
    if (
      r.pairId ||
      cashRows.has(r.txnId) ||
      r.source === "learned" ||
      !newRows.some(({ t }) => `pl_${t.id}` === r.txnId && t.primary.startsWith("TRANSFER"))
    )
      continue;
    r.category = transferCat;
    r.source = "bank";
    r.excluded = true;
    r.review = isInvestment(byId.get(r.accountId)!) ? "" : "unpaired_transfer";
  }
  return plan;
}
