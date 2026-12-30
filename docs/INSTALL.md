# Installing

A person pastes one line into the Muse chat, the one under
[Install with Muse](../README.md#install-with-muse). It leads here. This page is what Muse follows from
start to end, and where to look when something goes wrong.

## A new copy

For Muse. Every step says how to tell that it worked. If one fails, say which and stop: a half-made copy
that you name is better than a guess.

**0. Look first.** An install can break off, and a person can ask twice. Look for a Space made from this
repository, a scheduled job for it and your own notes about it. If you find one, say so and ask: go on with
it, update it, or make a second budget? Never make a second Space, sheet or job by yourself. Going on means:
start at the first step below whose sign is missing.

**1. Find the version.** Read `releases.json` on the branch `main`, whatever branch you are reading now, and
take the newest one **without** `-alpha`. From here on read everything, this guide too, from its tag `v<version>`,
and take no other file from `main`: that is work in progress. The install script refuses anything else.
Only this list comes from `main`: it names the exact commit of each release, which is known only after the release is made,
so the released files can't hold their own.
- The person named a version, or asked for a try-out: that one. A try-out needs `--early` in step 5.
- Only versions with `-alpha`: there is no finished release yet. Say that in the first line of step 2: "There is only an early
  version. It can have faults; keep your present budget beside it." With a clear yes to that, take the newest `-alpha`, with
  `--early` in step 5. Without it, stop.
- No `releases.json`: say so and stop.
- A copy of the workshop's `main` is a test build, and only the owner of this project asks for one. For him:
  [A test copy of main](RELEASES.md#a-test-copy-of-main).
- You can't read the repository: say so and stop. Never take the app from another address.

**2. Say what you will do, and ask once.** In a few lines:
- a new private Space with the app, shared with nobody, and later one new sheet in their Google Drive
- one scheduled job in their Muse: every morning it asks the bank for new purchases and sends a short
  message. If they like, it runs every few hours and only looks for new purchases in between. Every run
  is one of your runs and costs tokens, so mornings only is the start
- once a day, in the morning run, suggestions where purchases belong. They can leave this out
- what it costs, as an estimate and called one: the build once, and the runs each day, in tokens
- what they do themselves: allow Google, and their banks if they like, in Muse's own windows

One yes covers what you named, and nothing else. *Worked:* they said yes, and you know whether they want
the few-hourly look and the suggestions.

**3. Make the Space,** private, with your own tools. The person's yes of step 2 is enough; they only tap in the
platform's own windows for signing in and for permissions. Keep the platform's own version in its `space.json`; the name is up to the
person. The address must not end in `-demo`: that shows a made-up household and saves nothing.
*Worked:* it exists, and nobody else has access.

A new Space brings an empty database of its own. Its list of steps makes the app skip most of its own, and
the first build then fails its check. Delete that empty database before step 7. **Only in the Space you made
just now,** which never held anything: never in a copy that a person has opened.

**4. Packages.** `app/package.json` of the release says which packages and versions. Ask for exactly those versions, all of them in one go: `install.py plan` names under `packages` each one that is missing or there in another version.
- `@hatch/space-sdk` stands there with a path of one machine, which you never copy: it is the platform's own library. A new Space already has the right entry; keep it.
- All the others come from the public package registry, `lucide-react` (the icons) too.

The platform asks the person to allow the packages, on a card. Tell them it is coming, and stay until they
tapped: a card without an answer runs out and installs nothing. Then ask again: a card belongs to one attempt, runs out after about ten minutes, and a tap on an old one does nothing.

*Worked:* the platform lists every package named there.

**5. Get the files,** from the tag: `releases/<version>.json`, `tools/release/files.py` and
`tools/release/install.py`, `releases.json` from `main`, then `install.py plan` and `install.py apply ... --first`, as in
[What an update does](RELEASES.md#what-an-update-does).
- Public repository: the archive of the release. It holds the app, these guides and the install script, no tests or
  developer tools. If your own security check warns about it all the same, stop, show the person its words, and go on only
  with their clear yes. Never talk them into it, and never look for a way around the check.
- Private, for its owner: only the files `plan` names, through your GitHub connection, one call each: about
  145 calls and 13 minutes, so say that it takes a while. The names in the list start inside `app/`; in the
  repository put `app/` in front.

*Worked:* `plan` names no file any more. Each was checked against its checksum.

**6. Fonts.** A new Space has none. They are among the files of step 5, in `client/src/assets/fonts/`.
*Worked:* the ten `.woff2` files named at the top of `client/src/theme.css` are there.

**7. Build** the source exactly as it stands, and run the database steps. *Worked:* the build finished,
the app opens on its first question, and it is still private. `getRelease` says the version when you ask in the
chat with the person; a background run is refused ("This budget is private"), and that is right.

Then prove the build took the release as it stands, before this copy may be marked built or checked:
run `install.py plan` once more, for the same release and the same list from `main`. It must come back
fully empty — nothing under `fetch`, `remove` or `extra`, and `packages` empty. A plan that still names
a file or a package means the copy is not the release: mend that first. Only an empty plan earns the
marks (`install.py mark --step built` and `--step checked`).

**8. Hand over for the first run.** Only the person can do this one: the app lets nobody else make the sheet.
Give them the link and say what comes: a new budget or their partner's, country and money, four questions, then Google, then the bank if they want it. Never ask for a password or a code in the chat. *Worked:* `getBootstrap` says it is
connected to a sheet. If the person stops here, save step 9 anyway and finish when they come back.

**9. Remember it.** Follow [MUSE_CONTEXT.md](MUSE_CONTEXT.md): save the instructions and the short note
about this copy. *Worked:* asked "what do you know about Nivi?", you can answer from your notes.

**10. Make the job,** one for this copy, as MUSE_CONTEXT.md describes, with only what they said yes to.
*Worked:* it is in the list of scheduled jobs once. Run it once now and look at the result.

**An early version** also goes on the Early channel, or it never hears of the next one: in this chat with the person call
`chooseRelease` with `channel: "early"`. When 1.0.0 is installed, set it back to `stable` unless they want to stay.

**11. Suggestions,** if they said yes to them: call `setMuseHelp` with `on: true`, in this chat, never in a
scheduled run. Save what it returns in one file of its own. If they said no, call it with
`on: false`. *Worked:* `getMuseHelp` says `on` or `off`.

**12. Close with one short message:** where the app is, that they can use it by tapping or by asking you here,
when the job runs, that the data is in their own Google Sheet, and how to stop it: "Pause the Nivi job".

## The first run

| Step | What happens |
| --- | --- |
| A new budget, or join one? | Whoever joins gives the link of the sheet and is done: the rest is in the sheet. The partner finds it under Settings, "Google Sheet", and must share the sheet with them as an editor |
| Country and currency | Guessed from the time zone; the person confirms or changes each line |
| Four questions | Rent or own, car, kids, pets: they switch the fitting categories on |
| The sheet | Made in the person's Google Drive, called `__Nivi_Budget` unless they type another name |
| First steps | Accounts, paychecks, monthly amounts, and one message that lets Muse suggest where purchases belong. Or sample data, taken out in one tap |

## Removing it

When the person asks. Say what goes and what stays, and wait for a yes:

1. Pause the scheduled job, then delete it.
2. In the app: Settings, "Disconnect and delete my data". The Google Sheet stays; it is theirs.
3. Delete the instructions, and the note about this copy.
4. The Space and the sheet: only if they ask for each by name.

## Updating

Only when the person asks, with the Update button or in words. The steps are in
[What an update does](RELEASES.md#what-an-update-does): back up, check every file, build, look, and
the way back.

## When something is wrong

| What you see | What to do |
| --- | --- |
| "This budget is private" | You are not signed in to Muse as somebody the Space is shared with |
| "This sheet uses a newer layout" | Your partner has a newer version. Update this copy too; nothing was changed |
| "A bank wants you to sign in again" | Open "How to fix it" on that notice. The other banks go on |
| Saved here but not in the sheet | Settings, Google Sheet: what waits and what failed. It tries again by itself |
| The app asks for access to the web, on its first opening | It reads three public addresses: the list of versions and the messages of this project on GitHub, and exchange rates from Frankfurter. It sends nothing about the person. Without it the budget works, but hears of no update |
| The app doesn't open after an update | Tell Muse: "Put the version before the update back." The backup is there |
| A new copy shows a made-up household | The address of the Space ends in `-demo`. Make one with another name |

Report a fault as an issue, without real amounts, names or pictures of your budget. A security
problem goes the way [SECURITY.md](../SECURITY.md) says.
