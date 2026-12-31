# Versions and updates

How a version is made, how a copy of the app learns about it, and how it gets installed.
SPEC 4.14 lists the parts. Built: the version and the list of releases, Settings, "About",
the Update button with copy and paste, the scripts and the workflow. Not built: one tap
without the chat.

## In one minute

- `main` is where all work goes. It has no version number, and a merge there is never a release.
- Every few days, or when `main` is in a good state, we decide to make a release. It gets its own
  branch, such as `release/1.0`, and a tag on it, `v1.0.0`. A tag never moves.
- An urgent fix goes to that branch as `v1.0.1`, and the same fix goes to `main`.
- There is no finished release yet, only early versions (`-alpha`). Whoever installs one is told so first.
- Each copy of the app knows its own version and its exact commit, and shows both in
  Settings, "About". A copy built from `main` says "Test build".
- **Nothing installs by itself.** A merge builds nothing, and a release builds nothing. A copy
  changes only after the person asks for it: with the Update button, or in words.
- An update is one script plus one step by the person's Muse, which starts the build. Goal:
  under 5 minutes from the moment Muse starts.

- **A version that is out stays out.** It is never deleted, changed or given a second time; the next one gets
  the next number. The one exception was before anybody else had the app (DECISIONS, 2026-12-29).
- Test copies with made-up data take `main` (`cut.py --list`, then `install.py ... --test-build`). A person's
  real budget never does.

## Two repositories

| | The workshop | [nivi-budget/nivi](https://github.com/nivi-budget/nivi) |
| --- | --- | --- |
| What it is for | Work: branches, pull requests, reviews, tests | What people see and install |
| What is on `main` | All work, no version | The newest version that is out, and nothing newer but the README and the videos |
| Who signs | Whoever did the work | "Nivi Budget" |
| Where copies of the app look for versions and messages | no | yes |

`tools/release/publish.py` copies a version from one to the other, after the tag and the record in the workshop. In a
fresh clone it puts every file of the tag, as one commit; the next commit names that commit in `releases.json`, and a
workflow there sees that, puts the tag on it and makes the page with the archive. The commits differ from the workshop's, so the public list is a list of its own: it starts with the
first version made for it. The script stops when a file names the workshop's owner, when the version is there already,
and when a newer one is. Everything below is about the workshop unless it says otherwise.

## Version numbers

`v1.4.2` is major, minor, fix.

| Part | Goes up when | What the person sees |
| --- | --- | --- |
| Major, `v2.0.0` | The sheet's format changes, or something people know works differently | "Version 2", with what changes for them, and a backup first |
| Minor, `v1.4.0` | Something new | "What's new" |
| Fix, `v1.4.2` | Only faults are fixed | One line |

- `v1.5.0-alpha.1` is a try-out version. Only copies on the **Early** channel see it. All
  others are on **Stable**.
- The first release is `v1.0.0`: the version the owner's real budget moves to.
- The sheet has its own format number, `SETTINGS.schema_version`. A release says which
  formats it can read. That is what decides whether two people on one sheet can use
  different versions.

## Branches

| Branch or tag | What it is | How long |
| --- | --- | --- |
| `main` | All work, no version. Only merged pull requests | always |
| `release/1.0` | Version 1.0 and its fixes, nothing new. Only merged pull requests | as long as we fix 1.0 |
| `v1.0.0`, `v1.0.1` | Tags on `release/1.0`. What people install | always |
| `stable` | The newest finished release, and nothing else. The release workflow moves it; nobody works on it. Once 1.0.0 is out it is the default branch, so the plain link to the repository opens released code | always, from 1.0.0 on |
| `claude/...`, `muse/...` and others | One piece of work | deleted once merged |

One branch for each major and minor number, and tags for the fixes inside it. GitHub deletes a merged
branch by itself only after a merge by a person, so the merge workflow does it. "Delete merged branches" under
Actions clears what was left before that.

## The list of releases

One file, `releases.json`, written by the release script. The app reads it. `CHANGELOG.md` is
made from it for people. Both are written on the release branch and copied
to `main` after the tag. `main` has the full list: there every copy of the app looks.

```json
{
  "releases": [
    {
      "version": "1.1.0",
      "date": "2027-01-10",
      "sheetFormat": 3,
      "reads": [2, 3],
      "important": false,
      "new": ["Reports as Excel and PDF"],
      "fixed": ["Rupees were added to dollars in the daily message"]
    }
  ]
}
```

- The newest finished version is what Stable gets; a version with `-alpha` goes to Early only.
- `releases/1.1.0.json` lists every file of that release with its checksum, and the packages it
  needs. With it a script knows which files differ, and proves that they are the right ones.
- Going from version 3 to 5 is one step. "What's new" shows 4 and 5 together. Database
  steps run in order and are safe to run twice (`tools/check_platform.py` checks that).
- `important` is for a fault that can lose or show data. Only that puts a line on Home for
  everybody at once.

**Where the app reads it.** An app can't read a file from a private repository without a key, which must
never be in the app. So:

1. Public repository: the app's server reads the file itself, once a day. The request says nothing
   about the person or the budget.
2. Private repository: Muse reads `releases.json` with its own GitHub connection and hands it to
   the app (`setReleases`).

Both end in the same place, so the screens don't change.

## In the app

- **Settings, About:** version, build (the first 7 characters of the commit, a link to it on
  GitHub), sheet format, channel, when it was installed, "Check now", what's new, and all
  releases.
- **An update is ready:** a small "Update" button at the top right, on every page. It opens
  a sheet with what's new, "Copy the message" and "Later". Later hides the button for a week, or
  until the next release; Settings, About keeps it. No window opens by itself.
- **After an update:** one note on Home, "You're on version 1.2. See what's new".
- **It went wrong:** the old version stays, and the notice says so.

The build comes from the archive GitHub makes: a file marked `export-subst` in
`.gitattributes` gets the commit written into it by GitHub. Nobody has to type it. The same file names
what every archive leaves out, because an install doesn't need it: hooks, workflows, tests and developer
tools. To work on the code, clone the repository instead.

## "Update now"

An app can't open the Muse chat or put text into it, and Muse knows of no link that does
(M94). Muse also has no job that looks without using tokens: each look on a schedule is a run
of the agent and costs tokens, also when nothing is waiting. That leaves two ways:

1. **Copy and paste, the standard way.** The button copies "Update Nivi, my budget app, to version
   1.2.0" and says where to paste it. Muse starts at once, and nothing costs tokens while
   nobody updates.
2. **One tap, no chat, for those who want it.** The button leaves a request in the app's own
   database: version, who asked, when. Muse's agent job finds it at its next look, so with a
   look every 10 minutes it takes up to 10 minutes to begin. Only the owner's request counts.
   Off unless the person turns the job on, and the setting says that every look costs tokens.

If Muse gets a link that opens the chat with the text filled in, it replaces the copying.

## What an update does

One script, `tools/release/install.py`, does everything except starting the build. The build
can only be started by Muse's agent, with its own tool, and the platform bundles from source:
it doesn't take screens that were bundled elsewhere. So it is: script, build, script.

For Muse, step by step. `B` is a folder for backups outside the app, `S` the app's folder:

1. Read `releases.json` from `main`, and from the tag `v<version>` the file `releases/<version>.json`,
   `tools/release/files.py` and `install.py`. The release must read this sheet's format.
2. Back up the sheet and the app's database, as before every build.
3. `install.py plan --space S --release <version>.json --list releases.json` names the files that differ (`fetch`), the
   ones a person changed here (`own`) and packages that are missing. Fetch the `fetch` files
   from the tag into an empty folder, with the same paths under `app/`. With a public repository,
   download the archive of the release instead.
4. `install.py apply --space S --release <version>.json --list releases.json --from <folder or archive>
   --commit <commit of the tag> --backups B`. It takes only a version of that list, from the commit the list
   names; a try-out also needs `--early`, and only when the person asked for one. It checks every file against its checksum before it changes
   anything, backs up the app's code, puts the files in place and writes down the times. The very
   first time in a copy it also needs `--first`.
5. **Muse's agent starts the build.** The platform bundles, validates and audits. That is the
   only check it insists on. The builder works from a request in words, so the request is: build the
   source exactly as it stands and change nothing. Afterwards `plan` must name no file to fetch;
   if it does, go to step 7. The tests are **not** run again: they passed on GitHub for exactly
   this commit, and that is what the checksums prove. Then `install.py mark --backups B --step built`.
6. Look: does it open, does `getRelease` say the version, does the sheet answer, is net worth the
   same as before? Then `mark --step checked`, and `install.py times --backups B` for the reply.
7. If anything is wrong: `install.py restore --space S --backup <file from step 4>`, build, and
   say so. Steps the database already took stay; older code reads a newer database.

The copy keeps its own `space.json`, `package.json`, fonts and whatever else isn't source.

Changes somebody made to their own copy are found in step 3, by comparing with the release
they installed. The script then stops and names the files. It never overwrites them in silence.

**How the script gets the archive.** Muse's connection to GitHub is not a sign-in that a
script can use, so from the private repository files come one call at a time. That is the slow
way. The choices:

| Way | What it means |
| --- | --- |
| The repository is public | No sign-in at all: the archive of the release |
| A read-only key for this one repository, kept by Muse and never in the app | Works while it is private. The owner makes the key and gives it to Muse himself |
| Neither | Muse fetches only the files that changed since the installed commit, through its connection |

While the repository is private the third way is used.

Anybody else needs, on his own side: access to the repository (public, or his own
connection), his consent to the build of his copy, his own sheet connection, and, only for one
tap without chat, a scheduled job with its token cost.

### Why a build takes 30 to 40 minutes now

Measured on GitHub on 2026-12-27: all checks together 40 to 70 seconds, of which types are 28,
lint 5 and tests 11. Downloading the whole source takes under a second (0.9 MB, 131 files in
the app).

The build of commit 837f515 on Muse. These are points in time that Muse can prove (M94), not
durations of single steps, because those were not logged:

| Time (PT) | What |
| --- | --- |
| 1:03 AM | Merged on GitHub |
| 1:18 AM | Backup folder made |
| 1:25 AM | Platform's record of the new build |
| 1:30 AM | Muse's answer written, about |

So 22 minutes to the finished build, of which 15 passed before the backup: waiting for the
next scheduled look (up to 10 minutes), reading, and starting.

**With the script.** Version 0.9.0 in the test copy, 2026-12-27 (M99), 27 files changed:

| Step | Time |
| --- | --- |
| Muse reads what to do, and reviews another pull request meanwhile | about 4 minutes |
| Fetch the 27 files, one call each | about 40 seconds |
| Check, back up, put in place | 0.7 seconds |
| The platform's build | about 3 minutes |
| From start to finished build | about 8 minutes |

The script itself takes no time any more. What is left is the platform's build, which nobody can
shorten, and Muse's reading, which is short when all it has to do is the update.

## Making a release

The owner decides that `main` is good enough; nothing here runs on a schedule.

**First it builds in Muse.** The very commit of `main` that is to become the version goes into a made-up copy as
[a test copy of main](#a-test-copy-of-main), and Muse says that it built and opened. That holds for a try-out too. The
checks on GitHub know the platform only through a stand-in (`tools/local/sdk`), and 1.0.0-alpha.2 passed them all and
didn't build. Only the owner's own word for that one version skips this step.

```bash
git fetch origin
git push origin origin/main:refs/heads/release/1.0     # the new branch, from main as it is
git switch -c claude/release-1.0.0 origin/release/1.0
python3 tools/release/cut.py 1.0.0 --new "..." --fixed "..."
```

Before that, the UI suite runs in full and everything on the list to do by hand has passed on that commit's
code ([TESTING.md](TESTING.md)). A try-out needs only the suite: it is made to do that list on. The workflow
checks both again, and puts the checklist and the score with the release.

**A finished version also needs a clean install first.** The last try-out is installed from its tag, with `--early`,
into a new, empty, private copy, and builds there without a repair by hand; afterwards `install.py plan` names nothing.
Only that shows what the platform's own package card and build do with a release.
- **It stops at the build:** steps 1 to 7 of [INSTALL.md](INSTALL.md). Nobody answers the setup, and the copy gets no sheet,
  no bank, no scheduled job and no suggestions. It opens on its first question, and that is all.
- **It runs on the last `-alpha`, never on the finished tag:** the merge of a finished version moves `stable` at once, so by
  then people would already get it. The finished version is the same app with another version line. Did anything else in
  `app/` change since that try-out: make one more try-out.
- The person taps the package card, so the owner knows beforehand. Write the result down as HAND-02.

The script writes the version into the app, adds the release to `releases.json`, makes `CHANGELOG.md`
and lists the files with their checksums. Commit, and open a pull request **to `release/1.0`**, approved
like any other. When the app changes before the merge, `cut.py --refresh` lists the files again; the checks
say so when it was forgotten. After the merge the workflow `release.yml` runs all checks on that commit
and makes the tag and the GitHub release, with the archive and its checksum. From then on that version
never changes. Then tell `main`, so that copies of the app hear about it:

```bash
git fetch origin && git switch -c claude/record-1.0.0 origin/main
python3 tools/release/cut.py --record origin/release/1.0     # list, changelog; not the version line
```

This also writes down the commit of the tag, which is the only one the install script takes. Until it is
merged nobody can install the version, so do it at once.

**Then to the public repository.** Until this is done nobody hears of the version:

```bash
git clone https://github.com/nivi-budget/nivi /tmp/public
python3 tools/release/publish.py v1.0.0 --to /tmp/public           # prepares it, to be looked at
python3 tools/release/publish.py v1.0.0 --to /tmp/public --push    # in a fresh clone: out
```

Look at Actions there: a minute later the tag and the page of the version exist. For a new video or better words in the
README no version is needed: `publish.py origin/main --words --to /tmp/public --push`.

A finished release also moves the branch `stable`. A try-out doesn't, and neither does a fix of an older line.
**Once, after 1.0.0:** the owner makes `stable` the default branch in GitHub's settings. Pull requests still go
to `main`: choose it, GitHub then proposes `stable`. A change to `merge-when-approved.yml` counts from the next
finished release, because GitHub takes that workflow from the default branch.

### What keeps work in progress out of people's budgets

| Somebody or some Muse... | Then |
| --- | --- |
| follows the guide | It installs the newest finished version from its tag |
| copies what the plain link shows | That is `stable`, the same finished version |
| tries to install `main` or a file that isn't in the release | The script refuses it and changes nothing |
| would get a try-out | Only when the person asked for it, with `--early` |
| has a copy of `main` | The app says "Test build" in Settings, About |

## A hotfix

For a fault in a release that can't wait for the next one. Only the fix, nothing new.

```bash
git fetch origin && git switch -c claude/hotfix-1.0.1 origin/release/1.0
# 1. mend it, with a test that failed before, and commit just that
# 2. then the version, as its own commit
python3 tools/release/cut.py 1.0.1 --fixed "..."          # --important if it can lose or show data
```

Pull request to `release/1.0`; the merge makes `v1.0.1`. **The same day, into `main`:**

```bash
git switch -c claude/hotfix-1.0.1-main origin/main
git cherry-pick <the commit with the fix>                    # not the one with the version
python3 tools/release/cut.py --record origin/release/1.0
```

If the fault is in an older branch that people still use, such as `release/0.10`, it gets the same fix
with its own number, `v0.10.2`. The checks refuse a version on the wrong branch, and any version on `main`.

A big release goes out as `-alpha.1` first: the test copy, then Early. The finished version follows after it has run
there for a few days, or at once for an important fix. The owner's own budget is updated only
when he taps.

## A test copy of main

To look at work before it is a release. The owner's standing word (2026-12-28): the one test copy with
made-up data, Nivi Alpha, follows `main`. After each merge to `main` GitHub posts the list of files on the
pull request (`python3 tools/release/cut.py --list` on that commit); Muse updates that copy from it, and Claude
then tries the change there itself. No other copy, and never a person's own budget. From there on it is "What an
update does", with that list in place of `releases/<version>.json`, the commit in place of the tag, and
`--test-build` in place of `--list`. Without that word the script refuses it.

## Order of work

1. Done: About page, version and build, the list, the Update button.
2. Done: the install script on the test copy, with the time of each step.
3. Done: `main` without versions, a branch for each release, hotfixes.
4. One tap without the chat, for those who want it.
5. The code becomes public with an early version (the owner, 2026-12-29); the app then reads the list itself.
6. `v1.0.0`: the owner's budget moves to it.
