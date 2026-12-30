import { REPOSITORY } from "./build";

/** What a person says to their own Muse to share the app itself. */
export const SHARE_REQUEST =
  "Please share my Nivi budget Space with my partner, so that we can both see it and change things. Ask me who it is first, and share it with nobody else.";

/** What goes to the partner once both doors are open. They install nothing. */
export const JOIN_TEXT =
  "I've shared our budget with you in Muse. It's called Nivi. Open it there, from what is shared with you. There is nothing to install, and we both see and change the same budget.";

/** For anybody: what Nivi is and how to get it. Nothing of this household. */
export const REFER_TEXT = `I use Nivi for my budget. It runs inside Muse, it's free, and everything stays in your own private Google Sheet.

See it first: ${REPOSITORY}

To try it, paste this into your Muse chat:
Install ${REPOSITORY}`;

/** "Garden Street family" is shown as "Garden Street family budget"; without a name it is the household's. */
export function budgetName(name: string | undefined): string {
  const said = (name ?? "").trim().replace(/\s+/g, " ");
  if (said === "") return "Household budget";
  return /\bbudget$/i.test(said) ? said : `${said} budget`;
}
