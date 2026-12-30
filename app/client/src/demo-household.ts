// Which made-up household the demo shows (C108, demo only).
//
// The demo has two households: the US one (Alex and Sam, as always,
// plus its one rupee account) and an India one (Ravi, main currency
// INR, one monthly paycheck, US dollars as the second currency) at a
// fixed demo rate of 90. The switch lives in the shell, in demo mode
// only; the choice is kept on this device like the demo as-of date,
// and every data fetch passes it to getData, whose demo branch builds
// the matching household. A real budget never reads this — outside
// the demo the value is ignored.

import { keepGet, keepSet } from "./keep";

export type DemoHousehold = "us" | "india";

const KEY = "budget-demo-household";

export function readDemoHousehold(): DemoHousehold {
  return keepGet(KEY) === "india" ? "india" : "us";
}

export function writeDemoHousehold(h: DemoHousehold): void {
  keepSet(KEY, h);
}
