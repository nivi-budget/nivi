// What a person left the app at: the page, the look, hidden amounts, folded
// groups, chosen views. Muse runs the app in a frame that forgets the browser's
// own storage every time it opens, so these live in the app's database, one set
// for each person (`saveView`), and come back with the bootstrap. The browser's
// storage is still used where it works.

const PREFIX = "budget-";
/** Never sent: the copy of all data for a failed load, and what is asked before
 *  there is a budget. */
const HERE_ONLY = ["budget-last-data-v1", "budget-country-choice", "budget-demo"];

const kept = new Map<string, string>();
let waiting: Record<string, string> = {};
let timer: ReturnType<typeof setTimeout> | undefined;
let send: ((view: Record<string, string>) => Promise<unknown>) | null = null;

export function keepGet(key: string): string | null {
  const v = kept.get(key);
  if (v !== undefined) return v === "" ? null : v;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function keepSet(key: string, value: string): void {
  if (keepGet(key) === value) return;
  kept.set(key, value);
  try {
    localStorage.setItem(key, value);
  } catch {
    // Kept for this visit, and in the app's database below.
  }
  if (!send || !key.startsWith(PREFIX) || HERE_ONLY.some((k) => key.startsWith(k)) || value.length > 2000) return;
  waiting[key] = value;
  clearTimeout(timer);
  timer = setTimeout(() => {
    const view = waiting;
    waiting = {};
    // Not worth a word to the person when it fails: the next choice sends again.
    void send?.(view).catch(() => undefined);
  }, 300);
}

export const keepDrop = (key: string): void => keepSet(key, "");

/** Once, when the app opens, before any page is drawn. */
export function keepStart(view: Record<string, string>, sender: (view: Record<string, string>) => Promise<unknown>): void {
  if (send) return;
  for (const [k, v] of Object.entries(view)) kept.set(k, v);
  send = sender;
}

/** For tests. */
export function keepReset(): void {
  kept.clear();
  clearTimeout(timer);
  waiting = {};
  send = null;
}
