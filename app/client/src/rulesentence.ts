// A rule from a sentence, typed or spoken into the text box: "Put Uber and
// Lyft over $20 on weekends in Rides, and label it trip". Plain matching, no AI
// and nothing sent anywhere. It fills in the same form a person fills in by
// hand, and names the words it could not use, so nothing is guessed in silence.

import type { AppData } from "./adapter";
import { MONTH_SHORT, normText, type RuleAction, type RuleCondition } from "./rules";

export interface SentenceRule {
  conditions: RuleCondition[];
  actions: RuleAction[];
  /** Words that found no place in the rule. */
  unused: string[];
}

const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const NUM = String.raw`(?:rs\.?\s*|inr\s*|usd\s*|[$₹€£]\s?)?(\d[\d,]*(?:\.\d{1,2})?)\s*(k|thousand|lakhs?)?(?:\s*(?:dollars?|rupees?|euros?|pounds?|bucks))?(?![\w%])`;
/** Words that carry the sentence but say nothing about the rule. */
const FILLER = new Set(
  "hey hi can you want would like just also move moves then paid buys spends a all always amount an and any anything are as at be buy by charge charges cost costs count counts do each every everything file filed for from go goes i if in into is it its made make mark money move my of on or pay payment payments please purchase purchases put rule set shop shops should shopping something spend spending spent store stores than that the them then these they this those to transaction transactions under use when whenever which will with".split(
    " ",
  ),
);
const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const toCents = (n: string, unit?: string): number => {
  const times = /^k|^thousand/i.test(unit ?? "") ? 1_000 : /^lakh/i.test(unit ?? "") ? 100_000 : 1;
  return Math.round(Number(n.replace(/,/g, "")) * times * 100);
};
/** A name as people write it: "&" or "and", and any spacing. */
const namePattern = (name: string): string =>
  esc(name.trim())
    .replace(/\s*(?:&|\band\b)\s*/gi, String.raw`\s*(?:&|and)\s*`)
    .replace(/\s+/g, String.raw`\s+`);

export function ruleFromSentence(
  sentence: string,
  data: Pick<AppData, "categories" | "accounts" | "tags" | "transactions" | "goals">,
): SentenceRule {
  // A mark stands where words were taken out, so a shop never runs across it.
  const GAP = " ; ";
  let text = ` ${sentence.replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/\s+/g, " ").trim()} `;
  const conditions: RuleCondition[] = [];
  const actions: RuleAction[] = [];
  const take = (re: RegExp): RegExpExecArray | null => {
    const m = re.exec(text);
    if (m) text = text.slice(0, m.index) + GAP + text.slice(m.index + m[0].length);
    return m;
  };

  // What the bank wrote, in the person's own words or in quotes.
  const bank = take(
    /\b(?:the )?(?:bank text|bank line|statement|description) (?:says|has|contains|includes|is|with)\s+(?:"([^"]+)"|(\S+))/i,
  );
  if (bank) conditions.push({ kind: "statement", op: "contains", values: [(bank[1] ?? bank[2])!] });

  // "Rename AMZN Mktp to Amazon" names the shop and its new name at once.
  const both = take(
    /\b(?:rename|call)\s+(?:"([^"]+)"|((?!(?:it|them|to|as)\b)[^";,.]+?))\s+(?:to|as)\s+(?:"([^"]+)"|([^";,.]+?))(?=\s*(?:[,.;]|$|\sand\b))/i,
  );
  if (both) {
    conditions.push({ kind: "merchant", op: "contains", values: [(both[1] ?? both[2])!.trim()] });
    actions.push({ kind: "rename", newName: (both[3] ?? both[4])!.trim() });
  }

  // Amounts, before "under" is read as "file under".
  const between = take(new RegExp(String.raw`\bbetween\s+${NUM}\s+(?:and|to)\s+${NUM}`, "i"));
  if (between)
    conditions.push({
      kind: "amount",
      op: "between",
      cents: toCents(between[1]!, between[2]),
      cents2: toCents(between[3]!, between[4]),
      pct: 0,
    });
  const over = take(
    new RegExp(String.raw`\b(?:that (?:is|are) |costs? )?(?:over|above|more than|bigger than|larger than|greater than)\s+${NUM}`, "i"),
  );
  if (over) conditions.push({ kind: "amount", op: "gt", cents: toCents(over[1]!, over[2]), cents2: 0, pct: 0 });
  const under = take(
    new RegExp(String.raw`\b(?:that (?:is|are) |costs? )?(?:under|below|less than|smaller than|cheaper than)\s+${NUM}`, "i"),
  );
  if (under) conditions.push({ kind: "amount", op: "lt", cents: toCents(under[1]!, under[2]), cents2: 0, pct: 0 });
  const exact = take(new RegExp(String.raw`\b(?:exactly|of exactly|for exactly)\s+${NUM}`, "i"));
  if (exact) conditions.push({ kind: "amount", op: "eq", cents: toCents(exact[1]!, exact[2]), cents2: 0, pct: 0 });

  // When.
  if (take(/\b(?:on |at |during )?(?:the )?weekends?\b/i)) conditions.push({ kind: "weekday", days: [0, 6] });
  else if (take(/\b(?:on |during )?(?:the )?weekdays?\b/i)) conditions.push({ kind: "weekday", days: [1, 2, 3, 4, 5] });
  else {
    const days: number[] = [];
    for (let m = take(new RegExp(String.raw`\b(?:on |and |or |every )?(${DAYS.join("|")})s?\b`, "i")); m; )
      m =
        (days.push(DAYS.indexOf(m[1]!.toLowerCase())),
        take(new RegExp(String.raw`\b(?:on |and |or |every )?(${DAYS.join("|")})s?\b`, "i")));
    if (days.length > 0) conditions.push({ kind: "weekday", days: [...new Set(days)].sort() });
  }
  const span = take(
    /\b(?:between |from |on )?(?:the |days? )?(\d{1,2})(?:st|nd|rd|th)?\s+(?:to|and|through)\s+(?:the )?(\d{1,2})(?:st|nd|rd|th)(?: of (?:the|each|every) month)?\b/i,
  );
  const day = span ? null : take(/\bon the (\d{1,2})(?:st|nd|rd|th)(?: of (?:the|each|every) month)?\b/i);
  const [from, to] = span ? [Number(span[1]), Number(span[2])] : day ? [Number(day[1]), Number(day[1])] : [0, 0];
  if (from >= 1 && from <= 31 && to >= 1 && to <= 31) conditions.push({ kind: "day_of_month", fromDay: from, toDay: to });
  const month = take(
    new RegExp(String.raw`\b(?:in|during|every)\s+(${[...MONTHS, ...MONTH_SHORT.map((m) => m.toLowerCase())].join("|")})\b(?! \d)`, "i"),
  );
  if (month)
    conditions.push({ kind: "months", months: [MONTH_SHORT.findIndex((m) => month[1]!.toLowerCase().startsWith(m.toLowerCase())) + 1] });

  // What to do, apart from the category.
  const quoted = String.raw`(?:"([^"]+)"|([\p{L}\p{N}'-]+(?: [\p{L}\p{N}'-]+){0,2}?))(?=\s*(?:[,.;]|$|\band\b|\bif\b|\bwhen\b))`;
  const label = take(new RegExp(String.raw`\b(?:and )?(?:label|tag)(?: (?:it|them))?(?: as| with)?\s+${quoted}`, "iu"));
  if (label) {
    const said = (label[1] ?? label[2])!.trim();
    actions.push({ kind: "labels", labels: [data.tags.find((t) => normText(t.name) === normText(said))?.name ?? said] });
  }
  const rename = take(new RegExp(String.raw`\b(?:and )?(?:rename|call)(?: (?:it|them))?(?: to| as)?\s+${quoted}`, "iu"));
  if (rename) actions.push({ kind: "rename", newName: (rename[1] ?? rename[2])!.trim() });
  if (
    take(
      /\b(?:and )?(?:don't|do not|never) count(?: (?:it|them|this))?(?: (?:in|toward) (?:the|my) budget)?\b|\bleave (?:it |them )?out(?: of (?:the|my) budget)?\b|\b(?:and )?(?:exclude|ignore)(?: (?:it|them|this))?\b/i,
    )
  )
    actions.push({ kind: "exclude" });
  if (take(/\b(?:is|are|as|it's|to) (?:a )?transfers?\b/i)) actions.push({ kind: "transfer" });
  if (take(/\b(?:and )?(?:always )?ask (?:me|us)(?: (?:first|about it|every time))?\b/i)) actions.push({ kind: "ask" });
  if (take(/\b(?:and )?mark (?:it |them )?(?:as )?(?:reviewed|checked)\b/i)) actions.push({ kind: "reviewed" });

  // The category: a name of this household, longest first, after a word that
  // leads to it. "Under", "in", "to" and "as" also lead to other things, so the
  // name decides.
  const cats = data.categories.filter((c) => c.active && c.name.trim() !== "").sort((a, b) => b.name.length - a.name.length);
  for (const c of cats) {
    const hit = take(
      new RegExp(
        String.raw`\b(?:goes? (?:to|under|in|into)|(?:files?|filed|put|set|count(?:s|ed)?)(?: (?:it|them))?(?: (?:to|under|in|into|as))?|(?:to|under|into|in|as|is|are|be|then|=))\s+(?:the |my )?${namePattern(c.name)}(?: category)?(?![\p{L}\p{N}])`,
        "iu",
      ),
    );
    if (hit) {
      actions.unshift({ kind: "category", categoryId: c.categoryId });
      break;
    }
  }

  // "Whole Foods groceries": a category's name at the very end, after a shop.
  if (actions.length === 0)
    for (const c of cats) {
      const hit = take(new RegExp(String.raw`(?<=[\p{L}\p{N}]\s)${namePattern(c.name)}(?=\s*[.!]?\s*$)`, "iu"));
      if (hit) {
        actions.unshift({ kind: "category", categoryId: c.categoryId });
        break;
      }
    }

  // Which account.
  const accounts = data.accounts.filter((a) => a.active && a.name.trim() !== "").sort((a, b) => b.name.length - a.name.length);
  for (const a of accounts) {
    const hit = take(
      new RegExp(
        String.raw`\b(?:paid )?(?:on|with|using|from|through)\s+(?:my |the |our )?${namePattern(a.name)}(?: (?:account|card))?(?![\p{L}\p{N}])`,
        "iu",
      ),
    );
    if (hit) {
      conditions.push({ kind: "account", op: "one_of", accountIds: [a.accountId], accountNames: [] });
      break;
    }
  }
  const owners = [...new Set(data.accounts.map((a) => a.owner.trim()).filter((o) => o.length > 1))];
  for (const o of owners) {
    if (
      take(
        new RegExp(
          String.raw`\b(?:(?:made |paid |bought )?by|when)\s+${namePattern(o)}(?: (?:pays?|buys?|spends?|shops?))?(?![\p{L}\p{N}])`,
          "iu",
        ),
      )
    ) {
      conditions.push({ kind: "owner", owners: [o] });
      break;
    }
  }
  if (take(/\b(?:money (?:that )?(?:comes|coming) in|refunds?|deposits?|money (?:i|we) (?:get|receive))\b/i))
    conditions.push({ kind: "direction", dir: "in" });

  // What is left is mostly the shop: a run of words that starts after "from"
  // or "at", or simply the subject ("Netflix is Subscriptions").
  const known = new Map<string, string>();
  for (const t of data.transactions) if (t.merchant && !known.has(normText(t.merchant))) known.set(normText(t.merchant), t.merchant);
  const words = (s: string): string[] => s.match(/[\p{L}\p{N}][\p{L}\p{N}'’&.*-]*/gu) ?? [];
  const shops: string[] = [];
  const unused: string[] = [];
  for (const m of text.matchAll(/"([^"]+)"/g)) shops.push(m[1]!.trim());
  const pieces = text
    .replace(/"[^"]+"/g, GAP)
    .split(/[;,]|\.(?=\s|$)|\s(?:and|or)\s/i)
    .map((p) => p.trim())
    .filter(Boolean);
  const LEAD = /^(?:.*\b(?:from|at|shop (?:is|contains|name is)|store is|contains|called)\s+)/i;
  for (const p of pieces) {
    const after = p.replace(LEAD, "");
    const run = words(after);
    while (run.length > 0 && FILLER.has(run[0]!.toLowerCase())) run.shift();
    // "Best Buy" keeps its last word; "Target purchases" doesn't.
    const partOfName = (): boolean =>
      run.length > 1 && (/^buy$/i.test(run.at(-1)!) || (/^\p{Lu}/u.test(run.at(-1)!) && /^\p{Lu}/u.test(run.at(-2)!)));
    while (run.length > 0 && FILLER.has(run.at(-1)!.toLowerCase()) && !partOfName()) run.pop();
    if (run.length === 0) continue;
    const name = run.join(" ");
    const isKnown = [...known.keys()].some((k) => k.includes(normText(name)));
    if (isKnown || LEAD.test(p) || (run.length <= 4 && !run.some((w) => FILLER.has(w.toLowerCase())))) shops.push(name);
    else unused.push(...run.filter((w) => !FILLER.has(w.toLowerCase())));
  }
  if (shops.length > 0 && !both) conditions.unshift({ kind: "merchant", op: "contains", values: [...new Set(shops)] });
  return { conditions, actions, unused };
}
