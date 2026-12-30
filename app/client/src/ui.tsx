import { PlayCircle } from "lucide-react";
import { type ButtonHTMLAttributes, createContext, type ReactNode, useContext, useEffect, useRef, useState } from "react";
import { currencySymbol } from "./currency";
import { formatMoney, getMainCurrency, isOver, type Kind, type Status, toCents } from "./money";
import { plainNumber } from "./numbers";

/** The rendered width of an element, in pixels, kept current as the
 *  layout changes. Charts draw themselves for the width they actually
 *  get (C52): an SVG drawn for a desktop width and shrunk to a phone
 *  makes its date labels shrink with it, so the chart's viewBox is set
 *  from this width and an 11px label stays 11px at every size. */
export function useElementWidth<T extends HTMLElement>(fallback: number) {
  const ref = useRef<T | null>(null);
  const [width, setWidth] = useState(fallback);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const w = el.getBoundingClientRect().width;
      if (w > 0) setWidth(Math.round(w));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

export function Button({
  look = "plain",
  className = "",
  ...p
}: ButtonHTMLAttributes<HTMLButtonElement> & { look?: "main" | "plain" | "danger" }) {
  const styles = {
    main: "bg-primary text-white hover:bg-primary-hover",
    plain: "border border-outline-variant bg-surface text-on-surface hover:bg-surface-subtle",
    danger: "text-error",
  }[look];
  return (
    <button
      type="button"
      {...p}
      className={`t-label inline-flex min-h-10 items-center justify-center gap-1.5 rounded-control px-4 py-2 transition-colors disabled:opacity-50 ${styles} ${className}`}
    />
  );
}

/** A section of a page in the design's card style: a white card with the
 *  section title at the top. Every older screen sections its content
 *  with this, so they all share the new look. */
export function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="card mt-4 flex flex-col gap-3 p-4 min-[900px]:mt-5 min-[900px]:p-5">
      <div className="flex min-h-8 items-center justify-between gap-3">
        <h2 className="t-title text-on-surface">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

/** One of the owner's videos, in a new tab (U62). */
export function VideoLink({ href, className = "self-start", children }: { href: string; className?: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className={`t-label inline-flex min-h-11 items-center gap-2 text-primary underline underline-offset-4 ${className}`}
    >
      <PlayCircle size={19} aria-hidden /> {children}
    </a>
  );
}

/** A small box that opens under its button and closes like a menu: with a tap
 *  anywhere else, or with Escape. */
export function ClosingDetails({ className, children }: { className?: string; children: ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const close = () => {
      if (ref.current) ref.current.open = false;
    };
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      close();
      ref.current?.querySelector("summary")?.focus();
    };
    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown, true);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  return (
    <details ref={ref} className={className} onToggle={(e) => setOpen(e.currentTarget.open)}>
      {children}
    </details>
  );
}

/** A real on/off switch (role="switch"): a pill track with a knob that
 *  slides, green when on. Used for every on/off choice in Settings —
 *  a bare checkbox reads as a form field, not a switch (C27). */
export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${checked ? "bg-primary" : "bg-surface-muted"}`}
    >
      <span
        aria-hidden
        className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow-[0_1px_2px_rgba(24,24,23,0.25)] transition-all ${checked ? "left-[1.375rem]" : "left-0.5"}`}
      />
    </button>
  );
}

/** One of a few words, each a button that shows it is one. */
export function Chips<T extends string>({
  legend,
  options,
  value,
  onChange,
}: {
  legend: string;
  options: { id: T; label: string }[];
  value: T;
  onChange: (id: T) => void;
}) {
  return (
    <fieldset className="mt-4">
      <legend className="t-label text-on-surface">{legend}</legend>
      <div className="mt-2 flex flex-wrap gap-2">
        {options.map((o) => (
          <button
            key={o.id}
            type="button"
            aria-pressed={value === o.id}
            onClick={() => onChange(o.id)}
            className={`t-label min-h-11 rounded-control border px-3.5 ${value === o.id ? "border-primary bg-primary text-white" : "border-outline bg-surface text-on-surface hover:bg-surface-subtle"}`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

export function TextButton({ className = "", ...p }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" {...p} className={`t-label min-h-10 text-left text-primary hover:underline ${className}`} />;
}

const BAR = { ok: "var(--ink)", fast: "var(--soon)", over: "var(--over)" };

/** For everyday spending only. The notch marks today, so ink past the notch
 *  is ahead of an even pace. */
export function PaceBar({ spent, available, status, today }: { spent: number; available: number; status: Status; today: number }) {
  const pct = available > 0 ? Math.min(100, Math.max(0, (spent / available) * 100)) : spent > 0 ? 100 : 0;
  return (
    <span aria-hidden className="relative block h-1.5 bg-[var(--rule)]">
      <span className="block h-full" style={{ width: `${pct}%`, background: BAR[status] }} />
      <span className="absolute -top-1 h-3.5 w-1 border-x border-[var(--page)] bg-[var(--ink)]" style={{ left: `${today * 100}%` }} />
    </span>
  );
}

export interface Day {
  day: number;
  spent: number;
  bills: number;
  payday: boolean;
}

/** The month as real days. Solid: everyday spending that happened. Outlined:
 *  bills still to come. Round: payday. This is the app's signature. */
export function MonthStrip({ days, today, label }: { days: Day[]; today: number; label: string }) {
  const W = 10,
    H = 64,
    top = Math.max(1, ...days.map((d) => Math.max(d.day <= today ? d.spent : 0, d.day > today ? d.bills : 0)));
  const h = (v: number) => (v > 0 ? Math.max(3, (v / top) * H) : 0);
  const x = (d: number) => (d - 1) * W;
  return (
    <svg role="img" aria-label={label} viewBox={`0 -14 ${days.length * W} ${H + 34}`} className="block w-full overflow-visible">
      <line x1="0" x2={x(today) + W} y1={H} y2={H} stroke="var(--ink)" strokeWidth="1.5" />
      <line x1={x(today) + W} x2={days.length * W} y1={H} y2={H} stroke="var(--ink-2)" strokeWidth="1.5" strokeDasharray="2 3" />
      {days.map((d) =>
        d.day <= today ? (
          <rect key={d.day} x={x(d.day) + 1.5} width={W - 3} y={H - h(d.spent)} height={h(d.spent)} fill="var(--ink)" />
        ) : (
          d.bills > 0 && (
            <rect
              key={d.day}
              x={x(d.day) + 2}
              width={W - 4}
              y={H - h(d.bills)}
              height={h(d.bills)}
              fill="none"
              stroke="var(--ink-2)"
              strokeWidth="1.2"
            />
          )
        ),
      )}
      {days
        .filter((d) => d.payday)
        .map((d) => (
          <circle key={d.day} cx={x(d.day) + W / 2} cy={H} r="3.6" fill="var(--page)" stroke="var(--good)" strokeWidth="2" />
        ))}
      <g fontSize="11" fill="var(--ink-2)">
        <text x="1" y={H + 16}>
          1
        </text>
        <text x={x(today) + W / 2} y={H + 16} textAnchor="middle" fill="var(--ink)" fontWeight="700">
          today
        </text>
        {today < days.length - 2 && (
          <text x={days.length * W - 1} y={H + 16} textAnchor="end">
            {days.length}
          </text>
        )}
      </g>
    </svg>
  );
}

/** Bottom sheet on phones, centered dialog on wide screens. The native
 *  dialog gives focus trapping, Escape and background blocking. */
export function Sheet({ title, open, onClose, children }: { title: string; open: boolean; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  if (!open) return null;
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      className="mx-0 mt-auto mb-0 max-h-dvh w-full max-w-none overflow-hidden rounded-t-2xl bg-surface p-0 pb-16 text-on-surface md:m-auto md:max-h-[90dvh] md:max-w-md md:rounded-2xl md:pb-0"
    >
      {/* One scroll area only (C132): the dialog itself never scrolls —
          the inner box does, so a long form shows a single scrollbar. The
          room under it on a phone is for the host's own bar (C124). */}
      <div className="max-h-[calc(100dvh-6rem)] overflow-y-auto p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] md:max-h-[90dvh]">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="t-headline-md text-on-surface">{title}</h2>
          <button type="button" aria-label="Close" onClick={onClose} className="-mr-2 size-11 rounded-full text-2xl text-on-surface-muted">
            ×
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

/** The button that finishes a long form, always in view (F2). */
export function SheetFoot({ children, error }: { children: ReactNode; error?: string }) {
  return (
    <div className="sticky -bottom-5 z-10 -mx-5 mt-4 -mb-5 border-t border-outline-variant bg-surface px-5 pt-3 pb-5">
      {error && (
        <p role="alert" className="mb-2 text-[var(--over)]">
          {error}
        </p>
      )}
      {children}
    </div>
  );
}

interface Toast {
  id: number;
  text: string;
  undo?: () => void;
}
const ToastContext = createContext<(text: string, undo?: () => void) => void>(() => {});
export const useToast = () => useContext(ToastContext);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(null);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.undo ? 7000 : 4000);
    return () => clearTimeout(t);
  }, [toast]);
  // An open sheet lies in the browser's top layer, over any z-index: the
  // message joins it there, else a form that failed to save says nothing.
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = bar.current;
    if (!toast || !el?.showPopover) return;
    if (el.matches(":popover-open")) el.hidePopover();
    el.showPopover();
  }, [toast]);
  return (
    <ToastContext value={(text, undo) => setToast({ id: Date.now(), text, undo })}>
      {children}
      {/* C124: on a phone inside the Muse page the host's own bottom
          bar covers the app's last ~52px and env(safe-area-inset-bottom)
          reads 0 there, so the toast rides a fixed 5.25rem up — always
          clear of the bar. On wide screens there is no bar over the
          app, and it sits at the usual place. */}
      <div
        role="status"
        ref={bar}
        popover="manual"
        className="pointer-events-none fixed inset-x-0 top-auto bottom-[5.25rem] z-30 m-0 flex w-full max-w-none justify-center overflow-visible border-0 bg-transparent px-4 pt-0 pb-safe min-[900px]:bottom-6"
      >
        {toast && (
          <div className="pointer-events-auto flex min-h-12 items-center gap-4 rounded-lg bg-[var(--ink)] px-5 py-1.5 text-[var(--page)]">
            <span>{toast.text}</span>
            {toast.undo && (
              <button
                type="button"
                className="min-h-11 font-bold underline"
                onClick={() => {
                  const u = toast.undo;
                  setToast(null);
                  u?.();
                }}
              >
                Undo
              </button>
            )}
          </div>
        )}
      </div>
    </ToastContext>
  );
}

export function EmptyState({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <div className="py-8">
      <p className="t-headline-md text-on-surface">{title}</p>
      <p className="t-body mt-1 text-on-surface-muted">{body}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/** Each kind of category answers a different question. "Over" (and the
 *  red that goes with it) applies only at a real dollar — a left in
 *  (−$0.50, 0) is the neutral paid/$0 state. A bill whose net spend is
 *  negative had money come back (a credit bigger than the charges): it
 *  reads "$X back", never "to pay". */
export function leftText(kind: Kind, left: number, spent = 0): string {
  if (kind === "saving") return left > 0 ? `${formatMoney(left)} to save` : "Saved";
  if (isOver(left)) return `${formatMoney(-left)} over`;
  if (kind === "bill") {
    if (spent < 0) return `${formatMoney(-spent)} back`;
    return left <= 0 ? "Paid" : `${formatMoney(left)} to pay`;
  }
  return `${formatMoney(Math.max(0, left))} left`;
}

export function Skeleton() {
  return (
    <div aria-hidden className="animate-pulse">
      <div className="mt-6 h-10 w-3/4 bg-[var(--wash)]" />
      <div className="mt-3 h-6 w-1/2 bg-[var(--wash)]" />
      <div className="mt-10 h-40 bg-[var(--wash)]" />
      <div className="mt-10 h-6 w-1/3 bg-[var(--wash)]" />
      <div className="mt-4 h-14 bg-[var(--wash)]" />
      <div className="mt-2 h-14 bg-[var(--wash)]" />
    </div>
  );
}

/** Parses an amount a person typed, including a sum like 45+12.50.
 *  Returns whole cents, or null when it cannot be read. Only + and −
 *  between plain numbers are understood — no eval, ever. */
export function parseAmountInput(raw: string): number | null {
  const t = raw.replace(/[$\u20AC\u00A3\u20B9\s]/g, "");
  if (t === "") return null;
  if (/^[0-9.,]+([+-][0-9.,]+)+$/.test(t)) {
    const parts = t.split(/(?=[+-])/);
    let total = 0;
    for (const part of parts) {
      const v = plainNumber(part);
      if (v === null) return null;
      total += v;
    }
    return toCents(total);
  }
  const v = plainNumber(t);
  return v === null ? null : toCents(v);
}

/** Parses what a person typed into a budget amount box (C65): a plain
 *  amount ("450", "450+25") or a percentage of the month's planned
 *  income ("5%"). A percentage is worked out to dollars HERE, from the
 *  income given, and only the dollars are ever stored — the caller
 *  shows the dollars before saving. Returns null when the text cannot
 *  be read, and `pct` (the percentage typed, or null) so the editor can
 *  say "5% of $10,000 income = $500" while the person is still typing. */
export function parseBudgetInput(raw: string, incomeCents: number): { cents: number; pct: number | null } | null {
  const t = raw.trim();
  if (t.endsWith("%")) {
    const pct = plainNumber(t.slice(0, -1));
    if (pct === null || pct < 0) return null;
    return { cents: Math.round((pct / 100) * incomeCents), pct };
  }
  const cents = parseAmountInput(raw);
  return cents === null ? null : { cents, pct: null };
}

export function AmountField({
  id,
  label,
  value,
  onChange,
  help,
  autoFocus,
  onEnter,
  currency,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  help?: string;
  /** Focus the box with its contents selected when the sheet opens —
   *  a sheet that opens on its close button swallows the first Enter
   *  and saves nothing (C24). onEnter makes Enter save. */
  autoFocus?: boolean;
  onEnter?: () => void;
  /** The currency the amount is typed in (C103): the sign shown is
   *  that currency's own, from the shared currency code. Defaults to
   *  the main currency. */
  currency?: string;
}) {
  return (
    <div>
      <label htmlFor={id} className="t-label text-on-surface">
        {label}
      </label>
      <div className="mt-1 flex items-baseline rounded-control border border-outline-variant bg-surface px-3 focus-within:border-primary">
        <span className="t-headline-md text-on-surface-muted">{currencySymbol(currency ?? getMainCurrency())}</span>
        <input
          id={id}
          inputMode="decimal"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoFocus={autoFocus}
          onFocus={autoFocus ? (e) => e.target.select() : undefined}
          onKeyDown={
            onEnter
              ? (e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    onEnter();
                  }
                }
              : undefined
          }
          className="num no-ring t-headline-md min-h-12 w-full bg-transparent px-1 font-semibold text-on-surface outline-none"
        />
      </div>
      {help && <p className="t-body-sm mt-1 text-on-surface-muted">{help}</p>}
    </div>
  );
}
