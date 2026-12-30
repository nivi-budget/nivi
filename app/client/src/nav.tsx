import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Banknote,
  BarChart3,
  Bell as BellIcon,
  CalendarDays,
  ClipboardCheck,
  Flag,
  Gift,
  Home as HomeIcon,
  Landmark,
  MessageSquare,
  MessagesSquare,
  MoreHorizontal,
  PanelLeftClose,
  PanelLeftOpen,
  PlayCircle,
  ReceiptText,
  Settings as SettingsIcon,
  UserPlus,
  Wallet,
} from "lucide-react";
import { createContext, Fragment, type ReactNode, useContext, useEffect, useRef, useState } from "react";
import { api } from "./api";
import { openMessages } from "./bell";
import { COMMUNITY, VIDEOS } from "./build";
import { SavedSign, useData, useMonth } from "./data";
import { DEMO_ASOF_PRESET } from "./demo-date";
import { type DemoHousehold, readDemoHousehold, writeDemoHousehold } from "./demo-household";
import { dateLocale } from "./household-style";
import { budgetName } from "./invite";
import { keepGet, keepSet } from "./keep";
import { MENU_FOLDS_BELOW, pageMaxWidth, sidebarStartFolded } from "./layout";
import { Logo } from "./logo";
import { getAmountsHidden, setAmountsHidden } from "./money";
import { FeedbackBox, MessageList, openFeedback } from "./screens/Messages";
import { type Slide, slide } from "./slide";
import {
  EDGE_PX,
  hasUnsavedChanges,
  isBlockedSwipeTarget,
  isClearSideways,
  isMainTabPage,
  isSubPage,
  TAB_ORDER,
  tabIndexForRoute,
  targetTabIndex,
} from "./swipe";
import { Sheet } from "./ui";
import { UpdateButton } from "./update";

export type Tab = "home" | "budget" | "transactions" | "accounts";
export type Route =
  | { page: Exclude<Tab, "budget"> }
  /** With `edit`, the amount of that category is open to type in. */
  | { page: "budget"; edit?: string }
  | { page: "review" }
  | { page: "bills" }
  | { page: "reports"; tab?: "spending" | "cashflow" | "trends" | "year" | "networth" }
  | { page: "close-month" }
  | { page: "annual" }
  | { page: "income"; setup?: boolean }
  | { page: "planner"; tab: "budget" | "income"; year: number }
  | { page: "country-setup" }
  | { page: "goals" }
  | { page: "owed" }
  | { page: "sheet" }
  | { page: "checkin" }
  | { page: "how-goals-work" }
  | { page: "category"; id: string; month?: string }
  | { page: "merchant"; name: string; month?: string }
  | { page: "transaction"; id: string }
  | { page: "goal"; id: string }
  | { page: "account"; id: string }
  | { page: "import" }
  | {
      page: "settings";
      section?: "categories" | "rules" | "household" | "connections" | "backup" | "activity" | "about" | "muse" | "invite" | "refer";
    };

/** Which sidebar/bottom-bar section a route belongs to, for highlighting. */
export type Section = Tab | "goals" | "bills" | "reports" | "settings" | null;
const SECTION: Partial<Record<Route["page"], Section>> = {
  home: "home",
  budget: "budget",
  category: "budget",
  "close-month": "budget",
  annual: "budget",
  income: "budget",
  planner: "budget",
  transactions: "transactions",
  transaction: "transactions",
  merchant: "transactions",
  review: "transactions",
  import: "transactions",
  accounts: "accounts",
  account: "accounts",
  goals: "goals",
  goal: "goals",
  "how-goals-work": "goals",
  bills: "bills",
  reports: "reports",
  settings: "settings",
  sheet: "settings",
  "country-setup": "settings",
  // checkin and owed belong to the sidebar's More group (C72); they
  // highlight there, not under Settings.
};
export const sectionOf = (r: Route): Section => SECTION[r.page] ?? null;
/** Kept for older imports: the primary tab a route sits under. */
export const tabOf = (r: Route): Tab => {
  const s = sectionOf(r);
  return s === "home" || s === "budget" || s === "transactions" || s === "accounts" ? s : "home";
};

/** What a swipe needs of a touch, from React or from the document. */
type SwipeEvent = Pick<TouchEvent, "target"> & { touches: SwipeTouches; changedTouches: SwipeTouches };
type SwipeTouches = { length: number; [i: number]: { clientX: number; clientY: number } };

interface Nav {
  route: Route;
  go: (r: Route) => void;
  back: () => void;
}
const NavContext = createContext<Nav | null>(null);
export const useNav = () => {
  const nav = useContext(NavContext);
  if (!nav) throw new Error("useNav needs NavProvider");
  return nav;
};

/** Uses browser history so the phone's back gesture works. The URL is left
 *  alone because Muse passes its own settings in the hash. The app opens
 *  on Home. */
/** C125: each main tab keeps its own scroll place. The map lives for
 *  the visit; the month is shared state in data.tsx (never reset by
 *  navigation) and Transactions keeps its filters in its module, so
 *  swiping or tapping between tabs returns to each tab as it was. */
const tabScroll = new Map<string, number>();
/** Muse loads the app again after every change made in the chat. The page somebody
 *  was on is kept (keep.ts), so they stay where they were. Later it opens on Home. */
const PLACE_KEY = "budget-place";
function lastPlace(): Route | null {
  try {
    const [at, place] = JSON.parse(keepGet(PLACE_KEY) ?? "null") as [number, Route];
    return Date.now() - at < 30 * 60_000 && typeof place.page === "string" ? place : null;
  } catch {
    return null;
  }
}
function keepPlace(place: Route): void {
  try {
    keepSet(PLACE_KEY, JSON.stringify([Date.now(), place]));
  } catch {
    // No storage here: the app opens on Home.
  }
}
export function savedScrollFor(page: string): number {
  return tabScroll.get(page) ?? 0;
}

export function NavProvider({ children }: { children: ReactNode }) {
  const [route, setRoute] = useState<Route>(() => (history.state?.route as Route) ?? lastPlace() ?? { page: "home" });
  const routeRef = useRef(route);
  routeRef.current = route;
  useEffect(() => keepPlace(route), [route]);
  // Set by our own way back; the phone's back gesture has its own movement.
  const backSlide = useRef<Slide>(0);
  const show = (next: Route, dir: Slide) => {
    const place = () => scrollTo(0, isMainTabPage(next.page) ? savedScrollFor(next.page) : 0);
    const change = () => setRoute(next);
    if (slide(dir, change, place)) return;
    change();
    requestAnimationFrame(place);
  };
  useEffect(() => {
    try {
      history.scrollRestoration = "manual";
    } catch {
      /* older hosts */
    }
    if (!history.state?.route) history.replaceState({ route, depth: 0 }, "");
    const onPop = (e: PopStateEvent) => {
      tabScroll.set(routeRef.current.page, window.scrollY);
      const dir = backSlide.current;
      backSlide.current = 0;
      show((e.state?.route as Route) ?? { page: "home" }, dir);
    };
    addEventListener("popstate", onPop);
    return () => removeEventListener("popstate", onPop);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const go = (next: Route) => {
    tabScroll.set(routeRef.current.page, window.scrollY);
    history.pushState({ route: next, depth: (history.state?.depth ?? 0) + 1 }, "");
    const from = tabIndexForRoute(routeRef.current);
    const to = tabIndexForRoute(next);
    show(next, from < 0 || to < 0 ? 0 : (Math.sign(to - from) as Slide));
  };
  const back = () => {
    if ((history.state?.depth ?? 0) > 0) {
      backSlide.current = -1;
      history.back();
    } else go({ page: tabOf(route) });
  };
  return <NavContext value={{ route, go, back }}>{children}</NavContext>;
}

// ---- Look (Light / Dark) ----------------------------------------------------
// The new design has exactly two looks that work in it: Light and Dark.
// (The old Blue/White/Gray/Purple choices belonged to the retired
// themes; a stored one now reads as Light.) The choice is remembered
// on this device; Dark restyles the same design tokens.
export const LOOKS = [
  { id: "light", name: "Light" },
  { id: "dark", name: "Dark" },
] as const;
export type Look = (typeof LOOKS)[number]["id"];
const LOOK_KEY = "budget-look";
export function savedLook(): Look {
  try {
    return keepGet(LOOK_KEY) === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}
export function applyLook(look: Look) {
  document.documentElement.dataset.look = look;
  try {
    keepSet(LOOK_KEY, look);
  } catch {
    /* the choice still applies for this visit */
  }
}

// ---- Sidebar fold (C136) ------------------------------------------------------
// The desktop sidebar folds to icons only (about 56px). The choice is
// a display choice for this device only, so it lives in local storage
// like the look above — never in the sheet. A page may ask to START
// folded by passing `startFolded` to Shell; the Planner page does not
// exist yet, and when it is built it should pass startFolded so it
// opens folded. A stored choice always wins over a page's request
// (sidebarStartFolded in layout.ts).
const SIDEBAR_KEY = "budget-sidebar-folded";
export function storedSidebarFolded(): boolean | null {
  try {
    const v = keepGet(SIDEBAR_KEY);
    return v === null ? null : v === "Yes";
  } catch {
    return null;
  }
}
export function saveSidebarFolded(folded: boolean) {
  try {
    keepSet(SIDEBAR_KEY, folded ? "Yes" : "No");
  } catch {
    /* the choice still applies for this visit */
  }
}

// ---- Hide amounts -----------------------------------------------------------
const HideContext = createContext<{ hidden: boolean; setHidden: (v: boolean) => void }>({ hidden: false, setHidden: () => {} });
export const useHideAmounts = () => useContext(HideContext);

const SIDEBAR_MAIN: { label: string; section: Section; route: Route; icon: typeof HomeIcon }[] = [
  { label: "Home", section: "home", route: { page: "home" }, icon: HomeIcon },
  { label: "Budget", section: "budget", route: { page: "budget" }, icon: Wallet },
  { label: "Transactions", section: "transactions", route: { page: "transactions" }, icon: ReceiptText },
  { label: "Accounts", section: "accounts", route: { page: "accounts" }, icon: Landmark },
  { label: "Goals", section: "goals", route: { page: "goals" }, icon: Flag },
  { label: "Recurring", section: "bills", route: { page: "bills" }, icon: CalendarDays },
  { label: "Reports", section: "reports", route: { page: "reports" }, icon: BarChart3 },
];

/** The sidebar's More group (C72): pages the phone reaches from its
 *  More menu. On desktop they used to be unreachable — the sidebar had
 *  no route to them at all. */
const SIDEBAR_MORE: { label: string; page: Route["page"]; route: Route; icon: typeof HomeIcon }[] = [
  { label: "Income", page: "income", route: { page: "income" }, icon: Banknote },
  { label: "Weekly check-in", page: "checkin", route: { page: "checkin" }, icon: ClipboardCheck },
  { label: "Owed to you", page: "owed", route: { page: "owed" }, icon: Banknote },
];

const BOTTOM_TABS: { label: string; section: Section; route: Route; icon: typeof HomeIcon }[] = [
  { label: "Home", section: "home", route: { page: "home" }, icon: HomeIcon },
  { label: "Budget", section: "budget", route: { page: "budget" }, icon: Wallet },
  { label: "Transactions", section: "transactions", route: { page: "transactions" }, icon: ReceiptText },
  { label: "Accounts", section: "accounts", route: { page: "accounts" }, icon: Landmark },
];

/** Everything reachable from More (phone) — the design's drawer list plus
 *  the pages that are not in the design file, with all their functions. */
const MORE_LINKS: { label: string; hint: string; route: Route }[] = [
  { label: "Income", hint: "Paydays, extra paychecks and what comes out of each paycheck", route: { page: "income" } },
  { label: "Goals", hint: "What you're saving for, and what's set aside", route: { page: "goals" } },
  { label: "Recurring", hint: "What's coming up, and whether Checking covers it", route: { page: "bills" } },
  { label: "Reports", hint: "Spending, income and net worth over time", route: { page: "reports" } },
  { label: "Review", hint: "Purchases that still need sorting", route: { page: "review" } },
  { label: "Weekly check-in", hint: "Four steps, shared with your partner", route: { page: "checkin" } },
  { label: "Owed to you", hint: "Who will pay you back, and refunds coming", route: { page: "owed" } },
  { label: "Settings", hint: "Categories, rules, your sheet, updates", route: { page: "settings" } },
  { label: "Invite your partner", hint: "Keep this budget together", route: { page: "settings", section: "invite" } },
  { label: "Tell a friend", hint: "Nivi for a budget of their own", route: { page: "settings", section: "refer" } },
];

/** The demo's as-of control (C120, demo only): look at the made-up
 *  household as of another date, so date-based screens — Home's
 *  "Extra paycheck coming" above all — can be checked on screen. The
 *  demo's own today is Dec 23, 2026; Mar 20, 2027 (the preset) sits
 *  ten days before Alex's extra paycheck on Mar 30. View-only: it
 *  changes no data, and a real budget never shows it. */
function DemoAsOfBar() {
  const data = useData();
  const { demoAsOf, setDemoAsOf } = useMonth();
  // The as-of control belongs to the US household (its preset points
  // at Alex's extra paycheck); the India household has no use for it.
  if (readDemoHousehold() !== "us") return null;
  const fmt = (iso: string) =>
    new Date(`${iso}T12:00:00`).toLocaleDateString(dateLocale(), { month: "short", day: "numeric", year: "numeric" });
  return (
    <div className="mb-3 flex flex-wrap items-center gap-2 rounded-control border border-outline-variant bg-surface-subtle px-3 py-2">
      <span className="t-label text-on-surface">
        {demoAsOf ? <>Viewing the demo as of {fmt(demoAsOf)}</> : <>Demo date: {fmt(data.today)}</>}
      </span>
      <label className="t-body-sm flex items-center gap-1.5 text-on-surface-muted">
        Look as of
        <input
          type="date"
          aria-label="Look at the demo as of this date"
          value={demoAsOf ?? ""}
          onChange={(e) => setDemoAsOf(e.target.value || null)}
          className="t-body-sm min-h-8 rounded-control border border-outline bg-surface px-2 text-on-surface"
        />
      </label>
      <button
        type="button"
        onClick={() => setDemoAsOf(DEMO_ASOF_PRESET)}
        className="t-label-sm min-h-8 rounded-full border border-outline-variant bg-surface px-3 text-primary"
      >
        Mar 20, 2027
      </button>
      {demoAsOf && (
        <button
          type="button"
          onClick={() => setDemoAsOf(null)}
          className="t-label-sm min-h-8 rounded-full border border-outline-variant bg-surface px-3 text-on-surface-muted"
        >
          Back to {fmt(data.today)}
        </button>
      )}
    </div>
  );
}

/** The demo household switch (C108, demo only): the made-up US
 *  household (Alex and Sam, plus its one rupee account) or the
 *  made-up India household (Ravi — main currency INR, one monthly
 *  paycheck, US dollars as the second currency, at a fixed demo rate
 *  of 90). Switching only changes which made-up dataset the demo
 *  serves; nothing is saved anywhere, and a real budget never shows
 *  this. */
function DemoHouseholdBar() {
  const qc = useQueryClient();
  const [household, setHousehold] = useState<DemoHousehold>(() => readDemoHousehold());
  const pick = (h: DemoHousehold) => {
    if (h === household) return;
    writeDemoHousehold(h);
    setHousehold(h);
    void qc.invalidateQueries({ queryKey: ["data"] });
    void qc.invalidateQueries({ queryKey: ["daily-message"] });
  };
  return (
    <div className="mb-3 flex flex-wrap items-center gap-2 rounded-control border border-outline-variant bg-surface-subtle px-3 py-2">
      <span className="t-label text-on-surface">Example household</span>
      <div
        className="inline-flex items-center rounded-control border border-outline-variant bg-surface p-0.5"
        role="group"
        aria-label="Example household"
      >
        {(
          [
            ["us", "Example: living in the US"],
            ["india", "Example: living in India"],
          ] as [DemoHousehold, string][]
        ).map(([h, label]) => (
          <button
            key={h}
            type="button"
            aria-pressed={household === h}
            onClick={() => pick(h)}
            className={`t-label-sm min-h-8 rounded-sm px-3 ${household === h ? "bg-primary-container text-on-primary-container" : "text-on-surface-muted"}`}
          >
            {label}
          </button>
        ))}
      </div>
      <span className="t-body-sm text-on-surface-muted">
        {household === "india"
          ? "Ravi's household — rupees, one monthly paycheck, dollars as the second currency."
          : "Alex and Sam's household — dollars, plus one rupee account."}
      </span>
    </div>
  );
}

export function Shell({ children, reviewCount, startFolded }: { children: ReactNode; reviewCount: number; startFolded?: boolean }) {
  const { route, go, back } = useNav();
  // ---- C125 swipe navigation (phone, touch only) ----
  // The page changes when the finger lifts, and slides over like a tab tap
  // (slide.ts). It doesn't follow the finger: only one page is drawn, so there
  // would be nothing beside it to pull in. A swipe is 60px and twice as wide as
  // high; the first 24px at each edge belong to the phone; charts, tables,
  // sheets, text boxes and the Review card keep their own touches; there is no
  // wrap at the ends; on a page opened from a tab, right goes back; and unsaved
  // typing is asked about first.
  const [leavePrompt, setLeavePrompt] = useState<{ run: () => void } | null>(null);
  const touchRef = useRef<{ x: number; y: number; blocked: boolean; dx: number; dy: number } | null>(null);

  const runOrAsk = (run: () => void) => {
    if (hasUnsavedChanges()) setLeavePrompt({ run });
    else run();
  };

  const onSwipeStart = (e: SwipeEvent) => {
    if (e.touches.length !== 1) {
      touchRef.current = null;
      return;
    }
    const t = e.touches[0];
    if (!t) {
      touchRef.current = null;
      return;
    }
    // Phone only: the desktop sidebar layout (900px+) never swipes.
    if (typeof window !== "undefined" && window.innerWidth >= 900) {
      touchRef.current = { x: t.clientX, y: t.clientY, blocked: true, dx: 0, dy: 0 };
      return;
    }
    // Leave the first 24px at each edge to the phone's own gestures.
    const atEdge = t.clientX < EDGE_PX || t.clientX > window.innerWidth - EDGE_PX;
    const blocked = atEdge || isBlockedSwipeTarget(e.target);
    touchRef.current = { x: t.clientX, y: t.clientY, blocked, dx: 0, dy: 0 };
  };
  const onSwipeMove = (e: SwipeEvent) => {
    const s = touchRef.current;
    if (!s || s.blocked) return;
    const t = e.touches[0];
    if (!t) return;
    s.dx = t.clientX - s.x;
    s.dy = t.clientY - s.y;
    // A mostly-vertical move is a scroll, not a swipe: cancel the
    // gesture so lifting the finger after a scroll changes nothing.
    if (Math.abs(s.dy) > 12 && Math.abs(s.dy) >= Math.abs(s.dx)) {
      s.blocked = true;
      return;
    }
  };
  const onSwipeEnd = (e: SwipeEvent) => {
    const s = touchRef.current;
    touchRef.current = null;
    if (!s || s.blocked) return;
    const t = e.changedTouches[0];
    if (!t) return;
    const dx = t.clientX - s.x;
    const dy = t.clientY - s.y;
    if (!isClearSideways(dx, dy)) return;
    const idx = tabIndexForRoute(route);
    if (idx >= 0) {
      const target = targetTabIndex(idx, dx);
      if (target === null) return; // end of the tabs: nothing happens
      const tab = TAB_ORDER[target];
      if (!tab) return;
      runOrAsk(() => go({ page: tab }));
      return;
    }
    // A page opened from a tab: swiping right goes back one page.
    if (isSubPage(route) && dx > 0) runOrAsk(() => back());
  };
  // While a page slides, the browser gives touches to the document, not to the
  // page. A quick second swipe comes in here, so it isn't lost.
  const swipe = useRef({ onSwipeStart, onSwipeMove, onSwipeEnd });
  swipe.current = { onSwipeStart, onSwipeMove, onSwipeEnd };
  useEffect(() => {
    const own = (run: (e: TouchEvent) => void) => (e: TouchEvent) => {
      if (e.target === document.documentElement) run(e);
    };
    const start = own((e) => swipe.current.onSwipeStart(e));
    const move = own((e) => swipe.current.onSwipeMove(e));
    const end = own((e) => swipe.current.onSwipeEnd(e));
    document.addEventListener("touchstart", start, { passive: true });
    document.addEventListener("touchmove", move, { passive: true });
    document.addEventListener("touchend", end);
    return () => {
      document.removeEventListener("touchstart", start);
      document.removeEventListener("touchmove", move);
      document.removeEventListener("touchend", end);
    };
  }, []);
  // Demo mode (test copy only): the server says so in the bootstrap, and
  // the shell carries a plain note on every screen while it is on.
  const bootQ = useQuery({ queryKey: ["bootstrap"], queryFn: () => api.getBootstrap({}) });
  const demo = bootQ.data?.demo === true;
  const active = sectionOf(route);
  const [menuOpen, setMenuOpen] = useState(false);
  const [hidden, setHiddenState] = useState<boolean>(() => {
    try {
      return keepGet("budget-hide-amounts") === "Yes";
    } catch {
      return getAmountsHidden();
    }
  });
  const setHidden = (v: boolean) => {
    setHiddenState(v);
    setAmountsHidden(v);
    try {
      keepSet("budget-hide-amounts", v ? "Yes" : "No");
    } catch {
      /* applies for this visit */
    }
  };
  useEffect(() => {
    setAmountsHidden(hidden);
  }, [hidden]);

  // C136: the sidebar fold — starts from the stored device choice,
  // or from this page's request when nothing is stored yet.
  const [foldChoice, setFoldChoice] = useState<boolean | null>(storedSidebarFolded);
  const { settings, partner } = useData();
  const ourName = budgetName(settings.household_name);
  const sidebarFolded = sidebarStartFolded(foldChoice, startFolded === true || window.innerWidth < MENU_FOLDS_BELOW);
  // A page that asks to START folded (the Planner, C134/C136) shows it folded
  // while it is open, unless the person has a choice of their own.
  const toggleSidebar = () => {
    const next = !sidebarFolded;
    setFoldChoice(next);
    saveSidebarFolded(next);
  };
  // Ctrl/Cmd+B folds or opens the sidebar — only where that shortcut
  // is free: not when another handler has already claimed the event,
  // and not inside rich text (contentEditable), where Ctrl/Cmd+B is
  // Bold. Plain inputs and textareas do not use Ctrl/Cmd+B, so the
  // shortcut still works while a normal field has focus. The sidebar
  // itself only exists at 900px and wider, so the shortcut does
  // nothing on a phone-width window.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
      if (e.key.toLowerCase() !== "b") return;
      if (typeof window !== "undefined" && window.innerWidth < 900) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || t.closest("[contenteditable]"))) return;
      e.preventDefault();
      toggleSidebar();
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
    // toggleSidebar reads the current fold state; rebind each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sidebarFolded]);

  const badge = reviewCount > 0 && (
    <span
      className="t-label-sm num ml-auto inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-surface-muted px-1.5 text-on-surface-muted"
      aria-label={`${reviewCount} to review`}
    >
      {reviewCount > 99 ? "99+" : reviewCount}
    </span>
  );
  // C136: folded, the review count becomes a small dot on the icon —
  // the number itself stays in the aria-label.
  const foldedBadge = reviewCount > 0 && (
    <span
      className="t-label-sm num absolute -top-0.5 -right-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-error px-1 text-white"
      aria-label={`${reviewCount} to review`}
    >
      {reviewCount > 99 ? "99+" : reviewCount}
    </span>
  );

  const activeTabIdx = (() => {
    const s = sectionOf(route);
    const i = (TAB_ORDER as string[]).indexOf(s ?? "");
    return i >= 0 ? i : tabIndexForRoute(route);
  })();

  return (
    <HideContext value={{ hidden, setHidden }}>
      <div
        className={`min-h-dvh ${sidebarFolded ? "min-[900px]:pl-14" : "min-[900px]:pl-52"}`}
        data-swipe-nav="true"
        onTouchStart={onSwipeStart}
        onTouchMove={onSwipeMove}
        onTouchEnd={onSwipeEnd}
        onTouchCancel={() => {
          touchRef.current = null;
        }}
      >
        {/* Phone (below 900px): the navigation sits at the TOP. It used
            to be a bottom bar, but inside the Muse page the host's own
            bottom bar covers the app's last ~52px and the app cannot
            detect that overlap — with the bar at the bottom there was
            no way to change screens in a narrow window. At the top it
            is always reachable. */}
        <nav
          aria-label="Main"
          data-swipe-tabs="true"
          className="sticky top-0 z-20 border-b border-outline-variant bg-surface pt-safe min-[900px]:hidden"
        >
          <ul className="relative mx-auto grid max-w-md grid-cols-5 px-1">
            {/* The bar stays where it is; the marker slides with the page. */}
            {activeTabIdx >= 0 && (
              <span
                aria-hidden
                data-swipe-marker="true"
                className="pointer-events-none absolute bottom-0 left-0 h-[3px] w-1/5 rounded-full bg-primary"
                style={{
                  transform: `translateX(${activeTabIdx * 100}%)`,
                  transition: "none",
                }}
              />
            )}
            {BOTTOM_TABS.map((item) => {
              const Icon = item.icon;
              const isActive = active === item.section;
              return (
                <li key={item.label} className="min-w-0">
                  <button
                    type="button"
                    aria-current={isActive ? "page" : undefined}
                    onClick={() => go(item.route)}
                    className={`relative flex min-h-14 w-full flex-col items-center justify-center gap-0.5 py-1.5 ${isActive ? "text-primary" : "text-on-surface-muted"}`}
                  >
                    <Icon size={21} aria-hidden />
                    <span className="t-label-sm">{item.label}</span>
                    {item.section === "transactions" && reviewCount > 0 && (
                      <span
                        className="t-label-sm num absolute top-1 left-1/2 ml-2 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-error px-1 text-white"
                        aria-label={`${reviewCount} to review`}
                      >
                        {reviewCount > 99 ? "99+" : reviewCount}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
            <li className="min-w-0">
              <button
                type="button"
                aria-label="More"
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen(true)}
                className="flex min-h-14 w-full flex-col items-center justify-center gap-0.5 py-1.5 text-on-surface-muted"
              >
                <MoreHorizontal size={21} aria-hidden />
                <span className="t-label-sm">More</span>
              </button>
            </li>
          </ul>
        </nav>

        {/* C124: extra room at the end of every page on a phone — the
            host's bottom bar inside the Muse page covers the app's
            last ~52px, so the page's last control must be able to
            scroll clear of it. */}
        <main
          data-swipe-page="true"
          style={{ maxWidth: pageMaxWidth(route.page) }}
          className={`mx-auto w-full px-4 pt-4 pb-28 min-[900px]:px-6 min-[900px]:pt-6 min-[900px]:pb-10`}
        >
          {demo && <p className="t-label mb-3 text-on-surface-muted">Made-up numbers — demo</p>}
          {demo && <DemoHouseholdBar />}
          {demo && <DemoAsOfBar />}
          <UpdateButton onHome={route.page === "home"} />
          {/* The amounts are written while a page draws, so the page is drawn
              again when they are hidden or shown. */}
          <Fragment key={hidden ? "hidden" : "shown"}>{children}</Fragment>
        </main>

        {/* Desktop (900px and wider): the design's left sidebar.
            C136: it folds to icons only (w-14, about 56px) from the
            button at its top; folded, each page's name shows on hover
            (the button's title) and to assistive tech (aria-label). */}
        <aside
          className={`fixed inset-y-0 left-0 z-20 hidden flex-col justify-between gap-4 overflow-y-auto overflow-x-hidden border-r border-outline-variant bg-surface py-3 min-[900px]:flex ${sidebarFolded ? "w-14 px-1.5" : "w-52 px-3"}`}
        >
          <div className="flex flex-col gap-6">
            <div className={`flex py-1 ${sidebarFolded ? "flex-col items-center gap-2" : "items-center gap-2.5 px-2.5"}`}>
              <Logo size={28} />
              {!sidebarFolded && <span className="t-title whitespace-nowrap text-on-surface">Nivi Budget</span>}
              <button
                type="button"
                onClick={toggleSidebar}
                aria-expanded={!sidebarFolded}
                aria-label={sidebarFolded ? "Open the sidebar" : "Fold the sidebar"}
                title={sidebarFolded ? "Open the sidebar (Ctrl/Cmd+B)" : "Fold the sidebar (Ctrl/Cmd+B)"}
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-control text-on-surface-muted transition-colors hover:bg-surface-subtle hover:text-on-surface ${sidebarFolded ? "" : "ml-auto"}`}
              >
                {sidebarFolded ? <PanelLeftOpen size={18} aria-hidden /> : <PanelLeftClose size={18} aria-hidden />}
              </button>
            </div>
            <div
              className={`flex items-center gap-2.5 rounded-control bg-surface-subtle py-2 ${sidebarFolded ? "justify-center px-0" : "px-2.5"}`}
              title={sidebarFolded ? ourName : undefined}
            >
              <span
                aria-hidden
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary-container text-on-primary-container"
              >
                <HomeIcon size={13} />
              </span>
              {!sidebarFolded && <p className="t-label min-w-0 break-words leading-tight text-on-surface">{ourName}</p>}
            </div>
            <nav aria-label="Primary" className="flex flex-col gap-1">
              {SIDEBAR_MAIN.map((item) => {
                const Icon = item.icon;
                // A page with its own line under More lights up there only.
                const isActive = active === item.section && !SIDEBAR_MORE.some((m) => m.page === route.page);
                return (
                  <button
                    key={item.label}
                    type="button"
                    aria-current={isActive ? "page" : undefined}
                    aria-label={sidebarFolded ? item.label : undefined}
                    title={sidebarFolded ? item.label : undefined}
                    onClick={() => go(item.route)}
                    className={`relative flex min-h-9 items-center gap-2.5 rounded-control py-2 transition-colors ${sidebarFolded ? "justify-center px-0" : "px-2.5 text-left"} ${
                      isActive
                        ? "t-label bg-primary-container text-on-primary-container"
                        : "t-body text-on-surface-muted hover:bg-surface-subtle hover:text-on-surface"
                    }`}
                  >
                    {/* One icon style for every item, selected or not:
                        outline only. Filling the selected icon turned
                        some glyphs (Transactions) into a solid block. */}
                    <Icon size={19} aria-hidden />
                    {!sidebarFolded && item.label}
                    {!sidebarFolded && item.section === "transactions" && badge}
                    {sidebarFolded && item.section === "transactions" && foldedBadge}
                  </button>
                );
              })}
            </nav>
            <nav aria-label="More" className="flex flex-col gap-1">
              {sidebarFolded ? <p className="sr-only">More</p> : <p className="t-label-sm px-2.5 pb-0.5 text-on-surface-subtle">More</p>}
              {SIDEBAR_MORE.map((item) => {
                const Icon = item.icon;
                const isActive = route.page === item.page;
                return (
                  <button
                    key={item.label}
                    type="button"
                    aria-current={isActive ? "page" : undefined}
                    aria-label={sidebarFolded ? item.label : undefined}
                    title={sidebarFolded ? item.label : undefined}
                    onClick={() => go(item.route)}
                    className={`flex min-h-9 items-center gap-2.5 rounded-control py-2 transition-colors ${sidebarFolded ? "justify-center px-0" : "px-2.5 text-left"} ${
                      isActive
                        ? "t-label bg-primary-container text-on-primary-container"
                        : "t-body text-on-surface-muted hover:bg-surface-subtle hover:text-on-surface"
                    }`}
                  >
                    <Icon size={19} aria-hidden />
                    {!sidebarFolded && item.label}
                  </button>
                );
              })}
            </nav>
          </div>
          <div className="flex flex-col border-t border-outline-variant pt-2">
            <button
              type="button"
              aria-current={active === "settings" ? "page" : undefined}
              aria-label={sidebarFolded ? "Settings" : undefined}
              title={sidebarFolded ? "Settings" : undefined}
              onClick={() => go({ page: "settings" })}
              className={`flex min-h-9 items-center gap-2.5 rounded-control py-2 transition-colors ${sidebarFolded ? "justify-center px-0" : "px-2.5 text-left"} ${
                active === "settings"
                  ? "t-label bg-primary-container text-on-primary-container"
                  : "t-body text-on-surface-muted hover:bg-surface-subtle hover:text-on-surface"
              }`}
            >
              <SettingsIcon size={19} aria-hidden />
              {!sidebarFolded && "Settings"}
            </button>
            {!demo && <SavedSign compact={sidebarFolded} onOpen={() => go({ page: "sheet" })} />}
            {(
              [
                // Settings keeps it for whoever needs it again.
                ...(partner ? [] : ([["Invite your partner", "invite", UserPlus]] as const)),
                ["Tell a friend", "refer", Gift],
              ] as const
            ).map(([label, section, Icon]) => (
              <button
                key={section}
                type="button"
                aria-label={sidebarFolded ? label : undefined}
                title={sidebarFolded ? label : undefined}
                onClick={() => go({ page: "settings", section })}
                className={`t-body flex min-h-9 items-center gap-2.5 rounded-control py-1.5 text-on-surface-muted transition-colors hover:bg-surface-subtle hover:text-on-surface ${sidebarFolded ? "justify-center px-0" : "px-2.5 text-left"}`}
              >
                <Icon size={19} aria-hidden />
                {!sidebarFolded && label}
              </button>
            ))}
            <a
              href={VIDEOS}
              target="_blank"
              rel="noreferrer"
              aria-label={sidebarFolded ? "Watch the video" : undefined}
              title={sidebarFolded ? "Watch the video" : undefined}
              className={`t-body flex min-h-9 items-center gap-2.5 rounded-control py-1.5 text-on-surface-muted transition-colors hover:bg-surface-subtle hover:text-on-surface ${sidebarFolded ? "justify-center px-0" : "px-2.5 text-left"}`}
            >
              <PlayCircle size={19} aria-hidden />
              {!sidebarFolded && "Watch the video"}
            </a>
            <button
              type="button"
              aria-label={sidebarFolded ? "Send feedback" : undefined}
              title={sidebarFolded ? "Send feedback" : undefined}
              onClick={openFeedback}
              className={`t-body flex min-h-9 items-center gap-2.5 rounded-control py-1.5 text-on-surface-muted transition-colors hover:bg-surface-subtle hover:text-on-surface ${sidebarFolded ? "justify-center px-0" : "px-2.5 text-left"}`}
            >
              <MessageSquare size={19} aria-hidden />
              {!sidebarFolded && "Send feedback"}
            </button>
            <a
              href={COMMUNITY.url}
              target="_blank"
              rel="noreferrer"
              aria-label={sidebarFolded ? `${COMMUNITY.name} on Reddit` : undefined}
              title={sidebarFolded ? `${COMMUNITY.name} on Reddit` : undefined}
              className={`t-body flex min-h-9 items-center gap-2.5 rounded-control py-1.5 text-on-surface-muted transition-colors hover:bg-surface-subtle hover:text-on-surface ${sidebarFolded ? "justify-center px-0" : "px-2.5 text-left"}`}
            >
              <MessagesSquare size={19} aria-hidden className="text-[#ff4500]" />
              {!sidebarFolded && COMMUNITY.name}
            </a>
            <label
              className={`flex min-h-9 items-center gap-3 ${sidebarFolded ? "justify-center px-0" : "justify-between px-2.5"}`}
              title={sidebarFolded ? "Hide amounts" : undefined}
            >
              {!sidebarFolded && <span className="t-body text-on-surface-muted">Hide amounts</span>}
              <input
                type="checkbox"
                aria-label="Hide amounts"
                checked={hidden}
                onChange={(e) => setHidden(e.target.checked)}
                className="size-5"
              />
            </label>
          </div>
        </aside>

        <Sheet title="More" open={menuOpen} onClose={() => setMenuOpen(false)}>
          {demo && <p className="t-label mb-2 text-on-surface-muted">Made-up numbers — demo</p>}
          {MORE_LINKS.filter((item) => !(partner && item.label === "Invite your partner")).map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={() => {
                setMenuOpen(false);
                go(item.route);
              }}
              className="flex min-h-14 w-full items-center justify-between gap-3 border-b border-outline-variant text-left"
            >
              <span>
                <span className="t-body-strong block">{item.label}</span>
                <span className="t-body-sm block text-on-surface-muted">{item.hint}</span>
              </span>
              <span aria-hidden className="text-xl text-on-surface-muted">
                ›
              </span>
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              openMessages();
            }}
            className="flex min-h-14 w-full items-center justify-between gap-3 border-b border-outline-variant text-left"
          >
            <span>
              <span className="t-body-strong block">Messages</span>
              <span className="t-body-sm block text-on-surface-muted">News about Nivi, also what you put away</span>
            </span>
            <BellIcon size={19} aria-hidden className="text-on-surface-muted" />
          </button>
          <a
            href={VIDEOS}
            target="_blank"
            rel="noreferrer"
            className="flex min-h-14 w-full items-center justify-between gap-3 border-b border-outline-variant text-left"
          >
            <span>
              <span className="t-body-strong block">Watch the video</span>
              <span className="t-body-sm block text-on-surface-muted">Everything in 4 minutes, on YouTube</span>
            </span>
            <PlayCircle size={19} aria-hidden className="text-on-surface-muted" />
          </a>
          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              openFeedback();
            }}
            className="flex min-h-14 w-full items-center justify-between gap-3 border-b border-outline-variant text-left"
          >
            <span>
              <span className="t-body-strong block">Send feedback</span>
              <span className="t-body-sm block text-on-surface-muted">Something is wrong, or an idea</span>
            </span>
            <MessageSquare size={19} aria-hidden className="text-on-surface-muted" />
          </button>
          <a
            href={COMMUNITY.url}
            target="_blank"
            rel="noreferrer"
            className="flex min-h-14 w-full items-center justify-between gap-3 border-b border-outline-variant text-left"
          >
            <span>
              <span className="t-body-strong block">{COMMUNITY.name}</span>
              <span className="t-body-sm block text-on-surface-muted">News, questions and ideas on Reddit</span>
            </span>
            <MessagesSquare size={19} aria-hidden className="text-[#ff4500]" />
          </a>
          <label className="flex min-h-14 items-center justify-between gap-3">
            <span>
              <span className="t-body-strong block">Hide amounts</span>
              <span className="t-body-sm block text-on-surface-muted">Show dots instead of numbers, everywhere in the app</span>
            </span>
            <input
              type="checkbox"
              aria-label="Hide amounts"
              checked={hidden}
              onChange={(e) => setHidden(e.target.checked)}
              className="size-6 shrink-0"
            />
          </label>
          {!demo && (
            <div className="-mx-2.5 border-t border-outline-variant pt-2">
              <SavedSign
                onOpen={() => {
                  setMenuOpen(false);
                  go({ page: "sheet" });
                }}
              />
            </div>
          )}
          {/* Room at the end of the menu (C53): the sheet's own safe-area
              padding reads 0 where the host draws its bar over the page,
              so without this the last item can sit underneath it. */}
          <div aria-hidden className="h-16" />
        </Sheet>

        <FeedbackBox />
        <MessageList />
        {/* C125: a swipe never loses typed text — with unsaved
            changes it asks first, and nothing is saved or deleted
            by the swipe itself either way. */}
        <Sheet title="Leave without saving?" open={leavePrompt !== null} onClose={() => setLeavePrompt(null)}>
          <p className="t-body text-on-surface-muted">
            You have changes that haven&apos;t been saved. Leaving this page will lose what you typed.
          </p>
          <div className="mt-5 flex flex-col gap-2.5">
            <button
              type="button"
              className="t-label inline-flex min-h-11 w-full items-center justify-center rounded-control bg-primary px-4 py-2 text-white"
              onClick={() => setLeavePrompt(null)}
            >
              Stay on this page
            </button>
            <button
              type="button"
              className="t-label inline-flex min-h-11 w-full items-center justify-center rounded-control border border-outline-variant bg-surface px-4 py-2 text-on-surface"
              onClick={() => {
                const p = leavePrompt;
                setLeavePrompt(null);
                p?.run();
              }}
            >
              Leave without saving
            </button>
          </div>
        </Sheet>
      </div>
    </HideContext>
  );
}
