// What a household owns stays out of sight on Accounts and in the net worth
// report until somebody asks for it (SPEC U58): a budget may be seen by whoever
// looks over a shoulder, this not. "Hide amounts" is another matter and hides all.
import { Eye, EyeOff } from "lucide-react";
import { useSyncExternalStore } from "react";
import { formatMoney, formatMoneyCcy } from "./money";
import { Button } from "./ui";

let shown = false;
const heard = new Set<() => void>();
/** Shown on both pages at once, until the app is opened again or Home is. */
export function showWorth(v: boolean): void {
  if (shown === v) return;
  shown = v;
  for (const f of heard) f();
}
const listen = (f: () => void) => {
  heard.add(f);
  return () => heard.delete(f);
};

const DOTS = "••••";
const dots = {
  formatMoney: ((..._: Parameters<typeof formatMoney>) => DOTS) as typeof formatMoney,
  formatMoneyCcy: ((..._: Parameters<typeof formatMoneyCcy>) => DOTS) as typeof formatMoneyCcy,
};
const plain = { formatMoney, formatMoneyCcy };

/** The two ways to write an amount, for the pages of what is owned. A component
 *  there takes them from here and never from money.ts. */
export const useWorthMoney = () => (useSyncExternalStore(listen, () => shown) ? plain : dots);

export function WorthEye() {
  const on = useSyncExternalStore(listen, () => shown);
  return (
    <Button aria-pressed={on} onClick={() => showWorth(!on)}>
      {on ? <EyeOff size={17} aria-hidden /> : <Eye size={17} aria-hidden />}
      <span>
        {on ? "Hide" : "Show"}
        <span className="max-[499px]:sr-only"> amounts{on ? " here" : ""}</span>
      </span>
    </Button>
  );
}
