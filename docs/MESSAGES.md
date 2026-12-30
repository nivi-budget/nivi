# Messages to everybody, and feedback from them

`messages.json` on the branch `notices` of the public repository, `nivi-budget/nivi`, is what every installed copy reads, once a day when it is
opened. A change there shows without a release. That is why it has a branch of its own, with
nothing else on it: only the owner changes it, by hand, on GitHub's page of the file. No pull request
goes there and no robot merges there, so a slip in a review of `main` can't put words on
everybody's Home or send feedback elsewhere.

Once the repository is public, lock it: Settings, Rules, Rulesets, New branch ruleset, for the branch
`notices`: "Restrict updates", "Restrict deletions" and "Block force pushes", with only the owner's
role in the bypass list. Give nobody else that role. An assistant that works with the owner's
account counts as the owner to GitHub: it leaves this branch alone unless he asks for that change.

## What people see at the top of Home

1. **A new version.** Nothing to write: it comes from `releases.json` and shows its first three lines
   with "Update the app". Muse installs it after the person sends the copied message
   ([RELEASES.md](RELEASES.md)).
2. **Messages**, three at most, warnings first. Each can be put away, for good.

```json
{
  "id": "2027-01-bank-pause",
  "kind": "warning",
  "title": "Bank purchases may arrive late today",
  "text": "Nothing is lost. They come in by themselves.",
  "button": { "label": "Read more", "open": "https://github.com/nivi-budget/nivi/issues/1" },
  "from": "2027-01-10",
  "until": "2027-01-12",
  "eligibility": { "countries": ["India", "United States"], "rollout": 10, "maxVersion": "1.1.0" }
}
```

| Field | What it may be |
| --- | --- |
| `id` | Needed, and never used before: start it with the day. Somebody who put away an old message with the same id would never see the new one |
| `kind` | `info` and `news` are green, `warning` is orange, `offer` is white and says "Offer" |
| `title`, `text` | Plain text, up to 80 and 300 characters |
| `button.open` | `update`, `feedback`, `invite`, `refer`, or an https address, whose site is shown beside it. It can be left out |
| `from`, `until` | First and last day. Without `until` it stays until it is put away |
| `eligibility` | Who sees it, below. Without it, everybody |

The bell at the top right has the list of all messages that were for this copy, as long as they stand in the
file: also those put away and those that are over, marked so. Taking one out of the file takes it out of
the list. What somebody saw or put away is kept in their copy, for each person, and sent to nobody.

### Who sees it

| Condition | What it means | Left out |
| --- | --- | --- |
| `countries` | The household's country is in the list, as in `["India", "United States"]` | All countries |
| `rollout` | 0 to 100: so many of a hundred copies. 0 is a draft that nobody sees | 100 |
| `group` | A name of your own. Messages with the same one reach the same copies first | A new draw for each message |
| `minVersion`, `maxVersion` | From this version, up to that one | All versions |

All conditions have to hold. For a careful start, begin with 5 or 10 and raise the number: whoever has
the message keeps it, others join. Each message draws anew, by its id: ten messages at
10 reach ten different tenths. To reach the same households again, for a second part of something, give both
the same `group`. Two partners with a copy each can fall on different sides. It
is a share of copies, not a count: with few users 10 can mean nobody.

A condition that can't be read, or that a copy is too old to know, hides the message there. So a new kind
of condition never turns a message for a few into one for everybody.

### Countries

By name, in any case, or with two letters: `India`, `INDIA` and `IN` are the same. A name the app doesn't
know is left out; if none is left, nobody sees the message. These are the ones the app has:

Argentina, Australia, Austria, Bangladesh, Belgium, Brazil, Bulgaria, Canada, Chile, China, Colombia,
Croatia, Cyprus, Czechia, Denmark, Egypt, Estonia, Finland, France, Germany, Greece, Hong Kong, Hungary,
Iceland, India, Indonesia, Ireland, Israel, Italy, Japan, Kenya, Kuwait, Latvia, Lithuania, Luxembourg,
Malaysia, Malta, Mexico, Nepal, Netherlands, New Zealand, Nigeria, Norway, Pakistan, Peru, Philippines,
Poland, Portugal, Qatar, Romania, Russia, Saudi Arabia, Singapore, Slovakia, Slovenia, South Africa, South
Korea, Spain, Sri Lanka, Sweden, Switzerland, Taiwan, Thailand, Turkey, United Arab Emirates, United
Kingdom, United States, Vietnam.

**Each copy decides for itself.** The file is the same for all, the country and the drawn number never
leave the app, and nobody can see who saw or tapped what. An offer always says that it is one. It may be for a
country, never for what is in a budget. There is no condition for gender or anything else about a person: the
app doesn't know it, and won't ask for it to choose messages.
After each change GitHub checks the file by the rules on `main` and puts a green tick or a red cross beside
it. A cross warns and undoes nothing: a message with the slip shows to nobody. To check before saving:
`python3 tools/check_messages.py path/to/messages.json`.

The branch shares no history with `main`. Never merge or rebase one into the other: it would bring the code
there and everybody's changes with it. It never falls behind either, since nothing of `main` is on it.

## Feedback

"Send feedback" and the Muse chat both use the action `sendFeedback`. It opens over the
page somebody is on. It sends the text, the kind, which page it is about, an email if one was typed and
the version of the app to a Google Form, whose answers land in a
Google Sheet of the project's owner. Without a form the page leads to GitHub instead.

Making the form, once:

1. Open [script.google.com](https://script.google.com), New project, paste
   [tools/feedback/create_form.gs](../tools/feedback/create_form.gs), press Run and allow it.
2. Open "Edit the form" from the log and see that anyone with the link may answer.
3. Put the `"feedback"` lines of its log into `messages.json` on the branch `notices`. The two links
   in the log are for the owner alone and go into no file.
4. Send one from the app and look for it in the sheet.

The address of the form is public, so anybody can write to it. If that becomes a nuisance, make a new
form and change the lines. A recording can't go along: Google Forms takes files only from people who
are signed in there. Whoever would rather speak uses the microphone of the keyboard, or tells Muse.
