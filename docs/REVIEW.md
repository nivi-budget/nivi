# Review of the code

What was checked, what was found and where it stands. New findings are added on top of
their table. A fault that could harm someone who runs the app is reported as described in
[SECURITY.md](../SECURITY.md), and written here after it is fixed.

## Security

| # | Found | Weight | State |
| --- | --- | --- | --- |
| X1 | The Python engine wrote text to the sheet so that `=…` could run as a formula | High | Fixed, #8 |
| X2 | The first connection of a sheet needed no identity | Medium | Fixed, #8 |
| X3 | The daily message gave shop names and amounts to a caller without an identity | Medium | Fixed, #8 |
| X4 | The start-up call gave the waiting list to such a caller | Low | Fixed, #8 |
| X5 | A sheet id was in a database step | Low | Removed, #2; still in the history. A new public repository starts without it |

Checked and fine: all 77 actions check who is asking; six may run without an identity and
return only counts, times or a mark. View access can't change anything. The app writes
plain values. The sheet id never leaves the server except to its owner. Files, words and
passwords from PDFs are not stored or logged.

## Saving and sums

| # | Found | State |
| --- | --- | --- |
| Y1 | Every tap waited one to two seconds for Google | Fixed, #2 |
| Y2 | A second quick edit of the same record failed | Fixed, #2 |
| Y3 | A purchase added a moment ago couldn't be edited | Fixed, #2 |
| Y4 | A new category never got a line in the plan | Fixed, #2 |
| Y5 | A new household started with an invented income | Fixed, #2 |
| Y6 | The Planner counted retirement twice and dropped a second account of the same name | Fixed, #2 |
| Y7 | A statement with doubles was recorded as not adding up | Fixed, #3 |
| Y8 | Dates could be a day early east of Greenwich | Fixed, #5 |
| Y9 | Rules made in the app never touched new bank purchases | Fixed, #6 |
| Y10 | The payslip form saved lines while its menu said nothing was chosen | Fixed, #7 |
| Y11 | Two purchases added a moment ago couldn't be filed together: a change that landed, or half landed, between two reads was in neither | Fixed, #3 |
| Y12 | At the first setup, "Change" for numbers, dates and pay opened the country list, and dates and pay were used nowhere | Fixed, #3 |
| Y13 | A new budget without a bank showed the person's banks and "A bank wants you to sign in again" | Fixed, #3 |
| Y14 | After every change in the chat the open app went back to Home | Fixed, #4: the browser's storage was not enough, see Y15 |
| Y15 | Muse's frame forgets the browser's storage at every opening: the dark look, hidden amounts, folds and views never lasted | Fixed, #4 (`keep.ts`, `saveView`) |
| Y16 | A second save started while the first was sending and filed a purchase that wasn't in the sheet yet: "1 change didn't save" until the next try | Fixed, #4: later writes wait for the save that is running |
| Y17 | Whoever joined a budget was asked for a country first, and the answer was written over the one of the household | Fixed, #5 |
| Y18 | Pay from the bank was "not received" unless the shop or category had the person's name | Fixed, #6: `payFrom` looks for the employer, or a deposit filed as pay with a fitting amount |
| Y19 | Averages in the first year divided by 12 months, also by the months before the budget began | Fixed, #6 (`months.ts`) |
| Y20 | Trends was wider than a phone, listed income, and chose lines without any money | Fixed, #6 |
| Y21 | Pay that came five days after payday wasn't received | Fixed, #7: it belongs to the nearest payday |
| Y22 | In the dark look the chart's total and the year table's past months couldn't be read | Fixed, #7: charts use the theme's colors, with a test |
| Y23 | Setting money aside for a goal, and writing down who owes money, failed when the day was left as it was. The form stayed open and said nothing | Fixed, #8: an empty day is taken; messages show above an open form |
| Y24 | "Count in net worth" could be switched off and the account still counted | Fixed, #8 |
| Y25 | "Hide amounts" changed nothing until another page was opened | Fixed, #8 |
| Y26 | A rule never filed a purchase typed in without a category, and still said it was applied | Fixed, #8 |
| Y27 | A shop's first "usual category" didn't show until the sheet was read again | Fixed, #8 |
| Y28 | On a phone there was no button to ask the bank again | Fixed, #8 |
| Y29 | Exchange rates: the list of currencies was 10 pixels wide and the rate was cut off | Fixed, #8 |
| Y30 | Inside Muse the example household in India showed the numbers of the one in the US | Fixed, #8 |
| Y31 | Small ones: "Over budget" where there is no budget; "move $600 from Checking to Checking"; faint text in both looks | Fixed, #8 |
| Y32 | A save whose answer came late showed as "didn't save", although it was in the sheet, and the app stopped trying | Fixed: it shows as saving, the app looks into the sheet and goes on |
| Y33 | On Review, "Always for this shop" stayed ticked for the next purchase, so that shop got a rule too | Fixed: the tick is for one purchase |
| Y34 | An amount typed with a decimal comma, 24,50, was read as 2,450 | Fixed: 1,234.50 and 1.234,50 are both read right |
| Y35 | The income table showed HSA, 401(k) and Roth to every household, in every country | Fixed: only where a paycheck has such a line |
| Y36 | A long name on a payslip ran into its amount, and the amount was shown without cents | Fixed: the name has its own line |
| Y37 | The currency lists held every code a browser knows, over 150, old ones among them; the euro was hard to find, and three pages had lists of their own | Fixed: one list of about 45, with sign, name and code, found by typing (U31) |
| Y38 | Changing the country in Settings took four taps through three screens, and only two countries stood in the list | Fixed: one line in Settings, one page, one list (U1, U31) |
| Y39 | Found in the first alpha, installed for real: after the sample data was taken out, its goal stayed on Home and its account still counted as free money in Goals. The same went for any goal or account that was taken out | Fixed: one list of open goals for every page; closed accounts hold no goal money |
| Y40 | Alpha: "Take it out" on Home only opened Settings | Fixed: one tap, as U4 says |
| Y41 | Alpha: on a phone there was no visible way to set a first amount; it was behind a small arrow, and it counted for this month alone | Fixed: "Set amount" in the row and on the category's page; a first amount is for the next months too |
| Y42 | Alpha: with no income yet, the first amount brought a red "too much assigned"; a category without a budget had a full gray bar | Fixed: neither shows |
| Y43 | Alpha: Home opened halfway down after the setup | Fixed |
| Y44 | Alpha: `install.py` did not notice a package that was there in another version, and the guide was unclear about `lucide-react` | Fixed: both are named under `packages` |
| Y45 | The new currency list still put the household's own and four others first, so it wasn't in one order | Fixed: one alphabetical list (U31) |
| Y46 | 1.0.0-alpha.2: `install.py` refused every copy that had been built once. The platform keeps packages as files and writes their paths into `package.json`; the script compared the path with the version | Fixed: it reads the version inside the file. Alpha.2 can't be installed, so alpha.3 takes its place |
| Y47 | Alpha.3 in Muse, HAND-08: a link to a sheet that can't be opened got only "Something went wrong"; the right sentence was there, but Muse keeps Google's answer from the app | Fixed: joining names what to check |
| Y48 | Alpha.3: Home still drew a full gray bar for a group without a budget (Y42 mended the Budget page only) | Fixed: the bar stays empty |
| Y49 | Main in Muse, cash: $200 from a machine raised net worth by $200, because a bank account kept by hand did not go down | Fixed: it follows withdrawals too (K3) |
| Y50 | An account the chat added without a type stood under "Other valuables", and "Paid with" left it out | Fixed: it is offered, cash is known by its kind too, and a name with "wallet" or "cash" stands under Cash |
| Y51 | "Add it" was below the whole list of categories | Fixed: it stays in view |
| Y52 | The day's total counted cash taken out as spent | Fixed |
| Y53 | A budget in any currency but dollars: its starting categories read as dollars, so a first amount in rupees or euros counted as 0 | Fixed |
| Y54 | India's own categories and names stood in a list on the phone's side only; no new budget ever got them | Fixed |
| Y55 | An item added, changed or deleted late in the year in a category planned by the year counted with the months left, not in full | Fixed |
| Y56 | **A change still waiting when the app was pointed at another sheet was written into that other sheet.** Found while trying "Create a new sheet" on Nivi Alpha | Fixed: it is saved first, or the switch is refused (U38) |
| Y57 | A PDF with many payslips was read as one paycheck of about a thousand lines; two tables side by side ran into each other; an hourly rate could be taken for the amount; and nothing could be saved before a person was set up. Found by the owner with a file of his own | Fixed (I10), with made-up files in the same layout |
| Y58 | Of nine made-up statements over several months, in the columns of Indian, American and German banks, one was read right. Balances of the first month stood against the rows of all, a row's number hid its date, "25.11." was taken for 25.11 euros, cheque numbers stood in the shop's name | Fixed (S8); all nine add up to the cent |

## Experience, 2026-12-28

The owner used Nivi Alpha and found what 1800 passing checks had not: they asked whether
something was saved, not whether doing it was pleasant. So every form behind every button was
opened, on a phone and wide, measured (52 dialogs) and looked at, with the questions now in
[TESTING.md](TESTING.md). "Owner" marks what he found himself.

| ID | What was found | State |
| --- | --- | --- |
| E1 | Owner: choosing a category in "Add a purchase" left the typed letters and the whole list in the form. The same list stood in 5 more forms: take money back, assign, move money, a recurring charge, a rule | Fixed: a dropdown that narrows while typing and closes with the choice (F1) |
| E2 | Owner: "What was it?" means the shop, and there was no note | Fixed: "Shop or merchant", a note (T9) |
| E3 | Money received needed a minus sign in a form called "Add a purchase" | Fixed: "Money in" is a choice of its own (T9) |
| E4 | Owner: an amount in the year's view was for one month, and "Fill right" was hidden below the table | Fixed: "Only Jan / Jan to Dec" beside the box, set to what fits (B14) |
| E5 | Owner: other income had to be typed twelve times | Fixed: the same choice (I9) |
| E6 | **Other income counted only in the year's plan.** The month's budget, Home, the forecast and the reports knew paychecks only, so without a paycheck there was no income | Fixed: one function counts it everywhere (I8) |
| E7 | **Other income had no year.** January 2026 stood in January 2027 too | Fixed: each amount has its year. An old one stays where it was seen until it is typed again |
| E8 | Owner: percentages of take-home were off, and forgotten on leaving the page | Fixed: on from the start, under the amount, so that twelve months still fit (P8) |
| E9 | Ten more choices were forgotten the same way: months shown, plan or spent, notes, folded groups, ranges of charts, chart or table | Fixed: kept for each person (F5) |
| E10 | Owner: items could be seen but not added in the year's view | Fixed: "Add or change items" (P9) |
| E11 | Save was below the edge of the screen in four forms: take money back, a yearly cost, a goal, move money | Fixed: it stays in view (F2) |
| E12 | Two looks of fields, boxed and underlined, often in one form | Fixed: boxed everywhere (F3) |
| E13 | Income had no switch between month and year; Budget had | Fixed |
| E14 | "Spent" in the year's view showed the plan as well, without saying which was which | Fixed |
| E15 | An own row of other income could not be taken away | Fixed (I9) |
| E16 | "10%" was a share of income while the table showed shares of take-home | Fixed: the same one |
| E17 | "What kind?" of a new category: underlined words, not seen as a choice | Fixed: buttons that show they are a choice |
| E18 | Removing a group lists 15 groups to move to, on two screens | Fixed: one list to choose from, set to Other |
| E19 | A long page of settings on a phone | Fixed for categories, the long one: groups are folded, a search finds one, one line each |
| E20 | On a phone a tap on a category's name led to a page without its listed items | Fixed |
| E21 | A budget begun late in the year shows a yearly category's earlier months as carried over, though nobody set that money aside | Stays so: the owner's decision |
| E22 | "Create a new sheet" in Settings left the budget at one tap, without asking, and lost how numbers and dates look | Fixed: it asks, says what becomes of the old sheet, and offers the example plan |
| E23 | A category planned by the year had an empty "Monthly amount" in its form in Settings | Fixed: it says the year's amount and where to change it |
| E24 | Old balances took a sentence each in the daily message | Fixed: one line, three names and a count |
| E25 | "Add transaction" on Home opened the list, where it had to be tapped again; on a phone Home had no such button | Fixed: the form opens right there |
| E26 | After an hour away Home said "Your sheet hasn't answered for over an hour", though it had: the screen wasn't told of a check that found nothing new (seen on Nivi Alpha) | Fixed |
| E27 | "Connect it again with its link", but the link was nowhere; "Recommended" stood at the choice that wasn't chosen | Fixed: "Go back to it" (U38) |
| E28 | Tried on the test copy: a new sheet took 20 seconds without a sign of it, "Go back to it" failed while the last change was still being saved, and the sheet before had no name | Fixed: the page says what it is doing, waits for the last change, and asks the sheet for its name |
| E29 | Tried on the test copy: a plan in dollars in a rupee budget lost what is planned by the year (gifts, camps, trips stood at ₹0), because a new budget has no exchange rate for January | Fixed: a plan from before the first rate uses the first one. What was spent or held is never priced that way |
| E30 | Owner: money moved between categories could be seen only far down on a category's page. A move made in the evening said "tomorrow" there, and the category's chart left moves out of its budget line | Fixed (B, U40); the day is the person's own |
| E31 | Undoing a new goal left its monthly amount in the budget, in every month to come | Fixed: Undo takes the goal and its line back together |
| E32 | On a screen of 2,400 pixels the year's table, reports and transactions ran from edge to edge, away from the other pages | Fixed (U40) |
| E33 | Trends drew two chosen lines in nearly the same purple, and its letters grew with the screen | Fixed: lines of one chart stand apart in color; letters keep their size |
| E34 | Small things: "Changed: planner other income" in Activity, "Undone" offering Undo, the same day named twice under the forecast, "$0 spent" in every empty cell, a new goal kept in the wallet instead of the bank, long names cut off in the year's table with room beside them | Fixed |
| E35 | #44 passed every check here and stopped in the platform's build: the made-up household lacked the new field `moveIds`. The stand-in for the platform's types was more forgiving than the platform | Fixed: the field is there, and the stand-in is as strict |
| E36 | Tried #44 on the test copy. Behind the mark of one category the button said "Undo", though it takes back what came from the others too. "100% of income" stood under a plan that is $10 above it. Reports drew spending without a plan in green, while the Budget page called it over. Trends compared the first month with itself. "Cover it" and "Set amount" were both the main button. The form jumped while typing, and long names were cut off with room below | Fixed: "Undo both" names the other one; ">100%"; red; no average in a first month; one main button; the rest as well |
| E37 | A goal that counts a whole account, undone or archived, left that account with nothing free for good, and money in an archived goal stayed locked | Fixed in the app and in what the chat uses: a goal that is gone holds nothing. A finished goal still does |
| E38 | Deep review before 1.0.0, asked by the owner: thousands of random changes on a made-up sheet that fails, answers late, is sorted by hand and is used by two people. Undo could reach the sheet before the change it takes back, and the change came after it | Fixed: a change waits for the earlier ones on the same record |
| E39 | A second balance on the same day, a rate typed again for the same month and a removed balance never reached the sheet: the next reading brought the old number back | Fixed: the row is written over, removed, and Undo works for each |
| E40 | Undo was offered and then refused, or left something behind: a new rule, a new recurring charge, "Always", several balances, a rate, a setting. Undo of an older change wiped out a newer one | Fixed. An older one says: undo the newer first |
| E41 | Undo waited for Google, and refused a change whose answer had got lost | Fixed: it works from the app's copy, and asks Google once more by itself |
| E42 | From January 1 no category could get an amount, and the new year repeated the old one month by month, with what was only for one month | Fixed: the year begins by itself with December's usual amounts (U41) |
| E43 | A new budget's saving categories had no line in the plan, so no amount could be typed | Fixed; a line is made whenever one is missing |
| E44 | Filling, pasting or copying a year sent up to 480 saves, one after the other, each with its own Undo | Fixed: one save, one Undo (`setPlans`) |
| E45 | Dollar signs in messages of a rupee or euro budget; "Every dollar has a place"; money moved into a category in another currency, and planned amounts in downloads, were not converted | Fixed |
| E46 | Two people gave the balance of one account on one day: the second was told the sheet had another value, and all her later changes to that account waited too | Fixed: the newer day wins, and an open question holds back only its own cell |
| E47 | In the year's view, Undo of an amount planned by the year did nothing, and "Raise by 3%" for next year raised this year's as well | Fixed: undone as one amount; what is planned by the year isn't raised |
| E48 | Every page at eleven widths, 320 to 2,400 pixels: names cut off with room below, labels over each other in charts, four pages with a third of the width empty, Settings with holes between its cards, the page of countries not in the middle, tables past the edge on a small phone, a menu that left a tablet too little room | Fixed, and measured from now on |
| E49 | On a phone every form floated 64 pixels above the bottom, with the gray page showing under it | Fixed: it reaches the bottom; the room for Muse's own bar is inside it |
| E50 | Close a month said "Next month's plan already knows" about an overspent category, and counted moves in one number called "Net moved" | Fixed: "Cover it" right there, and the sum in words |
| E51 | 20,000 purchases, about fifteen years: reading them from the app's copy takes about a second and 11 MB, all sums of a year under 0.1 seconds, a list shows 120 at a time | Fine for now; the reading should become smaller before then |
| E52 | Tried #47 on the test copy. In the year's view, Undo of an amount "up to December" left it as the usual amount, so 2027 began with it | Fixed: Undo takes back the whole change, not only the months in sight |
| E53 | A new year total for a cost spread through the year was saved into months that don't count for it: nothing changed | Fixed: such a category has one amount for the year, also when pasting or filling, and in its own currency |
| E54 | Twelve amounts at once needed over a minute and some thirty calls to Google; the app gave up waiting and said "didn't save", though it had | Fixed: a few calls. Without an answer the app now looks whether the change is there before it says so |
| E55 | Home and "Planned against spent" gave each group what was carried in as its plan: ₹1,61,755 where the Budget page says ₹84,618 | Fixed: the month's plan everywhere; over is still judged with what was carried in |
| E56 | The page Google Sheet listed saves of the sheet before; Activity was full of daily exchange rates | Fixed |
| E57 | "Skip and open the app" was forgotten when the page closed: a budget without accounts began with the setup list each time | Fixed: kept with the budget |
| E58 | Looked through everything the public would see: files, history, pull requests, made-up statements, libraries, workflows. No key, sheet id or household data. "Disconnect and delete my data" left the copy in the browser | Fixed |
| E59 | `zod` 4.4.3 has a known fault: oversized input can use up the memory (GHSA-mrhx-c7xc-m3w5) | Open, waits for Muse: the platform brings its own `zod` and takes no other (#49 tried, #50 put it back). Small: every action that takes input needs a signed-in person or the pass |
| E60 | The workflows took other people's steps by a version name, which can be moved to other code | Fixed: named by exact commit |
| E61 | Several statements at once: on a slow device the page was behind with what it had just added, so a purchase in two of them went in twice (234 instead of 150). A run on a slow computer of GitHub showed it | Fixed: looked up again at the moment of adding, for one statement as well; tested in a browser made twenty times slower |
| E62 | The month of today in the year's table was too faint in the dark look (4.3 to 1) | Fixed |
| E63 | "Send it" under "Tell a friend" and "Invite your partner" did nothing when the share menu was refused, and said nothing | Fixed: the message is copied and the page says so |
| E64 | The build of Muse refused one more spot: the setup saved the first name only when one was typed (M191) | Fixed: always sent, and an empty one is refused by the server without a word. A check stops it from coming back |
| E65 | A yearly item typed in another currency than the budget's showed its amount with the budget's sign: ₹600 a year for 600 dollars. On the yearly page, in Recurring, in the forecast and in the planner's lines such an item also went into the sums as 600 rupees. The Budget page was right | Fixed: "$600 a year in USD, due December", and converted wherever it is added up |
| E66 | An item in another currency than its category was added to the category's total without converting it: 100 rupees raised a plan in dollars by 100 dollars | Fixed, on the server and on the screen |
| E67 | Changing the household's currency after a plan was made left the plan, the item form and "Edit plan" in the old one, and took amounts moved between categories for the new one. No test ever changed the currency of a budget with amounts | Fixed (B20); BUD-CURRENCY and `currency.test.ts` do it now |

## Bank feed (the old Python engine)

Fixed by the feed inside the app, #10. The old program is no longer in the repository.

| # | Found | State |
| --- | --- | --- |
| Z1 | It never tells the app that new purchases arrived, so they wait for a full refresh | Fixed, #10 |
| Z2 | It was written for an older layout with two sheets; a new household doesn't get it | Fixed, #10 |
| Z3 | It rewrites whole tables, which can undo what the app just saved | Fixed, #10 |
| Z5 | Its guesses use category names a new household doesn't have, so nearly everything would be unsorted | Fixed, #10 |
| Z4 | It doesn't handle a pending purchase that changes when it becomes final | Fixed, #10 |

## Looked at, still to improve

- `actions.ts` has about 9,000 lines and should be split by topic.
- `getData` sends every purchase on each read: 11 MB for 20,000 of them (E51). It should
  send what changed.
- Not tried on the platform yet: whether the app may call the bank connection, setup time,
  memory, the largest request.
