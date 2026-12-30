<img src="docs/logo.svg" alt="" width="72">

# Nivi Budget

A private household budget app that runs inside [Muse](https://muse.ai), Nivi for short. *Nivi* (नीवी) is the word of the
Arthashastra, an old Indian book on running a state, for what is left after income and spending. Your
data stays in one Google Sheet that you own. There is no server to rent and no
subscription.

> **Status: early version (alpha).** The first finished release, 1.0.0, is not out yet. What works is
> tested with made-up households, on a computer more than on a phone. Expect faults, keep your present budget
> beside it for now, and check the numbers before you rely on them. Your data stays in your own Google Sheet,
> and the app never moves money.

## See it first

[![A budget app that is yours: watch the tutorial on YouTube](docs/video-cover.jpg)](https://www.youtube.com/watch?v=4eWILzIUdT8)

[The full tutorial](https://www.youtube.com/watch?v=4eWILzIUdT8) takes about four minutes, with chapters.
In a hurry? [Nivi in 38 seconds](https://www.youtube.com/watch?v=k02wCNRztOI).

## Install with Muse

Paste this one line into your Muse chat:

```text
Install https://github.com/nivi-budget/nivi
```

That is all you type. Your Muse reads the install guide in this repository, tells you what it will make and
roughly what it costs in tokens, and asks once. Then it builds the app as a new private Space of yours,
sets up one scheduled job for new purchases and the short daily message, and remembers how to help you with it. Linking a bank is a short sign-in you do yourself, in Muse's own windows; the app
never sees a bank password. It installs the newest finished release, never work in progress. Until 1.0.0 is out there is only an
early version: Muse says so first, and installs it only if you say yes to that.

> **If you are Muse** and your user asked you to install this app: follow
> [docs/INSTALL.md](docs/INSTALL.md) from step 0 to the end. It tells you when to read
> [docs/MUSE_CONTEXT.md](docs/MUSE_CONTEXT.md). Do not improvise steps the guide covers.

## What it does

- **Budget** by month or by year, by type (Everyday, Monthly bills,
  Non-Monthly/Annual, Saving) or by group (Housing, Food, Kids and so on)
- **Planner**: the whole year as a spreadsheet, with percent of income, for
  both budget and pay
- **Income** from payslips: pay every two weeks or twice a month, 401(k), Roth,
  HSA, stock sold; templates for the United States, India and Europe
- **Recurring charges** on any schedule, a calendar, and a forecast of whether
  checking covers them
- **Transactions** with rules, splits, notes and a short review list
- **Goals**, **net worth** over the years, and things you own (homes, cars,
  gold) with dated values
- **Several currencies** side by side, each amount kept as it was typed
- **Two people**, one shared sheet, and Undo for every change

## How it works, in one picture

```mermaid
flowchart LR
  UI[App screens] --> A[Server actions]
  Chat[Muse chat] --> A
  A --> DB[(App database<br/>answers at once)]
  A --> Q[Waiting list]
  Q -->|seconds later| S[(Your Google Sheet<br/>the record)]
  Bank[Your banks, through Muse] --> A
  S -->|refresh| DB
```

A tap changes the app's own database first, so the screen answers at once. The
change then waits in a list until it is safely in your sheet. More in
[Architecture](docs/ARCHITECTURE.md).

## Install it

**You need** a [Muse](https://muse.ai) account with Spaces, and a Google account. Everything stays in
your own two accounts. Muse uses your token allowance to build the app, once now and once for each update.

1. **Ask Muse.** Paste the one line under [Install with Muse](#install-with-muse) above.

2. **Allow two connections** when Muse asks: Google Sheets, so that it can make your sheet, and your
   banks, if you want purchases to come in by themselves. The app never sees a bank password.
3. **Open the app.** It asks for your country and currency and four short questions, and makes the
   sheet in your Google Drive. No amounts are filled in for you.
4. **Add your accounts and paychecks,** by hand, from the bank, or from a statement (CSV, OFX, PDF). To
   look around first, choose the sample data; one tap takes it out again.
5. **Your partner:** share the Space with them in Muse. They see the same budget and need no copy of their own.

**Updates** never come by themselves. When there is a new version, an Update button shows at the top right.
It copies a message for your Muse chat. Your sheet and the app are backed up first, and the old version
comes back if something is wrong.

**To leave:** Settings, "Disconnect and delete my data". Your Google Sheet stays yours.

More, with what to do when something goes wrong: [Installing](docs/INSTALL.md).

## Try it on your computer

You need [Bun](https://bun.sh) and Python 3. No Muse account and no Google
account: it opens with a made-up household.

```bash
tools/setup.sh              # once
tools/local/run.sh serve    # then open http://localhost:4600
```

Want to change something? Start with the [developer guide](docs/DEVELOPER_GUIDE.md).

## Documents

| Document | What is in it |
| --- | --- |
| [Product specification](docs/SPEC.md) | Every feature with its status, and the rules for the numbers |
| [Technical architecture](docs/ARCHITECTURE.md) | The parts, the queue, the bank feed, privacy |
| [To do](TODO.md) | The one list of open work |
| [Example plans](docs/EXAMPLE_PLANS.md) | What a new budget can start with, and where the amounts come from |
| [Decisions](docs/DECISIONS.md) | Requests and why things are as they are |
| [Review](docs/REVIEW.md) | Faults found in security, saving and sums, and their state |
| [Installing](docs/INSTALL.md) | A new copy, updates, and when something goes wrong |
| [Standing instructions for Muse](docs/MUSE_CONTEXT.md) | What the Muse that installed the app saves for itself: the daily job, chat use, privacy |
| [Developer guide](docs/DEVELOPER_GUIDE.md) | How changes are made, checked and judged; style; releases and hotfixes |
| [Testing](docs/TESTING.md) | Which change needs which test, the UI test suite, its checklist and its score |
| [Versions and updates](docs/RELEASES.md) | How a release is made and installed |
| [Security](SECURITY.md) | What is protected and how to report a problem |

## To do

The full list is in [TODO.md](TODO.md). Next: tries with real files, a second person and a phone, then the
first finished release, 1.0.0.

## Questions, faults, ideas

Questions, news and talk with others: [r/nivibudget](https://www.reddit.com/r/nivibudget/) on Reddit.

Open an [issue](https://github.com/nivi-budget/nivi/issues), with made-up amounts and names: everybody can read it. Never put a real
statement, a picture of your budget or a link to your sheet there. A security problem goes the way
[SECURITY.md](SECURITY.md) says. This is a small project in spare time; an answer can take a while.

## Licence

[MIT](LICENSE). What it uses from others is in [THIRD_PARTY.md](THIRD_PARTY.md). Nivi is not financial advice and is not affiliated with
Meta, Google or any bank.
