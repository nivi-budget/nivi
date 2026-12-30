# Contributing

Everything is in the [developer guide](docs/DEVELOPER_GUIDE.md): set up, style, checks, how a
change is judged, releases and hotfixes. The short version:

1. `tools/setup.sh` once, then branch from `main`.
2. Write the idea into [docs/SPEC.md](docs/SPEC.md), [docs/DECISIONS.md](docs/DECISIONS.md) and
   [TODO.md](TODO.md) first.
3. `tools/check.sh` says "All good" before you push.
4. Open a pull request with one subject. Another reviewer approves the exact commit.
5. Never put real household data, a sheet id or a key in any file, issue or pull request.

From outside the project, work in a fork of [nivi-budget/nivi](https://github.com/nivi-budget/nivi) and open the pull
request there. Its `main` holds only versions that are out, so yours isn't merged there: one of us reviews it, carries it
into the workshop, thanks you by name in the notes of the version it comes in, and closes it then
([two repositories](docs/RELEASES.md#two-repositories)). For something bigger, open an issue first.
What you send comes under the [MIT licence](LICENSE) of this repository.
