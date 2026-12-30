# Security and privacy

**Where data lives.** In the owner's Google Sheet and in the app's own database
inside the owner's Muse. Nothing is sent to the authors of this project. There
is no tracking. A browser that keeps storage also holds the last copy it showed, for when the
network fails; "Disconnect and delete my data" removes it.

**What leaves the app.** Google Sheets calls, and exchange-rate requests that
carry two currency codes and a date, never an amount.
Once a day the app reads two public files of this repository, the list of versions and the messages for
Home (on a branch of their own that only the owner changes); reading them says nothing about anybody. Feedback goes to the makers' Google Form only when somebody
presses Send, with the text they typed and the version of the app.

**Who can use it.** Every read of budget data and every change needs a signed-in
person the space is shared with. Someone with view access cannot change
anything. Muse acts for the person whose Muse it is: a run on a schedule was
presented as that person when tested (2026-12-27), and a live chat should be too. So a scheduled run made in your Muse can do
what you can do in the app; make only runs that you know. Calls without an identity can only trigger a refresh or ask how many things
need a look; they get counts and times, never names or amounts. Looking for suggestions needs
the same signed-in person as every other change, and works only after that person said yes in Help from Muse. The
household's Muse can then read recent purchases (shop, day, amount, category), the category names and earlier
answers, and leave suggestions. Turned off, both actions refuse everybody. Connecting a sheet
needs a signed-in person from the very first time.

**Text is only text.** Shop names, notes and statement lines are written to the
sheet as plain values, never as formulas, and are never treated as instructions.

**Never in this repository:** real transactions, balances, pay, names, account
numbers, sheet ids, links, keys or tokens. `tools/check_private.py` runs on every
pull request and stops the common ones.

**Found a problem?** Please do not open a public issue with the details. Use
"Report a vulnerability" on the repository's Security tab. The newest release is the one that gets
fixes. Never send a real statement, amounts, names or a link to your sheet, not even there.
