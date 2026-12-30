// What Muse may see and suggest when it helps to file purchases (SPEC M8 to
// M11). Pure, so the rules can be tested without a database. Muse only
// suggests: nothing here files a purchase.

export interface Idea {
  id: string;
  title: string;
  reason: string;
  categoryId: string;
  txnIds: string[];
  at: string;
}
/** What people answered before, so Muse learns and a "no" stays a no. */
export interface IdeaAnswer {
  title: string;
  categoryId: string;
  shops: string[];
  txnIds: string[];
  yes: boolean;
  at: string;
}
export interface IdeaStore {
  open: Idea[];
  answers: IdeaAnswer[];
}
export interface IdeaPurchase {
  txnId: string;
  date: string;
  merchant: string;
  amount: number;
  categoryId: string;
  categorySource: string;
  confirmedBy: string;
  isTransfer: number;
  isSplitChild: number;
  splitParentId: string;
  paidFromGoalId: string;
  pending: number;
  deletedAt: string;
}

/** Put behind the name of whoever said yes. A meal on a trip says nothing about
 *  that restaurant in general, so the app never learns from these. */
export const BY_MUSE = ", suggested by Muse";
export const teaches = (confirmedBy: string): boolean => !confirmedBy.endsWith(BY_MUSE);

const MAX_OPEN = 20;
const MAX_ANSWERS = 100;
const same = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

export function readIdeas(text: string): IdeaStore {
  try {
    const x = JSON.parse(text || "{}") as Partial<IdeaStore>;
    return { open: Array.isArray(x.open) ? x.open : [], answers: Array.isArray(x.answers) ? x.answers : [] };
  } catch {
    return { open: [], answers: [] };
  }
}

/** Why Muse must leave a purchase alone, or "" when it may suggest. */
export function leaveAlone(t: IdeaPurchase, parents: ReadonlySet<string>, recurring: readonly string[]): string {
  if (t.deletedAt) return "it is gone";
  if (t.pending === 1) return "it is still pending";
  if (t.isTransfer === 1) return "it is a transfer";
  if (t.isSplitChild === 1 || t.splitParentId || parents.has(t.txnId)) return "it is split";
  if (t.paidFromGoalId) return "a goal paid for it";
  if (t.amount <= 0) return "it is money coming in";
  if (t.categorySource === "manual" || t.confirmedBy) return "a person filed it";
  // A trip never explains the rent or a subscription.
  if (recurring.some((m) => m !== "" && same(m, t.merchant))) return "it is a recurring charge";
  return "";
}

/** Reasons are read by the whole household and kept: no numbers that could be
 *  a booking or an account, and no addresses. */
export function wordingProblem(text: string): string {
  if (/\d{5,}/.test(text.replace(/[\s-]/g, ""))) return "Leave out long numbers, such as a booking or an account number.";
  if (/\S@\S|https?:|www\./i.test(text)) return "Leave out e-mail and web addresses.";
  return "";
}

export interface NewIdea {
  title: string;
  reason: string;
  categoryId: string;
  purchaseIds: string[];
}

/** Takes in what Muse suggests. What can't be suggested is named with its
 *  reason and left out; the rest is kept. */
export function addIdeas(
  store: IdeaStore,
  ideas: NewIdea[],
  purchases: ReadonlyMap<string, IdeaPurchase>,
  parents: ReadonlySet<string>,
  recurring: readonly string[],
  categoryIds: ReadonlySet<string>,
  at: string,
  newId: () => string,
): { store: IdeaStore; added: number; left: { id: string; why: string }[] } {
  const left: { id: string; why: string }[] = [];
  const open = [...store.open];
  const waiting = new Set(open.flatMap((i) => i.txnIds));
  let added = 0;
  for (const idea of ideas) {
    const wrong = wordingProblem(`${idea.title} | ${idea.reason}`) || (categoryIds.has(idea.categoryId) ? "" : "That category isn't here.");
    const txnIds: string[] = [];
    for (const id of new Set(idea.purchaseIds)) {
      const t = purchases.get(id);
      const why =
        wrong ||
        (!t
          ? "it isn't here"
          : leaveAlone(t, parents, recurring) ||
            (t.categoryId === idea.categoryId
              ? "it is there already"
              : waiting.has(id)
                ? "a suggestion for it is waiting"
                : store.answers.some((a) => !a.yes && a.categoryId === idea.categoryId && a.txnIds.includes(id))
                  ? "the answer was no"
                  : ""));
      if (why) left.push({ id, why });
      else {
        txnIds.push(id);
        waiting.add(id);
      }
    }
    if (txnIds.length === 0) continue;
    if (open.length >= MAX_OPEN) {
      for (const id of txnIds) left.push({ id, why: `${MAX_OPEN} suggestions are waiting already` });
      continue;
    }
    // More of the same trip joins the suggestion that is there.
    const joins = open.findIndex((i) => same(i.title, idea.title) && i.categoryId === idea.categoryId);
    if (joins >= 0) open[joins] = { ...open[joins]!, reason: idea.reason, txnIds: [...open[joins]!.txnIds, ...txnIds] };
    else open.push({ id: newId(), title: idea.title, reason: idea.reason, categoryId: idea.categoryId, txnIds, at });
    added += txnIds.length;
  }
  return { store: { ...store, open }, added, left };
}

/** Takes an answered suggestion off the list and remembers the answer. The
 *  purchases a person took out of it count as a no. */
export function answerIdeas(store: IdeaStore, id: string, yesIds: string[], shopOf: (txnId: string) => string, at: string): IdeaStore {
  const idea = store.open.find((i) => i.id === id);
  if (!idea) return store;
  const yes = idea.txnIds.filter((t) => yesIds.includes(t));
  const no = idea.txnIds.filter((t) => !yesIds.includes(t));
  const answer = (txnIds: string[], says: boolean): IdeaAnswer[] =>
    txnIds.length === 0
      ? []
      : [
          {
            title: idea.title,
            categoryId: idea.categoryId,
            shops: [...new Set(txnIds.map(shopOf).filter(Boolean))],
            txnIds,
            yes: says,
            at,
          },
        ];
  return {
    open: store.open.filter((i) => i.id !== id),
    answers: [...answer(yes, true), ...answer(no, false), ...store.answers].slice(0, MAX_ANSWERS),
  };
}

/** The suggestions that still make sense: a purchase that was filed by hand,
 *  split or taken out in the meantime drops off. */
export function stillOpen(
  open: Idea[],
  purchases: ReadonlyMap<string, IdeaPurchase>,
  parents: ReadonlySet<string>,
  categoryIds: ReadonlySet<string>,
): Idea[] {
  return open
    .filter((i) => categoryIds.has(i.categoryId))
    .map((i) => ({
      ...i,
      txnIds: i.txnIds.filter((id) => {
        const t = purchases.get(id);
        return t !== undefined && t.categoryId !== i.categoryId && leaveAlone(t, parents, []) === "";
      }),
    }))
    .filter((i) => i.txnIds.length > 0);
}
