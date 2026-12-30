# Testing

For everybody who changes the app, person or agent. In short: **every change brings its test, a change to a
screen is tried in the UI suite, and a release needs a score of 100.**

## 1. Which change needs which test

| You change | Write | Where |
| --- | --- | --- |
| A sum, a date, a text made from data | A unit test with the numbers worked out by hand | `app/client/src/*.test.ts`, beside the file |
| A server action: new, or what it takes, saves or refuses | A saving test: the app's copy is right, it reaches the sheet once, a wrong request is refused | `tools/local/everyday.test.ts` for one action, `saving.test.ts` for order, conflicts and undo |
| Something a person taps, types or reads | A step in a flow | `tests/ui/flows/` |
| A new page or part of Settings | A line in `routes()` as well, so that it is checked in every size, look and household | `tests/ui/pages.py` |
| A file people bring in | The smallest made-up file that shows it, and a test that reads it | `app/client/src/fixtures/`, made by `tools/local/make_fixtures.py` and `make_statements.py`. Never a real one, nor a "sample" from the web |
| Something only Muse has: installing, chat, bank sign-in, storage | A line in the list by hand | `tests/ui/by-hand.csv` |
| A fault | First the test that fails because of it, then the repair | The same places |

A good test:

- **fails without your change.** Try it: put the old file back for a moment and run the test.
- says in its name what a person would notice: "a partner joins with the link alone", not "test join 2".
- checks the result, not that a function was called.
- uses made-up names and numbers, and works on any day of the year and in any time zone.
- tries the edges: empty, zero, minus, another currency, no account yet, two at once, the sheet not answering.


## Is it pleasant to use?

A saved row proves that a form works, not that anybody would want to use it twice. So each task is
also walked through the way a person does it (a "cognitive walkthrough"), on a phone and wide, and at each step:

1. Is it plain what to do next, in the person's words? No name that needs explaining, no sign to know (a minus for income).
2. Is the button that finishes it in view, without scrolling?
3. Does choosing something close the list and show the choice? Does typing find it? Does the keyboard alone do it?
4. Is anything typed twice that one answer could settle: the next months, the usual category, today's date?
5. Can the same be done where the person is now: month and year, phone and wide, app and chat?
6. Is what was chosen still chosen after going away, and after opening the app again?
7. Does it say what happened, and can it be taken back?
8. Does the number show up everywhere it should: Home, the month, the year, the reports?

`tests/ui/flows/feel.py` asks these for the tasks done most, and FEEL-FORMS asks 2 and 3 of every form.
A new form goes into its list `FORMS`. After a change to a screen, do the task yourself once, by hand.

## 2. What is checked for you

`tools/check_tests.py` is a part of `tools/check.sh`, so it runs before each push and on GitHub. It stops:

- **a change without a test:** files in `app/` changed and no test did. For a change that needs none, such as a
  comment or a color, say why in the commit, on a line of its own: `No test needed: <the reason>`.
- **an imported package a copy would not have:** `tools/check_imports.py` names any package the source imports that is missing from `app/package.json` — or, when the code is a release, from `releases/<VERSION>.json`; on `main` only `package.json` counts, because a release's list cannot know a package just added.
- **an action, page or part of Settings that no test touches.**
- **coverage that falls.** `tests/floor.json` holds for each file of sums how many of its lines are tested. The
  numbers may rise, never fall, and a new file needs 80%. After you add tests, keep the better numbers:
  `python3 tools/check_tests.py --coverage .local/cover/*/lcov.info --write`
  (with the Bun version GitHub uses, the script says which, because another one counts lines differently)

Coverage counts lines that ran, not results that were checked, so it is a floor and not a goal. Screens
(`.tsx`) are not in it: the UI suite is what tests them.

## 3. The UI suite

On GitHub six computers share it: `run.py --part 2/6` does the second part, `--join` puts the checklists together. A part
that didn't finish is a fault. On your own computer leave both out.

A real browser goes through what a person does, on a computer's screen (1280 × 900) and a phone's (400 × 844),
with made-up households, a sheet in memory and no lasting storage, as inside Muse. Four parts:

- **Flows** (`tests/ui/flows/`): setting up with one or two currencies, joining, purchases, budgets, goals, pay,
  recurring charges, accounts, banks, files in and out, rules, reports, Settings, getting around. After every
  step the screen is looked at too: no error, nothing cut off, no broken words.
- **Pages** (`tests/ui/pages.py`): every page × both screens × light and dark × a household in the US, one in
  India and a new one with nothing in it. Seven checks for each: opens with its title, no broken numbers, fits,
  readable contrast, every control has a name, big enough to touch, scrolls to its end.
- **Every width** (`WIDTH`, `tests/ui/crawl.py`): every page of the three households at eleven widths from 320 to 2,400
  pixels. Nothing past the edge, no word cut off, no words over others, the page in the middle, one main button in a row.
- **Every button** (`PRESS`, the same file): each kind of button on each page is pressed once, on a page just opened.
  It has to do something, without an error; its form has to fit, take the keyboard, and close with Escape.

```bash
pip install playwright                         # once; it uses your Chrome, or: playwright install chromium
python3 tests/ui/run.py --list                 # the written specification: every flow, step by step
python3 tests/ui/run.py --quick                # all flows; for one household the pages in the light look, seven widths, and every button on a phone
python3 tests/ui/run.py                        # everything
python3 tests/ui/run.py --only DAY,SET-JOIN    # some flows; also --screen phone
python3 tests/ui/run.py --only WIDTH,PRESS     # every width and every button
```

It ends with the **UI test score** and writes to `.local/ui/`:

| File | What is in it |
| --- | --- |
| `checklist.csv` | A row for every check: area, flow, step, screen, look, household, passed or not, and why |
| `score.md` | The score, one for each area, and what did not pass |
| `*.png` | The screen after each step, and every page. Look at the ones you changed |

**The score** is the part of the checks that passed, from 0 to 100, rounded down: 99.9 means that something is
wrong. A step that could not be reached because an earlier one failed counts as not passed. It says that these
checks passed, no more. It can't say that a screen is beautiful or that a sum nobody wrote down is right.

**When it runs:** `--quick` on each pull request that touches the app; everything for a pull request to a
release branch and in the release itself. The score is on the run's page on GitHub, the checklist and pictures are
its files. A release needs 100 and keeps its checklist beside the archive.

**When it fails:** look at the picture of the step and the reason. If the app is wrong, repair the app. If the
app was changed on purpose, change the step in the same pull request. Don't weaken a check to get past it.

### Writing a flow

```python
@flow("DAY-OWED", "Purchases", "Money somebody will pay back")
def owed(t, me):
    with t.step("Open “Owed to you”"):
        t.budget(me)                       # a budget to start from, where setting up is not the question
        me.go("Owed to you")               # by the menu, as a person does
        me.sees("Nothing is owed to you")
```

- The words of a step are the specification: what a person does and what they then see.
- One step, one thing. Go by the menu where the way there matters, `me.jump(...)` where it doesn't.
- Find things by the words on them. If that is not possible, the app is missing a name: add it there.
- Check the screen with `me.sees(...)`, and what was kept with `me.data()` and `me.saved()`.
- `t.clock("2027-01-01T18:00:00Z")` sets the day for the app and its server: the new year, the end of a month.
- `each={...}` runs a flow for several countries or files, `bank=True` gives it a made-up bank,
  `t.partner()` opens a second person's app.

## 4. The storm: random changes on a sheet that fails

`tools/local/storm.ts` lets two people make dozens of random changes on a made-up budget: purchases, splits, amounts,
renames, goals, balances, rules, and Undo of any of them. In four ways: Google answers (`plain`), it fails or its answer
gets lost (`fail`), somebody sorts the sheet meanwhile (`hand`), both change things at once (`two`). Afterwards the app,
the sheet and the other person's app have to say the same, each Undo has to bring back what was there, and nothing may
be stuck. `storm.test.ts` runs two households each way before every push. After a change to saving, Undo or the queue run more:

```bash
LOCAL_SAVE=1 tools/local/run.sh bun tools/local/storm-run.ts fail 1 60 40    # way, first and last household, changes each
```

The same number gives the same household again. A fault gets a small test of its own in `undo.test.ts` before it is
repaired. A new action that changes something goes into `change()` in `storm.ts`.

## 5. By hand, in Muse

`tests/ui/by-hand.csv` lists what the computer's copy can't prove, each with what to do and what to see. Do it on a
test copy with made-up data (RELEASES.md, "A test copy of main"), never on somebody's budget.

```bash
python3 tests/ui/by_hand.py                                         # the list and its state
python3 tests/ui/by_hand.py HAND-07 pass --by Muse --commit 1a2b3c4 # write down a result
```

A result holds for the version it was seen on; when the app's screens change it is asked for again. For a pull
request do the lines it touches. For a release do all of them. They are counted apart from the score.
