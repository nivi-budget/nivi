# Product specification

This is the reference for what Nivi Budget (Nivi for short) does. **A request that is only in a chat does
not exist.** Every new idea or change is written here first, then built. How it is built
is in [ARCHITECTURE.md](ARCHITECTURE.md), why it was chosen in
[DECISIONS.md](DECISIONS.md), and what is open in [TODO.md](../TODO.md).

Status: ✅ built and tested on made-up data · 🔨 being built · ⬜ planned. Nothing here
is on the owner's live budget yet unless TODO.md says so. Example amounts are made up.

## 1. Purpose

A household should be able to answer four questions without a spreadsheet and without a
subscription: Can we afford this now? Where did the money go? What is the plan for the
year? Are we getting anywhere?

**Principles**

1. The person owns the data: one Google Sheet in their own Drive.
2. Nobody has to open that sheet. Every job has a screen.
3. A tap answers at once and can be undone.
4. Never guess with money. If a rate, a balance or a match is missing, say so.
5. Every total is worked out in one place and is the same on every page.
6. Plain words. No jargon that needs a glossary.

**Not in the plan:** moving real money, tax or investment advice, a business ledger.

## 2. People

| Person | Needs |
| --- | --- |
| Owner | Everything, including setup, connections and backup |
| Partner | Own copy or shared space, the same sheet; sees who changed what |
| Someone with view access | Reads, changes nothing |
| New household, any country | First run without help, no amounts filled in for them |

## 3. Words used

| Word | Meaning |
| --- | --- |
| Type | How a category is planned: Everyday, Monthly bills, Non-Monthly/Annual, Saving |
| Group | What a category is about: Housing, Food, Kids |
| Item | A named line inside a category, such as Netflix in Subscriptions |
| Everything else | A category's amount minus its items; worked out, never stored |
| Left to assign | Planned income minus everything planned |
| Set aside | Money kept each month for a yearly cost |
| From paychecks | 401(k), Roth, HSA and similar, counted as income and as saving |
| Recurring | A charge that comes back on a schedule, whatever its category |

## 4. Features

### 4.1 Home

| ID | Feature | Status |
| --- | --- | --- |
| H1 | Left for everyday spending, with a daily amount and the pace of the month | ✅ |
| H2 | Money promised to automatic charges is held back until paid | ✅ |
| H3 | Warnings with a fix, such as "Restaurants is over: cover from Groceries" | ✅ |
| H4 | Net worth line, goals, what is coming up, recent purchases | ✅ |
| H5 | Notice of an extra paycheck that is coming | ✅ |
| H6 | Notices at the top of Home, in the one panel of U24. Problems: whatever makes the numbers wrong or old, each with its fix. A bank that wants a sign-in, new bank accounts, changes that didn't reach the sheet, a missing exchange rate, a sheet open to anyone. A row goes away when it is solved. Notes: short information Muse or the app puts there for some days, at most five, dismissed with a tap | ✅ |

### 4.2 Budget

| ID | Feature | Status |
| --- | --- | --- |
| B1 | Month: planned, spent, left for each category; edit the amount in its row | ✅ |
| B2 | A change applies to this month, or this month and later; past months stay | ✅ |
| B3 | Year: twelve months in one grid, where every amount can be typed (P1 to P7) | ✅ |
| B4 | Percentages beside the money in the month: each budget as a share of income, spending as a share used. The year shows money only | ✅ |
| B5 | View by Group, which is where it starts, or by Type; the switch is always in sight. Both give the same total | ✅ |
| B6 | Items inside a category. A new one has a field for its name, one for its amount and one for how often, monthly or yearly with its month; nothing is guessed from a sentence. The amount of an item is changed in its row, in the page's currency and for the time the column is about; its name opens the rest. The same on the Budget page, in the year's view and on the category's page | ✅ |
| B7 | Yearly costs entered by year or by month, with a due month and money set aside | ✅ |
| B8 | An item can be charged automatically on a schedule, beside one-off items (Fitness: Yoga monthly, a race once) | ✅ |
| B9 | Rollover for a category; cover an overspent one from another | ✅ |
| B10 | Spending in a category without a budget is shown, never hidden | ✅ |
| B11 | Close a month: a check, then unused money is moved or kept; bills not paid yet are left alone | ✅ |
| B12 | A page for each category: history, average, usual amount | ✅ |
| B13 | Changes to this budget, on the category's page: from what to what, from which month, who and when, with money moved between categories in the same list. An undone change stays, crossed out. After a rename the list starts again | ✅ |
| B14 | An amount in the year's view is for that month only or up to December, as in the month's view. The choice stands beside the box. It starts with "up to December" when the later months are the same or empty, and with "only" once somebody planned them differently | ✅ |
| B15 | In a category planned by the year, a listed item belongs to the whole year: added, changed or deleted in any month, it counts with its full amount | ✅ |
| B16 | A category that is over has "Cover it" on the Budget page and on its own page. The form shows what each place has left, money without a place first, and fills in the first ones. Less than the whole gap is allowed, and the form says what stays over. One change, one Undo | ✅ |
| B17 | A month's amount changed by a move says so under the amount ("+$20 moved"). Tapping it shows the amount before and after and each move | ✅ |
| B18 | "Money moved this month" beside the budget lists every move from and to, who and when, with Undo. Moves saved in one step are undone in one step: the button says "Undo both", and names the ones that don't show in the list. An undone move leaves the list; the category's own page keeps it, crossed out | ✅ |
| B19 | An overspent category in Close a month has "Cover it" too, with the same form (B16) | ✅ |
| B20 | The plan is kept in the household's currency. Changing that currency takes the plan along, at the rate of the day and with one Undo: categories, months, items, moves and the history. A plan left in the old currency says so on the Budget page, with one button to change it or to keep it. Every new amount starts in the household's currency; a category or an item can still have another one, chosen by hand | ✅ |

### 4.3 Planner

| ID | Feature | Status |
| --- | --- | --- |
| P1 | The whole year as a grid, 3, 6 or 12 months: type, Tab, Enter, sums such as =120*3, copy, fill, undo | ✅ |
| P2 | Percent of income or of take-home beside each amount; type 10% to set one | ✅ |
| P3 | Income tab: each paycheck a column, with gross, taxes, saving and take-home | ✅ |
| P4 | Money saved from paychecks sits under Retirement and counts once | ✅ |
| P5 | An extra paycheck that isn't in the total has its own row | ✅ |
| P6 | Plan, spent or both; notes on a cell; copy a year to the next | ✅ |
| P7 | Targets, such as retirement as a percent of income | ✅ |
| P8 | The share of take-home stands under each amount from the start. Income instead, or none, is a choice that stays | ✅ |
| P9 | Items of a category can be added and changed in the year's view | ✅ |
| P10 | On a big screen the year's table fills its card in width and ends with the screen. "Take-home" shows only where it differs from income, "From paychecks" only where there is something in it. A month without income has no shares, and the page says so; the month's page asks for income in the same place | ✅ |
| P11 | What is done in one go is saved in one go and undone in one go: a pasted block, an amount filled to the right, a year copied to the next. An amount planned by the year is one amount for every year: copying a year leaves it as it is, and only its year total changes it | ✅ |

### 4.4 Income

| ID | Feature | Status |
| --- | --- | --- |
| I1 | Pay every week, every 2 weeks, twice a month or monthly, from a real payday | ✅ |
| I2 | A third paycheck is **kept separate** or **evened out** over the year; chosen per person in Paycheck setup | ✅ |
| I3 | A paycheck is a list of lines (name, amount, who pays, how it counts), with templates for the US and India | ✅ |
| I4 | 401(k), Roth, HSA and employer HSA count as income and as saving. Taxes and insurance do not | ✅ |
| I5 | One paycheck, or this one and later ones, can be changed | ✅ |
| I6 | Deposits are matched to paydays; other income: card points, stock sold, refunds | ✅ |
| I7 | Vested stock that isn't paid in cash is never income; it counts when sold and received | ✅ |
| I8 | Other income counts in its month everywhere, with or without a paycheck: rent received, stock sold, a gift | ✅ |
| I9 | It is typed for one month or for all that follow in that year; what comes once (stock sold, a gift) starts as one month. Own rows can be added and removed. Copying a year takes along what repeats | ✅ |
| I10 | Payslips as PDF, several files at once, many in one file, of one person or of two: each page is read by itself, told apart by the printed name, and called right only when gross pay less what is taken off is the printed pay. One usual paycheck becomes the form, with how often it comes; it is the newest that has every usual line. Paychecks of this year that differ keep their own amount. Payslips that pay nothing out are left out. No paycheck has to be set up first. Layouts tested: big US payroll programs with two tables side by side, and Indian monthly payslips. Others go the older way, line by line | ✅ |
| I11 | Rental income is a row of other income from the start and repeats. Every row can have another name, and its amounts stay; every row can be removed | ✅ |

### 4.5 Transactions

| ID | Feature | Status |
| --- | --- | --- |
| T1 | Search and filters over a month, all months or a range | ✅ |
| T2 | Change the category in the row; split, note, labels, exclude, link to a goal | ✅ |
| T3 | Review: the few purchases that need an answer, with a best guess | ✅ |
| T4 | Shop page: history, average, usual category | ✅ |
| T5 | Transfers and card payments are paired and don't count as spending | ✅ |
| T8 | A change made in the chat leaves the open app on the page it was on. Each person's page, look, hidden amounts, folded groups and chosen views come back when the app opens again, on every device | ✅ |
| T6 | A pending purchase and its final version count once; one the bank takes back goes away | ✅ |
| T7 | One purchase can be deleted, in the app and in the chat, with Undo. The row stays in the sheet, marked deleted, so the bank can't bring it back. A split purchase is put back together first; one side of a transfer can't be deleted | ✅ |
| T9 | Adding by hand is one form with three sides: a purchase, money in, cash from an ATM. Shop or merchant, amount, category, account, date and an optional note. A shop that is known brings its usual category | ✅ |
| T10 | A form starts with a sensible account: for a purchase where most was bought in the last three months, else checking, else a card; for a goal, savings. Never the 401(k) because it comes first in the alphabet | ✅ |

#### Cash

Money in a wallet has no bank behind it. Two ways, and each amount counts once:

- **With a Cash account:** cash from a machine moves from the bank account into Cash and is
  not spending. What is bought with it is.
- **Without one:** the whole withdrawal counts as spent, under "Cash withdrawn".

| ID | Feature | Status |
| --- | --- | --- |
| K1 | A purchase can be paid with Cash. The first one makes the Cash account by itself, not counted yet, so it shows no balance and stays out of net worth until somebody counts it | ✅ |
| K2 | "Add" has a second side, "Cash from an ATM": how much, when, out of which account. Without a Cash account one tick decides: keep track of cash (makes the account), or count it all as spent | ✅ |
| K3 | A Cash account's balance is worked out: the last count, less purchases paid with it, plus cash taken out. A change, a deletion or Undo moves it by itself, on the screen and in the chat. A bank account without a feed goes down by what is taken out of it, so net worth stays the same | ✅ |
| K4 | The category "ATM withdrawal" is a transfer. Whatever gets it (by hand, a rule, the bank, a statement, one part of a split purchase as cash back) goes into the Cash account of the same currency, the same person's first. A minus amount is cash paid in | ✅ |
| K5 | "Count your cash" sets the balance. When some is missing, one tick adds it as spent, and Review asks what for | ✅ |
| K6 | Withdrawals from the bank and from statements are recognized, in the seven languages of S1 too, and filed by K4 or as spent. A machine's fee stays a fee | ✅ |
| K7 | Cash never counts as an account that stopped updating, and the forecast doesn't take it for the account bills are paid from | ✅ |
| K8 | Cash taken out in another currency than the account's | later |
| K9 | An amount planned in another currency, for a month before the first exchange rate, uses that first rate, so that a plan never stands at zero. What was spent or held in that month is left out of the totals and marked, as before | ✅ |

### 4.6 Rules

| ID | Feature | Status |
| --- | --- | --- |
| R1 | When all or any of: shop, bank text, amount, direction, account, other account, day, weekday, month, category, group, label, person | ✅ |
| R2 | Then any of: category, rename, labels, note, split by percent or amount, transfer, goal, income, recurring charge, exclude, mark reviewed, always ask | ✅ |
| R3 | See what would change before saving; apply to past purchases or only new ones | ✅ |
| R4 | The upper rule wins. What a person set by hand is never overwritten | ✅ |
| R5 | Rules file new bank purchases as they arrive | ✅ |
| R6 | A rule pointing at something that is gone is paused and named | ✅ |
| R7 | The app learns a shop when the bank is asked for news: at least two purchases that a person or a rule filed, 60% or more alike. It is counting, no AI. Rules come first, then what was learned, then the bank's own guess. What was learned can be seen, changed, forgotten or made a rule, and is never changed by the app afterwards. A yes to a suggestion from Muse teaches nothing: a meal on a trip says nothing about the restaurant | ✅ |
| R8 | A rule written as a sentence, or spoken with the keyboard's microphone: shops, amounts, days, months, account, person, then category, label, new name, transfer, leave out or ask. Read on the device with plain matching, no AI. The form opens filled in with what would change, and names every word it could not use | ✅ |

### 4.7 Recurring

| ID | Feature | Status |
| --- | --- | --- |
| C1 | Charges found in the spending are proposed; nothing becomes recurring without a yes | ✅ |
| C2 | Weekly, every 2 weeks, twice a month, monthly, every 3 or 6 months, yearly, every N weeks or months; an end date | ✅ |
| C3 | Coming up, paid, once a year, and a calendar | ✅ |
| C4 | Which paycheck covers which charges, and whether checking covers them | ✅ |

### 4.8 Net worth: accounts, things you own, money you owe

The page was called Accounts until 2026-12-27. "Account" now means a bank, card, investment
or retirement account; a home, a car and a loan are not accounts. The tab in the Google
Sheet and the names in the code stay as they were.

| ID | Feature | Status |
| --- | --- | --- |
| A1 | Bank, card, investment, retirement and loan accounts, from the bank feed or by hand | ✅ |
| A2 | An account with only a balance, no purchases (an account in India, for example) | ✅ |
| A3 | Things owned: house, car, gold and others, with dated values | ✅ |
| A4 | A loan linked to the thing it paid for counts once | ✅ |
| A5 | Update many values at once; add an older value without changing today | ✅ |
| A6 | Each account has a country, a currency and an owner | ✅ |
| A7 | Accounts of a connected bank: each new one is added, joined to one kept by hand, or left out. Nothing counts before that. The banks belong to the person's Muse, so a budget asks them only when it holds a bank account or somebody asked for them in it | ✅ |
| A10 | A new bank account asks "What is it?": an account added by hand, or a new one. The likely account is chosen already, with the reason: the same last 4 digits, else the same balance, else a similar name, each only within what can be the same (same currency, no other digits). Two that fit equally well: no suggestion. Before joining, a form shows both balances and says what changes. An account by hand offers the same on its own page | ✅ |
| A11 | Every account says where it comes from: from your bank or by hand. Its page adds when the bank last answered or when it was last updated by hand, when it was added and when it was joined, and who gave each balance of its history. The Accounts page can show only one kind; net worth always counts all | ✅ |
| A9 | New purchases and balances when the app opens, on Refresh, and on a schedule | ✅ |
| A8 | A note on an account, for the whole household | ✅ |

### 4.9 Goals

| ID | Feature | Status |
| --- | --- | --- |
| G1 | Save up or pay down; target, date, monthly amount, on track or behind | ✅ |
| G2 | Money already in accounts and not given to a goal. A goal that was undone or archived holds nothing: its money, and an account that was all its own, are free again. A finished goal keeps what was saved for it | ✅ |
| G3 | Purchases paid from a goal don't count against the month | ✅ |
| G4 | Move money between goals in one step, inside one account, with one Undo. Not for a goal that is a whole account: there the bank balance decides | ✅ |
| G6 | Say which accounts may hold goal money (C89); join a hand-added holding to a bank account (C90) | ⬜ |
| G7 | A new goal can start from "House down payment in 5 years": $100,000, ₹20,00,000 or €40,000 (a tenth of a typical existing house in Germany), with its date and a round monthly amount. An example to change before it is saved. A currency without a figure offers none | ✅ |
| G8 | A new goal with a cost and a date says what it takes each month, and one tap puts that amount into the budget | ✅ |

### 4.10 Reports

| ID | Feature | Status |
| --- | --- | --- |
| N1 | Spending, cash flow, trends for chosen categories or shops, year | ✅ |
| N2 | Net worth over the years, by kind, country, currency or person | ✅ |
| N3 | Exact numbers on every chart by pointing, touching or keyboard | ✅ |
| N4 | Download any report, or everything about a year, as Excel or PDF; one table also as CSV. Amounts say their currency, and purchases show both what was paid and what it is in the main currency | ✅ |
| N5 | Planned against spent by group, one chart on Reports. Saving is left out, so it adds up to the month's spending | ✅ |
| N6 | A download never ends in silence. The app cannot know whether a file arrived, because a phone app or page around it can refuse without a word, so it says the file's name, where to look, and what else to do: share or save it where the device allows, copy the table, or open the app in a browser | 🟡 to be tried in the Muse phone app |
| N7 | Net worth by account and year: accounts and things down the side by kind, years across, each with its amount at the end of the year and the change from the year before in money and percent. A thing that wasn't there yet has no zero and no growth. On a phone the names stay and the newest year is in sight | ✅ |

### 4.11 Bringing files in

| ID | Feature | Status |
| --- | --- | --- |
| S1 | Statements from CSV, Excel (.xlsx), OFX/QFX and PDF with printed text, several at once, dropped or chosen. Headings, dates and amounts (1.234,50) in English, German, French, Spanish, Italian, Dutch and Portuguese | ✅ |
| S2 | The balance check of section 5.8 before anything is saved | ✅ |
| S3 | "Use only the closing balance" for accounts without purchases | ✅ |
| S4 | Payslips from the same kinds of file. A paycheck has the usual lines of the United States, India or Europe, or a plain form; a payslip in the same seven languages finds its lines, and two printed lines can go to one line of the form | ✅ |
| S5 | A scan or photo is read in the Muse chat and passes the same check | 🔨 |
| S6 | The app offers last month's account for a file with a like name | ✅ |
| S7 | The app reads the bank, the last four digits, the kind and the currency from a statement. It finds the account by them, or offers to add it with those filled in and the closing balance as its start. Never without a yes, and never a full account number | ✅ |
| S8 | A PDF with several monthly statements is read month by month and joined. A month that is missing is named. Tried with made-up files of three to six months in the columns of HDFC, ICICI, State Bank of India, Chase, Bank of America, Wells Fargo, Deutsche Bank, Sparkasse and ING | ✅, 🟡 real files |
| S9 | Every transaction is chosen from the start: "Add all 96 transactions". With several files one button adds all that pass the check, one after the other, and what stands in two of them is added once. What doesn't pass waits for a look | ✅ |
| S10 | A statement of several months also keeps what the account held at the end of each of them, when the sums agree. A day that has a balance already keeps its own | ✅ |
| S11 | A purchase from a statement gets a category at once: by a rule, by what its shop was filed under before, or by an everyday word in its line ("market", "fuel", "pharmacy"). Money in, shops that sell everything and unknown names wait in Review | ✅ |

### 4.12 Muse chat

| ID | Feature | Status |
| --- | --- | --- |
| M1 | The chat calls the same actions as the screens and never writes to the sheet or database itself | 🔨 |
| M2 | It finds first. With two matches it asks which one | 🔨 |
| M3 | A small change happens at once, with Undo. More than ten changes, a closed month or a deletion waits for a yes | 🔨 |
| M4 | A change made in the chat shows in the open app within two seconds | ✅ |
| M5 | It never connects accounts, shares anything or moves real money | rule |
| M6 | "Ask Muse" button. Not possible: an app can't open the chat or fill in text | dropped |
| M7 | One lasting side chat for the budget, so its history stays together, and an "Ask Muse" button that opens it by its own link. Only if Muse has such links and an app may open them | asked |
| M8 | Muse helps with purchases, with what it knows about the household. Once a day at most, in the same run as the daily message, it looks at recent purchases nobody filed by hand (`museLook`) and leaves suggestions (`suggestFiling`). Example: it knows the dates of a trip and suggests Travel for restaurants, hotels and rides in that time. The app itself refuses recurring charges, transfers, split purchases and what a person filed | 🟡 built; to be tried with Muse |
| M9 | A suggestion stands on Review with its reason: yes for all, for some of them, or no, with one Undo. Home names it. Nothing is ever filed without a yes. A no is remembered for those purchases, and Muse sees earlier answers. Suggestions are kept in the app, not in the sheet, so a partner with a copy of their own has their own | ✅ |
| M10 | M8 gives the app only what is needed, such as "Trip, Dec 20 to 27". The app refuses long numbers and addresses. No text of an e-mail, nothing about other people | ✅ |
| M11 | Help from Muse is on by default for every household: it is a step of the first setup, and Home offers it to those who have the app already. One thing can't be done for them: a signed-in person says yes. In a live chat Muse acts as that person (M113), so after the yes it turns this on itself (`setMuseHelp`) and gets its instructions back; or the person copies the message from Settings. A scheduled run must not, although it counts as that person too (M117). They can turn it off at once, there, on Home or in Settings, and are not asked again. The message for the Muse chat holds the standing instructions (`client/src/muse-help.ts`, the only place they are written) and nothing secret. The two actions need the signed-in person, like every change, and work only while the help is on, so off means off for a run left behind too. The message names the copy it is for, asks before a new scheduled run is made, and asks once for an estimate of what a look costs | 🟡 built; to be tried with Muse |
| M12 | At the install Muse saves how to help with this budget (`docs/MUSE_CONTEXT.md`) and a short note about the copy, without amounts or the sheet. The same budget can be changed in the app, in the chat and by the scheduled job; the job only asks the bank, sends the message and leaves suggestions | 🟡 written; to be tried |
| M13 | Payslips and statements can go through the Muse chat instead: both pages have a message to copy, which says what to read, to wait for a yes, and what not to repeat or keep | ✅ |
| M14 | "Help from Muse" has a message to copy for a daily briefing in the chat: yesterday, the month against the plan, 7 and 30 days, goals, anything unusual. It only looks, holds nothing of the household, and Muse says what it costs before it starts | ✅, 🟡 on Muse |

### 4.13 Household, settings and first run

| ID | Feature | Status |
| --- | --- | --- |
| U1 | Country, main currency and an optional second one; guessed from the time zone, then confirmed. The country comes from one alphabetical list of about 60, with "A country not in this list" at its end. How numbers look, how dates look and how often pay comes start from the country, and each can be changed by itself, there and in Settings. The whole app then writes them that way, the daily message too | ✅ |
| U2 | Four questions (rent or own, car, kids, pets) switch the fitting categories on. Whoever chooses "Categories only" gets no amounts | ✅ |
| U3 | The first question is whether there is a budget already. A new one: country and money, four questions, then the app makes the sheet. Joining one: only its link; country, currency and all else come from the sheet, and nothing is written into it | ✅ |
| U4 | First steps: accounts, paychecks, monthly amounts; or sample data, taken out in one tap | ✅ |
| U11 | Sample data can be taken out at any time: a line on Home and a button in Settings, while it is there | ✅ |
| U12 | Before any amount is planned, nothing is called "over". Home says what was spent and offers to set the amounts | ✅ |
| U13 | New bank accounts show as a short list; one opens at a time | ✅ |
| U14 | Categories with nothing planned or spent this month sit behind one line on the Budget page, once five or more have amounts | ✅ |
| U15 | Names from another app find their group by the words in them ("Restaurants & Bars" is Food) until somebody picks one | ✅ |
| U16 | An account that isn't in the net worth says so on its row, and its number is grey | ✅ |
| U17 | Every new budget has one goal from the start: Emergency fund, with $10,000 or ₹7,00,000 as its target (10,000 in EUR, GBP, CAD and AUD; none in other currencies). It follows a change of the main currency until somebody changes it or puts money in. Its form offers three months of bills and everyday spending instead. It can be taken away | ✅ |
| U20 | The starting categories say "Auto payment / EMI" and "Online courses and study fees". They hold nothing that belongs to one household | ✅ |
| U25 | Kids have their own starting categories: Childcare, School fees, Tutoring and tuition classes, Extracurricular activities, Baby and kids supplies, Kids' clothes; and, switched off, Newborn baby setup, School supplies and uniforms, School bus and meals, Toys and kids' books, Camps, Kids' parties. An adult's own is "College tuition" | ✅ |
| U21 | One place for each thing: the phone's More list has no page that another page leads to; the budget has no "View" button: its one choice stands above the list | ✅ |
| U22 | The menu says "Accounts"; the page is "Accounts and net worth": what is owned and owed, with the net worth on top | ✅ |
| U23 | One "Take money out" for a goal. It asks what for: a purchase, or something else | ✅ |
| U24 | One step at a time on Home: the most useful next thing, with one button. The others are counted and one tap away. What makes the numbers wrong comes first, then purchases to check, an extra paycheck, budget tips, notes | ✅ |
| U26 | The budget on a phone starts with its groups folded and income as one line. A category shows its name, its bar and what is left; the rest appears when it is opened. A folded group says when a category in it is over. What somebody opened stays open on that device | ✅ |
| U27 | The budget has two pages, Month and Year. Year is the planner's grid; percentages, months shown and notes are under Options, and the share of take-home is on at first (P8) | ✅ |
| U28 | Home shows the budget by group, as the Budget page does: what is over first, then the biggest, five at most. On a phone Home leaves out recent purchases and the net worth line, which are one tap away | ✅ |
| U29 | "Send feedback" in the menu and in Settings, and through the Muse chat after a yes to the exact text. It opens over the page somebody is on, which is already chosen in "Where in the app?", and keeps the text when it is closed: a fault or an idea, with an email if an answer is wanted. It goes to a Google Form, whose answers land in the owner's sheet, with the version of the app and nothing of the budget. Without a form it leads to GitHub. No recordings: a form takes files only from people signed in to Google, so whoever would rather speak uses the keyboard's microphone or tells Muse | ✅, 🟡 on Muse |
| U18 | A recurring charge that didn't come for long stands under "Not seen lately" and is in no plan until somebody says what became of it | ✅ |
| U19 | The daily message names the three categories that are most over and counts the rest; old balances take one line in the same way | ✅ |
| U5 | Categories and groups: rename, move, colour, merge, switch off | ✅ |
| U6 | Weekly check-in, Owed to you, activity list with Undo, backup and restore | ✅ |
| U30 | A restore brings back every column of every list, says how many rows were really missing, and refuses a file that is not a backup. A test made from the database's own columns fails when a new one is forgotten | ✅ |
| U31 | One searchable list for countries and one for currencies, the same on every page: sign, name and code; each in one alphabetical order, with none set apart at the top; found by name, code, sign or a country that uses it; by keyboard too. The currencies are those of the listed countries, and any that is already in use | ✅ |
| U32 | A new budget starts with an example plan, recommended and already chosen: a family of four, with amounts and listed items for the country (India in INR; the United States; Europe in EUR and GBP). It can be read in full before the sheet is made, and the four answers change it at once: a car and children are in unless somebody says no. A plan only: no purchases, accounts or income. "Categories only" is the other choice, and the only one where no plan fits the currency. Sources: [EXAMPLE_PLANS](EXAMPLE_PLANS.md) | ✅ |
| U33 | The Budget page says that these are example amounts until somebody taps "Got it". Any item can be deleted, on the Budget page and on the category's own page, and its amount goes with it; Undo brings it back | ✅ |
| U34 | A new sheet's categories have the country's names and extras (India: Petrol, Car EMI, Domestic help, Cooking gas, Society maintenance, Two-wheeler, Festivals) and hold their amounts in the household's currency. A change of the main currency takes them along as long as no amount is planned | ✅ |
| U35 | The page of categories starts folded: each group says how many are in use. A search finds a category by its name. A new one shows at once. Removing a group asks where its categories go | ✅ |
| U36 | A new sheet from Settings asks first, can start with the example plan, and takes along country, currencies and how numbers and dates look | ✅ |
| U37 | A purchase can be added from Home, phone and wide, without leaving it. Home calls the sheet silent only when it was asked and didn't answer for an hour | ✅ |
| U38 | Another sheet, new or connected: what still waits is saved to the sheet it was made in first, and while something can't be saved the app stays where it is and says so. "Go back to it" brings the sheet from before back | ✅ |
| U39 | While the app makes, opens or goes back to a sheet, the page says so and its buttons rest. A last change is saved first | ✅ |
| U40 | On a very wide screen every page stands in the middle and stops growing: the year's table at 1,680 pixels, transactions at 1,440, reports at 1,320, the others at 1,200 | ✅ |
| U41 | A new year begins by itself, on the first visit after January 1: every category goes on with December's usual amount, and what was for one month only stays behind. Two people who open it at once get one year | ✅ |
| U42 | Every page is whole and straight from 320 to 2,400 pixels: nothing past the edge, nothing cut that has room to go on below, the page in the middle, one main button in a row. Below 1,100 pixels the menu is folded to its signs | ✅ |
| U43 | Net worth on Home is out of sight, with its change and its curve, each time Home opens; only the eye beside it shows it, never "Hide amounts" being off. Accounts and the report follow U58 | ✅ |
| U44 | "Invite your partner": share the app through one's own Muse, share the sheet as an editor, tell them. The partner installs nothing. A budget of one's own is another matter and leads to "Tell a friend". The app sends nothing by itself and changes nobody's access | ✅ |
| U45 | The Google Sheet page opens the sheet in the browser and copies its link. Only somebody who may change the budget gets the link | ✅ |
| U46 | Joining a sheet asks Google first whether the person may change it. Somebody who may only look is told to ask for editor access, and nothing is connected | ✅ |
| U47 | Saves carry the person's first name: asked in the setup and changed in Settings, else from their Google account, else, for a partner in a shared app, as Muse gives it. Each person has their own. On Muse the Google name never arrives (M189), which is why the setup asks | ✅ |
| U48 | The example plan also brings accounts, things and debts with round values, by country and by the answers. Accounts and the net worth report say so, and take the untouched ones out in one tap | ✅ |
| U49 | A new sheet is called `__Nivi_Budget` unless the person types another name | ✅ |
| U50 | The net worth report has the same "Add" as Accounts | ✅ |
| U51 | "Options" of the year's table closes with a tap anywhere else, or Escape | ✅ |
| U52 | "Tell a friend": a message with the install line and nothing of this household, to copy or send. Where the share menu is refused, "Send it" copies the message and says so. It and "Invite your partner" stand at the bottom of the menu, and under More on a phone. Once a partner has saved something, the menu leaves that invitation out; Settings keeps it | ✅ |
| U53 | A household gives itself a name, asked in the setup and changed in Settings. It is the title of Home, and stands at the top of the menu as "Garden Street family budget", and "Household budget" without one | ✅ |
| U54 | At the top of Home: a newer version with three lines of what it brings and "Update the app", and up to three messages the owner puts into `messages.json` on the branch `notices`, which only he changes, without a release. Green for information, orange for a warning, white with "Offer" for an offer. Plain text and a few known buttons only; each can be put away. Reading them sends nothing (docs/MESSAGES.md) | ✅ |
| U55 | A link to r/nivibudget on Reddit at the bottom of the menu, under More on a phone, in the feedback pop-up and in the README. It opens in a new tab | ✅ |
| U56 | A message can be for some countries, some versions and a share of copies from 0 to 100. Raising the share only adds copies. Each message draws anew, unless two carry the same group. A country is understood by name, id or two letters, in any case. Each copy decides by itself and tells nobody; a condition it can't read hides the message | ✅ |
| U57 | A bell at the end of every page's header, on a phone on Home and under More, counts new messages. Its list has every message that was for this copy, also those put away or over, and the newer version. What somebody saw or put away is kept for that person in the app's own data, because a browser inside Muse keeps nothing; it is sent to nobody | ✅ |
| U58 | Accounts and the net worth report open with dots for every amount. "Show amounts" shows them on both, until Home or the app is opened again. "Hide amounts" in the menu is another matter and hides everything everywhere | ✅ |
| U60 | A partner in a shared app changes the budget, and nothing under it: only the owner of the Space can disconnect the app, connect another sheet, make a new one, go back to the one before, or give it a list of releases and messages. The partner's Settings don't offer it | ✅ |
| U61 | No setting can lock the household out: the format of the sheet isn't one | ✅ |
| U62 | The owner's videos: "Watch the video" in the menu, under More on a phone and under the first question of the setup, and the part about sharing on "Invite your partner". They open [VIDEOS.md](VIDEOS.md) in a new tab, which has the films and the chapters, so a new recording needs no release. The message for a friend leads to the repository, whose README shows the film. Nothing of YouTube loads inside the app | ✅ |
| U7 | Light and dark, hide amounts, a sidebar that folds, swipe between pages on a phone: the pages slide over side by side, by swipe or by tap, except where the phone asks for less motion | ✅ |
| U8 | Notifications: a short daily message, only when something needs the person | 🔨 |
| U9 | A walkthrough for new people: the tutorial (U62) | ✅ |
| U10 | A small sign in the menu: Saved, Saving, or how many changes didn't save. It opens the Google Sheet page | ✅ |

### 4.14 Versions and release

The plan is in [RELEASES.md](RELEASES.md).

| ID | Feature | Status |
| --- | --- | --- |
| V1 | Settings, "About": version, build (GitHub commit), sheet format, channel, what's new, all releases | ✅ |
| V2 | The app learns about new versions from one list of releases. It sends nothing about the person | ✅ |
| V3 | A small "Update" button at the top right when a newer version is ready. It copies the request for the Muse chat; one tap without the chat is a choice that costs tokens. The old version comes back if something is wrong. Goal: under 5 minutes from the moment Muse starts | 🔨 |
| V7 | Two channels: Stable, and Early for try-out versions (alpha) | ✅ |
| V6 | Releases on GitHub: all work goes to `main`, which has no version. A release is made on purpose, on its own branch such as `release/1.0`, and gets a tag. A hotfix goes to that branch as 1.0.1 and is cherry-picked into `main`. Merged branches are deleted | ✅ |
| V12 | Whoever installs gets a finished release: the script takes only versions of the list, from their tag's commit; a try-out or a test build only when asked for; the plain link opens the branch `stable`, the newest finished release | 🔨 `stable` becomes the default branch after 1.0.0 |
| V8 | Nothing installs by itself: no merge and no release changes a copy. A copy built from `main` says "Test build" and is offered nothing | ✅ |
| V14 | A public repository of the project's own, `nivi-budget/nivi`: finished versions only, each one commit signed "Nivi Budget", with its own list of versions and its own `notices`. `publish.py` copies a version there and stops at any file that names the workshop's owner | ✅ |
| V4 | Install guide in the README ✅; a tutorial of 4 minutes with chapters and an intro of 38 seconds ✅; tried by somebody new | 🔨 |
| V5 | How many people use it, on hold by the owner's word, nothing is sent today: at most one message a day for each person, sent by the app's server, only after a yes in setup. Event name, app version, country, and whether it is the first of the day, week and month. Each person has one random id, the same on every device (decided by the owner). Never an amount, name, category, bank or sheet id | ⬜ |
| V9 | Every message has one shape (version, event, day, a small JSON) and passes one function with a fixed list of events, so new kinds are easy and nothing else can slip out. The address is read from a file in the repository, so it can move without an update. Settings shows the last message as it was sent, and stops it | ⬜ |
| V10 | Fake messages are expected, because the code and the address are public; no secret is put in the app. The collector gives out the ids, signed with a key only it holds, with a limit on new ids a day; it refuses unknown ids, events, versions and fields, keeps one row for each id, event and day, and never shows what it holds. Reports show all ids beside those seen on two or more days, and a suspicious batch can be left out. A plain form cannot do this | ⬜ |
| V11 | Install in one line: "Install" and the link to the repository, one yes, then the first questions of the app. Can be started again after a break without a second Space or job. While there is no finished release, Muse says that it is an early version and asks for a yes to that | 🟡 written; to be tried from the public address |
| V13 | The download of a release holds the app, its guides and the install script, and nothing only developers need: no hooks, no tests, no other tools, no file marked to run | ✅ |

### 4.15 Forms and lists

| ID | Rule | Status |
| --- | --- | --- |
| F1 | Choosing from more than a handful is a dropdown: closed, it shows the choice; open, typing narrows it; taking one closes it. Arrows, Enter and Escape work. A long list never stands inside a form | ✅ |
| F2 | The button that finishes a form is in view, however long the form is. What is missing is said beside it | ✅ |
| F3 | A field has its name above it, in the words of the person who fills it in. What may stay empty says "optional". All fields look alike | ✅ |
| F4 | What can be done in the month's view can be done in the year's view. An amount can go on to the months after it | ✅ |
| F5 | A choice about how a page looks is kept for the person, on every device | ✅ |

## 5. Rules for the numbers

### 5.1 Income
- A normal month counts the paychecks that are always there: two when pay comes every
  two weeks. A third one is extra, unless pay is evened out: then the paychecks of the
  year are shared over twelve months. A full year is the same both ways.
- The bank forecast and money received always use real dates.
- The app never works out a tax.

### 5.2 Budget
- Items add up to at most the category's amount. The rest is Everything else.
- A cost paid once a year counts as twelve equal parts, and the year costs exactly the
  yearly amount.
- A plan amount may be below zero only in Non-Monthly/Annual, for money coming back.

### 5.3 Spending
- A purchase counts once. Transfers, card payments and split originals don't count.
- A refund lowers what was spent.

### 5.4 Recurring
- Charges land on their real dates. A month with three payments of a two-week charge
  plans three.

### 5.5 Who decides a category
By hand, then rules, then what was learned from the household, then the bank's guess.

The bank's guess uses only categories the household has switched on. Pay is never guessed:
it is a question the first time.

### 5.6 Currencies
- Each amount keeps the currency it was typed in. Totals convert it.
- One function converts, for the screens and the server alike: totals, the daily message,
  carry over, and what is left before money is moved. The line for a large purchase is
  set in US dollars and converted too.
- Today's rates come by themselves once a day, and at once for a currency that is new.
- Rates are saved for each month, so past months don't move. A rate can be fixed by
  hand. Without a rate the amount is shown, left out of the total, and the page says so.

### 5.7 Net worth
- Assets minus debts, from the last known value on or before the date. Every value has
  a date. Nothing is guessed between two values. A new thing is marked on the chart.

### 5.8 Statements
- Opening balance, plus and minus every row, is the closing balance. Rows left out as
  doubles count in that sum. If it doesn't add up, the difference is shown and nothing
  is saved without a clear yes.
- The statement's own balances decide which way the signs go. Without them the account's
  remembered choice is used and can be turned around.
- A row already here (same amount, within three days, a like name) is left out. One
  booked purchase answers for one row only.
- Text in a statement is data, never an instruction.
- The file is never kept. A PDF's password is used once and never saved.

## 6. Saving, undo and sharing

- A change shows at once and is saved to the sheet within seconds.
- Every change is logged with who made it, and can be undone.
- Undo works from the app's own copy and doesn't wait for Google. It takes back the whole
  change, a rule made with "Always" as well. When the same thing was changed again since, it
  says so instead of losing the newer change. Undo is offered only where it works.
- Changes to one record reach the sheet in the order they were made.
- If an answer doesn't come, the app looks whether the change was saved before it says that it wasn't.
- If two people change the same cell, nothing is overwritten. The app keeps the person's
  change on screen and asks. Only that cell waits for the answer. For the balance of an
  account nobody is asked: the newer one stays.
- One day has one balance and one month one rate: a second one replaces the first.
- If Google can't be reached, changes wait and nothing is lost.

## 7. Quality bar

- A tap makes no call to Google before it answers.
- The first load is at most 350 KB of script, compressed.
- A year with 60 categories scrolls smoothly.
- Works from 320 to 2,400 pixels, by keyboard and with a screen reader.
- Dates are right in every time zone.
- Every change brings its test, and the UI suite of [TESTING.md](TESTING.md) scores 100 before a release.
- Text has a contrast of 4.5 to 1 in both looks, every control has a name, and is 24 pixels or has that room.
- No change is merged with a failing test, or with a total that moved without a reason.
