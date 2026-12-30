# For coding agents

Read [docs/DEVELOPER_GUIDE.md](docs/DEVELOPER_GUIDE.md) before you change anything, then
[docs/SPEC.md](docs/SPEC.md) and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Open work is in
[TODO.md](TODO.md). What follows are the rules agents get wrong most often.

- **One chat leads.** The owner has one Claude chat that plans, releases and keeps TODO.md and the shared doc. Any other
  chat first looks at the open pull requests, does the one thing it was asked in one pull request, and stops there: no
  release, no record of a release, no entry in the doc. If a pull request for it is open already, say so instead of making another.
- **Set up first:** `tools/setup.sh`. It switches on the checks before each commit and push.
- **Never push what fails.** `tools/check.sh` must say "All good". No `--no-verify`. If you write through
  GitHub's API, wait for green checks before you ask for a review.
- **Write it down first.** What the owner asks for in a chat goes into `docs/SPEC.md`,
  `docs/DECISIONS.md` and `TODO.md` before it is built, in the same pull request at the latest.
- **Every change brings its test** ([docs/TESTING.md](docs/TESTING.md)): sums and saving a unit test, anything a person
  taps a step in `tests/ui/flows`. After a change to a screen run `python3 tests/ui/run.py --quick`.
- **Do the task yourself** on the screen you changed, with the questions of docs/TESTING.md, "Is it pleasant to use?". A new form goes
  into `FORMS` in `tests/ui/flows/feel.py`.
- **Look at the screen** you changed, wide and at 400 pixels. Tests don't see a stray character.
- **Never touch the branch `notices`** without the owner's word for that very change: everybody sees it at once
  ([docs/MESSAGES.md](docs/MESSAGES.md)).
- **Never push to `main` or `release/...`.** Pull requests only, approved by somebody else for the
  exact commit. Delete your branch once it is merged.
- **A merge is not a release, and nothing installs by itself.** Don't build or install any copy, cut a
  release or touch the live app or sheet without the owner's word.
- **A hotfix** goes to `release/X.Y` with the next version and is cherry-picked into `main` the same day
  (`docs/RELEASES.md`). The version line in `build.ts` says "main" on `main`, always.
- An action reads the sheet with `readTab` (mirror plus waiting changes). Only the drain, the
  refresh and setup use `readTabLive`. A queued write to a record carries `row`.
- Money is whole cents. Calculations go in the pure modules, with a test.
- Never put real household data, a sheet id or a key in any file.
- When the platform refuses something the checks let through, add it to `tools/check_platform.py` and to
  the guide.
