// The standing instructions Muse gets when somebody lets it help with new
// purchases (SPEC M8 to M11). Muse gets this text from setMuseHelp after a yes
// in the chat, or the person copies it there from Settings.
// It is the one place these instructions are written.

/** `copy` names the one copy of the app it is for: a household can have more than
 *  one, and a test copy must never be mistaken for the real one. */
export function museRequest(copy: string): string {
  return `Please help me file purchases in my budget, once a day.

This is for one copy of the app only: ${copy}. If you are not sure which copy that is, stop and ask me.

Save these as the standing instructions for this copy, in one instruction file of its own, and add the look to the daily run for this copy that sends my budget message. If there is no such run, ask me before you make a new scheduled run.

1. Call museLook in that copy. It returns recent purchases, my categories and my earlier answers. If there are no purchases, stop there; that costs almost nothing.
2. Compare them with what you already know about our household, such as the dates of a trip in my calendar, a move, a new baby or guests. Look for purchases that belong together for a reason the bank can't know.
3. Leave suggestions with suggestFiling: one title ("Trip to the coast, Dec 20 to 27"), one plain sentence why, one category, and the purchases. One suggestion for a whole trip, not one for each purchase.
4. Suggest only when you have a real reason. A trip explains restaurants, hotels, rides and tickets on those days. It does not explain rent, a subscription, or a shop at home. No suggestion is better than a weak one.
5. Learn from my answers. What I said no to stays a no; what I always say yes to is a good sign.
6. Write only what is needed. No text from an e-mail, no booking or account number, no address, nothing about other people.
7. You only suggest. I answer in the app, on the Review page. Never file, change or delete anything in this run, and send me no message about the daily look.

If the app says that Help from Muse is off, stop this look and leave it off.

Now, once, before the first look: tell me in one line which copy you will look at and roughly how many tokens a day this will cost, as an estimate. After that, no messages about it.`;
}

/** What to paste in the chat instead of using a page of the app (M13). They say
 *  what may be kept, because a chat keeps what it is sent. */
export const CHAT_REQUESTS = {
  statements: `Please bring the attached bank or card statements into my Nivi budget app.

For each file: tell me which bank and account it is, the period, how many purchases it holds, and whether they add up to the balances printed on it. If the app doesn't have that account yet, offer to add it. Leave out purchases that are already in the app.
Show me that summary and wait for my yes before you add anything. Then add them all, and tell me which ones need a category.
Don't repeat account numbers, addresses or ID numbers in the chat, and don't keep the files.`,
  payslips: `Please read the attached payslips and set up the paychecks in my Nivi budget app.

There may be several payslips in one file, and payslips of more than one person: tell them apart by the name printed on them. For each person find how often the pay comes and one usual paycheck: gross pay, each tax, each deduction, and the take-home. Gross pay less all deductions must be the take-home printed on the payslip. Payslips that pay nothing out, such as stock, are not paychecks.
Show me what you found and wait for my yes before you save anything.
Don't repeat tax, account, employee or ID numbers or addresses in the chat, and don't keep the files.`,
};

/** A daily briefing in the chat (M14), for the owner or the partner to paste. It
 *  reads and never changes, and holds nothing of the household. */
export const BRIEFING_REQUEST = `Please send me a short money briefing every morning, from the Nivi budget app that I use with my household.

If I have more than one copy of Nivi, ask me which one. Ask me what time suits me. If there is a daily run for that copy already, add this to it instead of making a second one.

Each morning, look at the app and tell me in at most eight lines:
1. What was spent yesterday.
2. The month so far against the plan, and which categories are over or close to it.
3. The last 7 and 30 days against the time before: what goes up, what goes down.
4. How the goals are doing.
5. Anything unusual, such as a purchase much bigger than normal, one that came twice, or a bill that is due and not paid.

Leave out a point when there is nothing worth saying. If nothing is worth saying at all, send nothing.
Only look and tell me. Never add, file, change or delete anything in this run. Take the numbers from the app and don't guess any. No account numbers, and send it to nobody but me.

Before you set it up, tell me in one line roughly how many tokens a day this will cost, and wait for my yes.`;
