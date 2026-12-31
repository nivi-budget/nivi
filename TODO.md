# To do

The one list of open work. Order can change. IDs point to [SPEC.md](docs/SPEC.md) and
[REVIEW.md](docs/REVIEW.md). A finished line is ticked in the pull request that does it.

## Moving to nivi-budget (V14)

- [x] The new address in the app, the guides and the forms; the publishing tool; the page with the videos
- [x] The owner: Claude's GitHub app gets access to the organization; Muse's connection too if its card says so
- [x] The public repository: description, and the branch `notices` with today's messages
- [ ] The owner, in its settings: topics, private vulnerability reporting, the rulesets for `main` and `notices`
- [x] Muse builds this `main` as a test copy, then 1.0.0-alpha.4 and `publish.py`
- [x] Both videos again with the new line, up to Muse's plan; then VIDEOS.md, README and YouTube's texts
- [ ] A whole clean install of 1.0.0-alpha.4 from the new line: so far only up to Muse's plan
- [ ] The owner: the live budget to the new version, then decide what happens to the workshop (keep, private) and the old videos

## The road to 1.0.0

One step at a time, in this order. The lists below hold the detail.

1. [x] Clean install of the newest try-out in Muse: alpha.3, 11 minutes, one tap, nothing repaired by hand (M158); an update of an older copy took 4 (M159)
2. [ ] The list by hand on that code (`tests/ui/by-hand.csv`): Muse does what it can, the owner gets one short list of the rest
3. [ ] A real partner joins with her own Google account
4. [ ] Faults from steps 1 to 3 repaired on `main`, and test copies updated from it. Only when the owner calls the tests settled: one try-out, and step 1 again
5. [ ] The owner says so: 1.0.0, then `stable` becomes the default branch
6. [ ] The owner's own budget moves to 1.0.0, after a rehearsal on a private copy (list 2)
7. [ ] For others: trademark and code comparison

Public before 1.0.0, as an early version (the owner, 2026-12-29). First comes the new `1.0.0-alpha.1`; the try-outs before
it are deleted, and what these lists say about alpha.1 to alpha.3 is about those.

- [x] Clean install of the new `1.0.0-alpha.1` from the public repository: built and checked, 191 files, one tap for the packages, nothing repaired by hand. It took a yes to a security warning (V13)
- [x] `1.0.0-alpha.2` with the smaller download, the feedback check and categories for statements. It didn't build in Muse (#73)
- [x] Clean install of `1.0.0-alpha.3` from the one line, in a new side chat: built, set up, payslips and a statement of 78 lines by chat. Three approvals: the plan, three packages, web access once the budget opens. 57 of 78 lines got a category by themselves. The video shows this one
- [ ] A deposit from the employer of a paycheck in the budget ("Garden Center Payroll") files itself as a paycheck; today it waits in Review
- [ ] When a Space is shared, Muse may mend its code by itself. An update then finds changed files and stops. With U60 in the release, look whether it still wants to
- [x] Muse's security check no longer warns about the download: alpha.2, the smaller one, went through without a question (V13)

## 1. Now: ready for the first build

- [x] Security fixes, one code for demo and real, clearer first run (#8)
- [x] Bank feed inside the app, with pending purchases and rules (A7, A9, T6, Z1 to Z5)
- [x] Currencies right on the server too; reports as Excel and PDF (5.6, N4)
- [x] First build of the test copy: opens, saves an account and a purchase to the sheet
- [x] The bank connection: an app may use it; one bank that wants a new sign-in no longer stops the others
- [x] Lint and format checks before a merge
- [x] Second build of the test copy, Dec 27: simpler screens, accounts from statements, downloads, restore, suggestions from Muse and the smaller extras
- [ ] Still to test on it: setup time, the
      largest file, PDF reading, and whether a download arrives on a phone, and if not, whether share or copy works there (N4, N6). All answers go into one list, fixed together, one more build
- [ ] Muse chat works the app through its actions, with a photo of a statement (M1 to M3, S5)
- [ ] Daily message (U8)
- [x] Change history, goal moves, account notes, planned against spent, saved sign, rules from a sentence (B13, G4, A8, N5, U10, R8)
- [ ] Muse suggests how to file purchases: built; try the daily look for real, with its cost in tokens (M8 to M11)

## 2. Then: the owner's live budget

- [ ] Rehearsal on a private copy of the real sheet
- [ ] Net worth and every month's totals the same before and after; only the exchange
      rate may explain a difference
- [x] A backup of the sheet and the app (M118)
- [x] The old bank jobs are paused (2026-12-27, M124); the app asks the bank when it is opened
- [ ] A scheduled job for the live budget that calls `syncBank`, when the owner says so
- [x] The owner approves the new category names
- [ ] Updated on 2026-12-27 at the owner's word (M118); watch it for a week
- [ ] The partner's copy

## 3. Then: for other people

- [x] About page, version and build, list of releases (V1, V6; plan in docs/RELEASES.md)
- [x] `main` without versions, a branch for each release, hotfixes (V6, V8)
- [x] Developer guide, AGENTS.md, checks before commit and push
- [x] The clean install of 1.0.0-alpha.3 from its tag into a new copy, without a repair by hand
- [x] The first alpha installed in Muse and walked through; its faults are Y39 to Y44
- [x] One list of countries, one template for Europe, statements and payslips in six more languages (U1, S1, S4)
- [x] Currencies in one alphabetical list (U31)
- [ ] Try it with real statements and payslips from Germany, France and Spain; the test files are made up
- [x] A video for people outside the United States: India and Germany, with files instead of a bank connection
- [x] The fonts are in the repository with their licences; a new copy gets them with the other files
- [x] Test guide, checks that a change brings its tests, UI suite with checklist and score (docs/TESTING.md)
- [ ] Do the list by hand in Muse (`tests/ui/by-hand.csv`) on the copy that becomes 1.0.0
- [ ] More unit tests where the floor is low: `rules.ts`, `ruledata.ts`, `say.ts`, `swipe.ts`; and the action `answerStalePending`
- [x] Only releases can be installed; the branch `stable` (V12)
- [x] Every form and page walked through as a task, first round (E1 to E16)
- [x] Example plans for India, the United States and Europe at setup, with listed items (U32 to U34)
- [ ] Look at the example plans with somebody who lives in India and somebody in Europe: do the categories and amounts ring true?
- [x] Second round, pages and forms on a phone: categories, new sheet, chips, daily message (E17 to E19, E22 to E24)
- [x] Deep review before 1.0.0: random changes on a failing sheet, every page at every width, every button, the new year, 20,000 purchases, three time zones (E38 to E51); the first three are tests from now on
- [ ] The same tasks once on Nivi Alpha in Muse
- [x] Payslips: a file with many of them, two tables side by side; made-up files for the United States and India (I10)
- [ ] Payslips: say when a page's pay date can't be read, and a made-up file whose second page repeats "Net Pay" (Muse, #38)
- [x] Year view: full width and height, rows that say something, percentages in the month view, names of other income
- [x] Statements over several months: made-up files in the layout of HDFC, ICICI, SBI, Chase, Bank of America, Wells Fargo, Deutsche Bank, Sparkasse, ING; "Add all N?" with yes chosen; register the account
- [x] Net worth by account and year, with the change in money and percent
- [ ] Net worth by account and year in the downloads too
- [x] A ready-made goal: house down payment in five years, by country
- [ ] The chat sets other income with an action of its own, not through the setting (I9, M1)
- [x] Cash: paying with it, taking it out, counting it (K1 to K7)
- [ ] Cash taken out in another currency, on a trip (K8)
- [ ] Nivi Alpha updated from `main`, and the tests run there
- [x] Try-out release 1.0.0-alpha.1
- [x] Try-out release 1.0.0-alpha.2
- [x] Try-out release 1.0.0-alpha.3, with an installer that takes a copy built before
- [ ] Install it as a separate test copy, and do the list by hand on it
- [ ] The first release, 1.0.0, when the owner says so
- [x] Install script with a way back, tried on the test copy: 8 minutes, of which the build is 3 (V3)
- [x] Update button (copy and paste), two channels (V2, V3, V7)
- [ ] One tap without the chat, as a choice (V3)
- [ ] What happens to changes people made to their own copy
- [x] The one-line install (V11, M12), tried in the owner's Muse as a new budget with made-up data; the chat did all it should
- [x] End to end on this computer, wide and phone: new budget, two people's pay, accounts, bank, purchases, budget, goal, every page and report, a partner joining
- [x] The same in Muse: page, look and hidden amounts stay, chat changes, no failed save
- [ ] A real partner joining
- [ ] The one-line install by somebody new
- [x] Install guide in the README (V4)
- [x] The videos: a tutorial of 4 minutes with chapters and an intro of 38 seconds on YouTube, linked in the app and the README (V4, U9, U62)
- [ ] A review of security and architecture by others
- [x] A new repository without the old history (X5)
- [ ] The name Nivi Budget and the logo: before the first release, look in the trademark registers of the United States and India
- [ ] Compare the code with public code by a tool made for it, before it is public

## 4. Later

- [ ] On hold, set aside by the owner on 2026-12-27; ask him before starting: count daily and monthly use, with consent (V5, V9, V10). First ask Muse whether a Space can prove to an outside address that a request came from it. When it is built, SECURITY.md ("There is no tracking") and the sentence in Settings change in the same pull request
- [ ] When the repository is public: the owner locks `notices` (docs/MESSAGES.md) and `main`
- [ ] Feedback (U29): the form is made and its lines stand in `messages.json` on `notices`; one real try from the app on Muse, then look in the sheet
- [ ] One lasting side chat for the budget, if Muse has links to them (M7)
- [ ] Rates for currencies Frankfurter doesn't have (AED, for example). Until then by hand
- [ ] Changing the main currency: money moved between categories keeps its old number
- [ ] Take an account back from the bank to by hand: joining has no way back yet (A10)
- [ ] A changed paycheck scales its 401(k) and other saving lines too: $50 more for Wi-Fi moves a $400 line by $7.69. Asked of the owner: an extra on every, the first or the last paycheck of a month, which doesn't touch those lines (I5)
- [ ] Which accounts may hold goal money; join a hand-added holding to a bank account (G6)
- [ ] More countries, a year from April to March, other languages (C109)
- [ ] An outside connector (MCP) on the same actions, for other assistants
- [ ] Split `actions.ts` by topic
- [ ] Invite a partner from one Muse to the other, without a message to copy, if Muse can do that (U44)
- [ ] Send only what changed instead of every purchase at each reading: 11 MB for 20,000 of them (E51)
- [ ] Before the sheet's format ever goes from 3 to 4: a step that brings an older sheet up to date (new tabs and columns, a backup first), tried on a made-up sheet. Today the app only refuses to write to a sheet newer than itself (the owner, 2026-12-29: not needed for 1.0.0)

## Waiting for the owner

- [x] Make this repository private
- [x] Approve the category list
- [ ] Making the repository public. Before: decide about the history (his e-mail address stands in the commits, and the chats of Claude and Muse in the pull requests). Right after: a rule for `main` (pull request, both checks, no force push), "Private vulnerability reporting" (SECURITY.md points to it), approval for the first run of outside contributors
- [ ] When the platform's own `zod` is 4.6.6 or newer, raise ours to the same (E59)
- [ ] Delete the merged branches on GitHub: Actions, "Delete merged branches", Run (the owner). New ones go after their merge
