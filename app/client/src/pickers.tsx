import { useMemo, useState } from "react";
import { kindOf, type ServerAccount, type ServerCategory } from "./adapter";
import { isCash } from "./cash";
import type { Choice } from "./choices";
import { useData } from "./data";
import { GroupTile, ViewBySwitch } from "./design";
import { groupIdOf, groupsOf } from "./groups";
import { SearchList } from "./searchlist";
import { useViewBy } from "./viewby";

const KIND_LABEL: Record<string, string> = {
  bill: "Monthly bills",
  everyday: "Everyday spending",
  irregular: "Non-Monthly/Annual",
  annual: "Non-Monthly/Annual",
  saving: "Saving",
  income: "Income",
  transfer: "Transfers",
};
export const KIND_ORDER = ["bill", "everyday", "irregular", "saving", "income", "transfer"] as const;

/** Sort position for a display kind (Annual sits between Bills and
 *  Non-monthly). KIND_ORDER stays the stored-kind list — Annual is an
 *  attribute, never a stored kind. */
const KIND_SORT: string[] = ["bill", "everyday", "annual", "irregular", "saving", "income", "transfer"];
export const kindSortIndex = (kind: string): number => {
  const i = KIND_SORT.indexOf(kind);
  return i === -1 ? 99 : i;
};

export function CategoryPicker({
  value,
  onPick,
  autoFocus = true,
}: {
  value: string | null;
  onPick: (c: ServerCategory) => void;
  autoFocus?: boolean;
}) {
  const data = useData();
  const [q, setQ] = useState("");
  // C141: the picker starts on Group (what a category is about); the
  // switch is remembered like every other surface's.
  const [viewBy, setViewBy] = useViewBy("picker");
  const searching = q.trim() !== "";
  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    // C141 point 6: a category switched off is hidden — until it is
    // typed for, when it is found and marked Off (picking it files
    // the purchase; the category itself stays off).
    const pool = data.categories.filter((c) => c.categoryId && (c.active || needle !== ""));
    const hits = pool.filter((c) => !needle || c.name.toLowerCase().includes(needle));
    if (viewBy === "group") {
      // Money in last: nearly everything that is filed is a purchase.
      const order = new Map(groupsOf(data).map((g, i) => [g.id, g.id === "income" ? 98 : i]));
      return hits.sort(
        (a, b) => (order.get(groupIdOf(data, a)) ?? 99) - (order.get(groupIdOf(data, b)) ?? 99) || a.name.localeCompare(b.name),
      );
    }
    return hits.sort((a, b) => kindSortIndex(kindOf(a)) - kindSortIndex(kindOf(b)) || a.name.localeCompare(b.name));
  }, [data, q, viewBy]);
  const groups = useMemo(() => groupsOf(data), [data]);
  const headingOf = (c: ServerCategory): string =>
    viewBy === "group" ? (groups.find((g) => g.id === groupIdOf(data, c))?.name ?? "Other") : (KIND_LABEL[kindOf(c)] ?? "");
  return (
    // C124: the picker holds its height while typing — the sheet used
    // to shrink to whatever the filtered list left, dropping the box
    // and its results to the bottom edge of the screen, out of sight.
    // The results sit directly under the box, and Enter takes the
    // first one.
    <div className="flex min-h-[50dvh] flex-col">
      <label className="block">
        <span className="sr-only">Find a category</span>
        <input
          autoFocus={autoFocus}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              const first = shown[0];
              if (first) onPick(first);
            }
          }}
          placeholder="Type to find one…"
          className="min-h-12 w-full border-b border-[var(--rule)] bg-transparent outline-none placeholder:text-[var(--ink-2)]"
        />
      </label>
      <div className="mt-2 flex justify-end">
        <ViewBySwitch value={viewBy} onChange={setViewBy} />
      </div>
      <ul className="flex-1">
        {shown.map((c, i) => {
          const kind = kindOf(c);
          // Annual and Non-monthly are one group now (C78) — one heading
          // covers both, so the heading turns on the LABEL changing.
          const header = i === 0 || headingOf(shown[i - 1]!) !== headingOf(c);
          const group = groups.find((g) => g.id === groupIdOf(data, c));
          const shade = group
            ? data.categories.filter((x) => x.active && groupIdOf(data, x) === group.id).findIndex((x) => x.categoryId === c.categoryId)
            : 0;
          return (
            <li key={c.categoryId}>
              {header && <p className="mt-3 text-sm font-semibold text-[var(--ink-2)]">{headingOf(c)}</p>}
              <button
                type="button"
                aria-pressed={value === c.categoryId}
                onClick={() => onPick(c)}
                className="flex min-h-12 w-full items-center gap-2 text-left"
              >
                {viewBy === "group" && group ? (
                  <GroupTile name={c.name} kind={kind} color={group.color} shadeIndex={Math.max(0, shade)} />
                ) : null}
                <span className={`flex-1 ${value === c.categoryId ? "font-bold" : ""} ${!c.active ? "text-[var(--ink-2)]" : ""}`}>
                  {c.name}
                </span>
                {!c.active && <span className="text-xs font-semibold text-[var(--ink-2)]">Off</span>}
                {value === c.categoryId && <span aria-hidden>✓</span>}
              </button>
            </li>
          );
        })}
      </ul>
      {shown.length === 0 && <p className="mt-3 text-[var(--ink-2)]">No category matches that.</p>}
      {searching && shown.some((c) => !c.active) && (
        <p className="mt-2 text-sm text-[var(--ink-2)]">
          Categories marked Off are switched off in Settings — picking one still files the purchase under it.
        </p>
      )}
    </div>
  );
}

/** The category as a field of a form: closed, it shows the choice; open, a list
 *  that typing narrows. Taking one closes it (F1). `CategoryPicker` is for a
 *  dialog that asks nothing else. */
export function CategorySelect({
  value,
  onPick,
  label = "Category",
  placeholder = "Choose a category",
}: {
  value: string | null;
  onPick: (c: ServerCategory) => void;
  label?: string;
  placeholder?: string;
}) {
  const data = useData();
  const { groups, off } = useMemo(() => {
    const choice = (c: ServerCategory): Choice => {
      const g = groupsOf(data).find((x) => x.id === groupIdOf(data, c));
      const shade = data.categories.filter((x) => x.active && groupIdOf(data, x) === g?.id).findIndex((x) => x.categoryId === c.categoryId);
      return {
        value: c.categoryId,
        name: c.name,
        also: g ? [g.name] : [],
        icon: g ? <GroupTile name={c.name} kind={kindOf(c)} color={g.color} shadeIndex={Math.max(0, shade)} /> : undefined,
        note: c.active ? undefined : "Off",
      };
    };
    const byName = (a: ServerCategory, b: ServerCategory) => a.name.localeCompare(b.name);
    const real = data.categories.filter((c) => c.categoryId).sort(byName);
    // Money in last: nearly everything that is filed is a purchase.
    const order = [...groupsOf(data)].sort((a, b) => Number(a.id === "income") - Number(b.id === "income"));
    const known = new Set(order.map((g) => g.id));
    return {
      groups: [
        ...order.map((g) => ({ title: g.name, choices: real.filter((c) => c.active && groupIdOf(data, c) === g.id).map(choice) })),
        { title: "Other", choices: real.filter((c) => c.active && !known.has(groupIdOf(data, c))).map(choice) },
      ].filter((g) => g.choices.length > 0),
      off: real.filter((c) => !c.active).map(choice),
    };
  }, [data]);
  return (
    <div>
      <span className="t-label text-on-surface">{label}</span>
      <div className="mt-1">
        <SearchList
          label={label}
          value={value ?? ""}
          groups={groups}
          found={off}
          onPick={(id) => {
            const c = data.categories.find((x) => x.categoryId === id);
            if (c) onPick(c);
          }}
          search="Search categories"
          placeholder={placeholder}
        />
      </div>
    </div>
  );
}

/** Stands for a Cash account that is made when the purchase is saved. */
export const NEW_CASH = "new-cash";

export function AccountPicker({
  value,
  onPick,
  label = "Account",
  offerCash = false,
  only,
}: {
  value: string;
  onPick: (accountId: string) => void;
  label?: string;
  /** Offer Cash even when there is no Cash account yet. */
  offerCash?: boolean;
  only?: (a: ServerAccount) => boolean;
}) {
  const data = useData();
  const accounts = data.accounts.filter((a) => a.active && (!only || only(a)));
  return (
    <div>
      <label className="t-label block text-on-surface" htmlFor="account-picker">
        {label}
      </label>
      <select
        id="account-picker"
        value={value}
        onChange={(e) => onPick(e.target.value)}
        className="mt-1 min-h-11 w-full rounded-control border border-outline-variant bg-surface px-3 text-on-surface outline-none focus:border-primary"
      >
        {accounts.map((a) => (
          <option key={a.accountId} value={a.accountId}>
            {a.name}
            {a.last4 ? ` ····${a.last4}` : ""}
          </option>
        ))}
        {offerCash && !accounts.some(isCash) && <option value={NEW_CASH}>Cash</option>}
      </select>
    </div>
  );
}
