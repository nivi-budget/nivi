import { Check, ChevronDown, Search } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { type Choice, COUNTRY_CHOICES, currencyChoice, currencyChoices, findChoices } from "./choices";
import { getMainCurrency } from "./money";

// One list to choose from, with a box that narrows it while typing (U31). It
// opens over the page in the browser's top layer, so a dialog never cuts it off.
// Keys: letters narrow, arrows move, Enter takes, Escape closes only the list.

export interface ChoiceGroup {
  title?: string;
  choices: Choice[];
}

const NONE: Choice[] = [];
const PANEL = 300;
const HEIGHT = 380;

export function SearchList({
  label,
  value,
  current,
  groups,
  onPick,
  search,
  look = "field",
  placeholder = "Choose one",
  found = NONE,
}: {
  /** What is being chosen; also the name of the field for a screen reader. */
  label: string;
  value: string;
  /** The chosen one, when it may be missing from the groups. */
  current?: Choice;
  groups: ChoiceGroup[];
  onPick: (value: string) => void;
  search: string;
  /** "field": a full form field. "change": the word Change, beside a value that is shown already. */
  look?: "field" | "change";
  placeholder?: string;
  /** Not in the list, but typing finds them. */
  found?: Choice[];
}) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [at, setAt] = useState(0);
  const [place, setPlace] = useState<React.CSSProperties>({ left: 0, top: 0, width: PANEL, maxHeight: HEIGHT });

  const all = useMemo(() => groups.flatMap((g) => g.choices), [groups]);
  // While typing there is one list, best fit first.
  const shown: ChoiceGroup[] = q.trim() ? [{ choices: findChoices([...all, ...found], q) }] : groups;
  const flat = shown.flatMap((g) => g.choices);
  const picked = current ?? [...all, ...found].find((c) => c.value === value);

  useLayoutEffect(() => {
    if (!open) return;
    const el = panel.current;
    el?.showPopover?.();
    const put = () => {
      const b = button.current?.getBoundingClientRect();
      if (!b) return;
      const screen = window.visualViewport;
      const w = screen?.width ?? window.innerWidth;
      const h = screen?.height ?? window.innerHeight;
      const width = Math.min(Math.max(b.width, PANEL), w - 24);
      const below = h - b.bottom - 16;
      const above = b.top - 16;
      const up = below < 240 && above > below;
      const height = Math.min(HEIGHT, Math.max(180, up ? above : below));
      const left = Math.min(Math.max(12, look === "change" ? b.right - width : b.left), w - width - 12);
      // As tall as what fits the letters, and always beside its field.
      setPlace(
        up
          ? { left, top: "auto", bottom: window.innerHeight - b.top + 6, width, maxHeight: Math.min(height, b.top - 14) }
          : { left, top: b.bottom + 6, bottom: "auto", width, maxHeight: Math.min(height, h - b.bottom - 14) },
      );
    };
    put();
    window.addEventListener("resize", put);
    window.visualViewport?.addEventListener("resize", put);
    // The page moves under the list: the list moves along. Its own scrolling doesn't count.
    const moved = (e: Event) => {
      if (!el?.contains(e.target as Node)) put();
    };
    window.addEventListener("scroll", moved, true);
    const gone = (e: Event) => {
      if ((e as ToggleEvent).newState === "closed") setOpen(false);
    };
    el?.addEventListener("toggle", gone);
    return () => {
      window.removeEventListener("resize", put);
      window.visualViewport?.removeEventListener("resize", put);
      window.removeEventListener("scroll", moved, true);
      el?.removeEventListener("toggle", gone);
    };
  }, [open, look]);

  // It opens with the chosen one in the middle; the arrows then scroll no more than needed.
  const seen = useRef(false);
  useEffect(() => {
    if (open) list.current?.querySelector(`[data-at="${at}"]`)?.scrollIntoView({ block: seen.current ? "nearest" : "center" });
    seen.current = open;
  }, [open, at]);

  const start = () => {
    setQ("");
    setAt(
      Math.max(
        0,
        all.findIndex((c) => c.value === value),
      ),
    );
    setOpen(true);
  };
  const close = () => {
    setOpen(false);
    button.current?.focus();
  };
  const take = (c: Choice | undefined) => {
    if (!c) return;
    close();
    if (c.value !== value) onPick(c.value);
  };

  let n = -1;
  return (
    <>
      <button
        ref={button}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={look === "change" ? `Change ${label.toLowerCase()}` : `${label}: ${picked?.name ?? placeholder}`}
        onClick={() => (open ? close() : start())}
        className={
          look === "change"
            ? "t-label min-h-11 text-primary hover:underline"
            : "t-body flex min-h-11 w-full items-center gap-2.5 rounded-control border border-outline bg-surface px-3 text-left text-on-surface outline-none focus-visible:border-primary"
        }
      >
        {look === "change" ? (
          "Change"
        ) : (
          <>
            {picked?.sign && <Sign text={picked.sign} />}
            {picked?.icon}
            <span className={`min-w-0 flex-1 truncate ${picked ? "" : "text-on-surface-muted"}`}>{picked?.name ?? placeholder}</span>
            <ChevronDown size={18} aria-hidden className="shrink-0 text-on-surface-muted" />
          </>
        )}
      </button>
      {open && (
        // biome-ignore lint/a11y/useKeyWithClickEvents: the click is only kept from a label around the field
        <div
          ref={panel}
          popover="auto"
          onClick={(e) => e.preventDefault()}
          style={{ position: "fixed", margin: 0, ...place }}
          className="z-50 flex-col overflow-hidden rounded-card border border-outline-variant bg-surface p-0 text-on-surface shadow-lg [display:flex]"
        >
          <div className="flex shrink-0 items-center gap-2 border-b border-outline-variant px-3">
            <Search size={17} aria-hidden className="shrink-0 text-on-surface-muted" />
            <input
              // biome-ignore lint/a11y/noAutofocus: the list was opened to type in it
              autoFocus
              role="combobox"
              aria-expanded
              aria-controls={`${id}-list`}
              aria-activedescendant={flat[at] ? `${id}-${at}` : undefined}
              aria-label={search}
              placeholder={search}
              autoComplete="off"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setAt(0);
              }}
              onKeyDown={(e) => {
                const step = { ArrowDown: 1, ArrowUp: -1, PageDown: 7, PageUp: -7 }[e.key];
                if (step) {
                  e.preventDefault();
                  setAt(Math.min(Math.max(0, at + step), Math.max(0, flat.length - 1)));
                } else if (e.key === "Enter") {
                  e.preventDefault();
                  take(flat[at]);
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  e.stopPropagation();
                  close();
                } else if (e.key === "Tab") setOpen(false);
              }}
              // The open box shows where the typing goes; under 16 pixels an iPhone would zoom in.
              style={{ outline: "none", fontSize: 16 }}
              className="t-body min-h-12 w-full bg-transparent placeholder:text-on-surface-muted"
            />
          </div>
          <div
            ref={list}
            id={`${id}-list`}
            role="listbox"
            aria-label={label}
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-1.5"
          >
            {shown.map((g, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: the groups never change places
              <div key={i} role="group" aria-label={g.title ?? label}>
                {g.title && g.choices.length > 0 && <p className="t-label-sm px-2.5 pt-2 pb-1 text-on-surface-muted">{g.title}</p>}
                {g.choices.map((c) => {
                  n += 1;
                  const mine = n;
                  const on = c.value === value;
                  return (
                    <button
                      key={c.value}
                      id={`${id}-${mine}`}
                      data-at={mine}
                      type="button"
                      role="option"
                      tabIndex={-1}
                      aria-selected={on}
                      onClick={() => take(c)}
                      onPointerMove={() => at !== mine && setAt(mine)}
                      className={`t-body flex min-h-11 w-full items-center gap-3 rounded-control px-2.5 text-left ${mine === at ? "bg-surface-subtle" : ""}`}
                    >
                      {c.sign && <Sign text={c.sign} />}
                      {c.icon}
                      <span className={`min-w-0 flex-1 ${on ? "font-semibold" : ""}`}>{c.name}</span>
                      {c.note && <span className="t-body-sm text-on-surface-muted">{c.note}</span>}
                      {on ? (
                        <Check size={17} aria-hidden className="shrink-0 text-primary" />
                      ) : (
                        <span aria-hidden className="w-[17px] shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
            {flat.length === 0 && <p className="t-body px-2.5 py-4 text-on-surface-muted">Nothing fits “{q.trim()}”.</p>}
          </div>
        </div>
      )}
    </>
  );
}

const Sign = ({ text }: { text: string }) => (
  <span
    aria-hidden
    className={`grid h-7 min-w-9 shrink-0 place-items-center rounded-md bg-primary-container px-1 font-semibold text-on-primary-container ${text.length > 2 ? "text-[11px]" : "text-[15px]"}`}
  >
    {text}
  </span>
);

/** A currency: its sign, its name, its code. Typing finds it by any of them, or
 *  by a country that uses it. */
export function CurrencySelect({
  value,
  onChange,
  label,
  exclude,
  none,
  own = [],
  look,
}: {
  value: string;
  onChange: (code: string) => void;
  label: string;
  exclude?: string[];
  /** The words for no currency, when that is an answer too. */
  none?: string;
  /** Currencies this household has already: they are in the list, even unusual ones. */
  own?: string[];
  look?: "field" | "change";
}) {
  const main = getMainCurrency();
  const key = [value, main, ...own].filter(Boolean).join(",");
  const out = (exclude ?? []).join(",");
  const groups = useMemo<ChoiceGroup[]>(() => {
    const list = currencyChoices(key.split(","), out.split(","));
    return [{ choices: [...(none === undefined ? [] : [{ value: "", name: none }]), ...list] }];
  }, [key, out, none]);
  return (
    <SearchList
      label={label}
      value={value}
      current={value ? currencyChoice(value) : none === undefined ? undefined : { value: "", name: none }}
      groups={groups}
      onPick={onChange}
      search="Search currency or country"
      look={look}
    />
  );
}

/** A country, by its id. `named` gives and takes the name instead, as accounts keep it. */
export function CountrySelect({
  value,
  onChange,
  label,
  named = false,
  none,
  look,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  named?: boolean;
  none?: string;
  look?: "field" | "change";
}) {
  const groups = useMemo<ChoiceGroup[]>(() => {
    const list = named ? COUNTRY_CHOICES.filter((c) => c.value !== "simple").map((c) => ({ ...c, value: c.name })) : COUNTRY_CHOICES;
    // A name from an older version stays as it is.
    const old = named && value && !list.some((c) => c.value === value) ? [{ value, name: value }] : [];
    return [{ choices: [...(none === undefined ? [] : [{ value: "", name: none }]), ...old, ...list] }];
  }, [named, none, value]);
  return <SearchList label={label} value={value} groups={groups} onPick={onChange} search="Search countries" look={look} />;
}
