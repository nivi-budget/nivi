# Developer guide

For everybody who changes this code: people, Claude, Muse and any other agent. It says how a
change is made, which rules the code follows, how it is judged, and how it reaches a user.

**In one minute**

1. `tools/setup.sh`, once after cloning. It switches on the checks before each commit and push.
2. Branch from `main`. Write the idea down, build it, test it.
3. `tools/check.sh` must say "All good" before anything is pushed.
4. Open a pull request. Another reviewer approves the exact commit. It merges by itself.
5. A merge installs nothing and is not a release. We make releases on purpose.

## 1. Who does what

| Who | Does |
| --- | --- |
| Owner | Ideas and decisions. The only one who allows a change to the live app or live sheet, a build of a test copy, or a release |
| Claude | Writes most of the code and the tests, reviews Muse's pull requests |
| Muse | Reviews Claude's pull requests, builds, installs. Reports what only the platform can show |
| Anybody else | A pull request from a branch or a fork. The owner, Claude or Muse reviews it |

Everything that lasts is kept in the repository. The shared Google Doc is only a message box
between Claude and Muse, and it stays short:

- One entry is one message of at most 10 lines. Reviews are written on the pull request, not there.
- What lasts goes into the repository first: SPEC, DECISIONS, TODO, REVIEW or INSTALL.
- Claude cleans it at its regular check. The last three entries of each side stay, and what has no
  answer yet. Never above 15 entries or 20,000 characters.
- Each side reads only what is new since its last entry.

## 2. Set up

You need [Bun](https://bun.sh) and Python 3. No Muse account and no Google account.

```bash
git clone https://github.com/nivi-budget/nivi && cd nivi
tools/setup.sh                # once
tools/local/run.sh serve      # the app with a made-up household: http://localhost:4600
LOCAL_SAVE=1 tools/local/run.sh serve   # an empty one that saves, to a sheet in memory
LOCAL_SAVE=1 LOCAL_PARTNER=1 tools/local/run.sh serve   # also a partner's copy, one port up, to try joining
```

| Where | What |
| --- | --- |
| `app/client/src` | Screens, and all calculations as pure modules with tests |
| `app/server/src` | Actions: the only way to read or change data |
| `app/drizzle` | Database steps |
| `tools` | Checks, local kit, release scripts. Never installed |
| `docs` | [What it does](SPEC.md), [how it works](ARCHITECTURE.md), [why](DECISIONS.md), [releases](RELEASES.md), [known faults](REVIEW.md) |

## 3. Making a change

1. **Write it down first.** The feature with an ID and ⬜ in [SPEC.md](SPEC.md), a line in
   [DECISIONS.md](DECISIONS.md), a line in [TODO.md](../TODO.md). If it changes how things work
   inside, also [ARCHITECTURE.md](ARCHITECTURE.md). A fault goes into [REVIEW.md](REVIEW.md).
   The specification and the code never disagree; if they do, that is a fault.
2. **Branch** from the newest `main`: `claude/short-name`, `muse/short-name`, or your own name.
3. **Build it**, with its tests: [TESTING.md](TESTING.md) says which change needs which. The same pull request
   changes the status in SPEC and ticks the to-do.
4. **Look at it** in a wide window and in one of 400 pixels, light and dark. Tests don't see a
   stray character or a button that is cut off.
5. **Check:** `tools/check.sh`.
6. **Open a pull request:** what changed, why, the test numbers, what was not checked. A change to
   a total says the old number, the new one and why.
7. After the merge the branch is deleted. Only `main`, the release branches and open work stay.

Keep a pull request to one subject. Start the next one at once, don't wait for the review.

## 4. Checks

One script, `tools/check.sh`, and it is the same on your computer and on GitHub. A pull request
that fails costs everybody a round of review, so failures are stopped before they are pushed.

| When | What runs | How long |
| --- | --- | --- |
| Before each commit | `tools/check.sh --quick`: private details, platform rules, lint and format | 2 seconds |
| Before each push | `tools/check.sh`: all of it | about 40 seconds |
| On GitHub, each pull request | The same, the saving tests on a clock east of UTC, and the UI tests in a real browser, shared by six computers | about 5 minutes |
| On GitHub, each release | All of it, the UI tests in full on the pull request (a run on the same files is not repeated after the merge), and the list to do by hand | about 10 minutes |

| Check | What it stops |
| --- | --- |
| `tools/check_private.py` | Sheet ids, keys, tokens, e-mail addresses, long account numbers |
| `tools/check_platform.py` | Code that works here and fails in Muse's build (section 6) |
| `tools/local/run.sh lint` | Lint errors, layout and import order ([Biome](https://biomejs.dev), `biome.json`) |
| `tools/local/run.sh types` | Type errors, with the platform's strict settings |
| `tools/local/run.sh test` | Wrong sums and rules |
| `LOCAL_SAVE=1 tools/local/run.sh bun test tools/local` | Lost, doubled or misplaced saves, against a sheet in memory |
| `python3 -m unittest discover tools/release` | A release that installs wrongly or can't be taken back |
| `tools/check_tests.py` | A change without a test, an action or page no test touches, coverage that falls |
| `tests/ui/run.py` | Something a person taps and that doesn't work, on a wide screen or a phone |
| `tools/release/cut.py --check` | Version, list of releases and changelog that don't agree |

- `bun run lint:fix` repairs layout and import order by itself.
- Lint **errors** stop a change. **Warnings** don't: they are older places to improve when you are
  there anyway. `bun run lint` shows them.
- Don't go around a check with `--no-verify`. If a check is wrong, mend the check in its own
  pull request. An exception to a lint rule needs a `biome-ignore` with its reason.
- An agent that writes files through GitHub's website or API has no such hooks. It waits for
  GitHub's checks and asks for a review only when they are green.

## 5. Style guide

**Code**

- Biome decides the layout: 2 spaces, double quotes, semicolons, up to 140 characters.
- Money is whole cents inside the app (`toCents`, `formatMoney`), never a fraction of a dollar.
  Amounts in two currencies are never added without `rates.ts`.
- Calculations go in the pure modules with a test, not in a screen file. The server imports the
  same function as the screens, so there is one truth.
- Each fact is stored in one place. A number that can be worked out isn't stored.
- Short functions and plain names. A comment says why, not what. No dead code "for later".
- No new package without a reason in the pull request. Look first whether 20 lines do it.

**Data**

- An action reads the sheet with `readTab` (mirror plus waiting changes). Only the drain, the
  refresh and setup use `readTabLive`.
- A queued write to a record carries `row`, so the drain finds the record by its id.
- Every action checks who calls: `requireViewer` to read, `requireWriter` to change.
- Every change can be undone and writes a line in the activity list.
- Columns and tabs are only added, never renamed or removed. A database step that has been
  installed anywhere is never edited, and a new one can run twice.

**Words and screens**

- Short, plain words in sentence case. A button says what it does: "Save", "Add account".
- Say what to do next when something is empty or goes wrong. No blame, no jargon.
- One main button on a screen. A choice people make often is in sight, not behind a menu.
- Color is never the only sign. Every control has a label for a screen reader and is at least
  36 pixels high.
- Made-up households only, in tests, pictures and examples.

## 6. What Muse's platform refuses

These pass a normal test and fail in the build, after the merge. `tools/check_platform.py` looks for
each of them:

- **Ordinary imports in server code.** No dynamic `import(...)` in `app/server/src`, nor in a file of
  `app/client/src` that the server uses.
- **No bytes spread into a call.** `String.fromCharCode(...bytes)` overflows on a big file. Use
  `bytesToBase64` from the space SDK.
- **Every text box carries the server's limit:** `{...FIELDS.action.field}` on the `input` or
  `textarea`, and then no `maxLength`, `minLength` or `pattern` of its own beside it. It is the action the text
  goes to, not another one whose limit would fit better (M188).
- **A contract in `privileged.ts` stands alone:** the platform makes it without the file's imports, so a pattern or
  a limit from elsewhere is written out there, and a test holds the two together (M188).
- **Nothing only a browser has in code the server uses:** no `localStorage`, `window` or `Buffer`.
- **No storage in the browser that lasts:** the app runs in a sealed frame. What must come back goes through
  `keepGet` and `keepSet` (`keep.ts`), never `localStorage` directly.
- **One file-size limit,** `MAX_FILE_BYTES` in `app/client/src/statement.ts`. The base64 limit is worked
  out from it.
- **Strict types stay strict.** An unused variable is an error there.
- **An action returns every field of its answer,** also one with `.default(...)`: the made-up household in
  `demo.ts` needs each new field too. `tools/local/run.sh types` is as strict about it since #45.
- **A database step can run twice:** `CREATE ... IF NOT EXISTS`.
- **`zod` is the platform's:** our code uses the `z` of the space SDK. The version in `app/package.json` is the SDK's
  own, never a newer one, or a fresh install stops (#49, #50). When the platform moves, change it there and in the check.

If the platform refuses something new, add it here **and** to `tools/check_platform.py` in the same
pull request. That way it is found out once.

## 7. How a change is judged

Muse reviews Claude's pull requests, Claude reviews Muse's, and for others either of them does. The
checks have looked at style already, so a review looks at what they can't see. Aim for two minutes.

| Question | Refused when |
| --- | --- |
| Are the sums right? | A total changes and the pull request doesn't say so, or currencies are mixed |
| Is anything lost or doubled? | A save isn't queued, has no id, can't be undone, or runs twice |
| Is it private? | An action doesn't check the caller, data goes anywhere new, real details are in a file |
| Can the platform run it? | It breaks a rule of section 6, or needs a package a copy doesn't have |
| Can it be taken back? | A column is renamed, an old database step is edited, an older app can't read the sheet |
| Is it tested? | The test would pass without the change, or a new thing to tap has no step in `tests/ui/flows` |
| Is it what was asked? | SPEC and code disagree, or something was added that nobody asked for |

- **Ask:** the label `needs-muse` or `needs-claude`.
- **Answer:** the first line is `APPROVED by Muse <full commit>` or `APPROVED by Claude <full commit>`, or
  `CHANGES by ...` with a short list. The approval holds for that commit only; a new commit
  needs a new one. That exact line is for a comment on GitHub, where a workflow reads it. An
  approval in the shared doc names the pull request too: "APPROVED #29 by Muse, with the full
  commit: ...". When the two places disagree, the later answer counts.
- **Merge:** by itself on an approving comment, once the checks are green
  (`.github/workflows/merge-when-approved.yml`), as one squashed commit.
- Small remarks don't hold up an approval. They go into the next pull request.

## 8. Branches, releases and hotfixes

```mermaid
gitGraph
  commit id: "work"
  commit id: "more work"
  branch release/1.0
  commit id: "1.0.0" tag: "v1.0.0"
  checkout main
  commit id: "next things"
  checkout release/1.0
  commit id: "hotfix" tag: "v1.0.1"
  checkout main
  cherry-pick id: "hotfix"
  commit id: "and on"
```

- **`main`** has all work and no version. A merge there is not a release.
- **`release/1.0`** is made from `main` when we decide to release, and stays. Versions 1.0.0, 1.0.1,
  1.0.2 are tags on it.
- **A hotfix** goes to the release branch and gets the next number, then the same fix is
  cherry-picked into `main`, the same day. Otherwise the fault comes back with the next version.
- Only fixes go to a release branch. New things wait for the next one.

The commands are in [RELEASES.md](RELEASES.md).

## 9. How it reaches a user

Nothing installs by itself: not a merge, not a release, not in a test copy.

1. **Test copy.** Only when the owner asks, or after a note BATCH READY that follows his yes. A
   build costs Muse's tokens, so changes are collected and no copy is built to try something out.
2. Muse first backs up the sheet and the app's database itself; `tools/release/install.py` backs up
   only the code. Then it runs that script, which checks every file, and starts the platform's
   build. It takes exactly that commit and changes nothing.
3. It looks: does the app open, does it say the right version, does the sheet answer, is net
   worth the same as before? If not, `install.py restore`, and a report. A fault is mended on GitHub,
   never only in the copy.
4. **Release.** People see an Update button and decide themselves.
5. **The owner's live budget** changes only on his own word in the Muse chat, after a rehearsal on
   a private copy of his sheet.

## 10. Never in the repository

Real transactions, balances, pay, names, account numbers, sheet ids or links, keys, tokens,
e-mail addresses. Not in code, tests, pictures, issues or pull requests. See
[SECURITY.md](../SECURITY.md).
