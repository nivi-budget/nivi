#!/usr/bin/env python3
"""Prepares a release: tools/release/cut.py 1.2.0 --new "..." --fixed "..." [--important]

Only on a branch made from `release/1.2`. Writes the version into the app, adds
the release to releases.json, makes CHANGELOG.md from it, and lists every file
with its checksum in releases/. It goes through a pull request to `release/1.2`;
after the merge a workflow makes the tag. docs/RELEASES.md has the steps.

  cut.py --record origin/release/1.2   on a branch from main, after the tag: copies the
                    release into main's list, where every copy of the app looks
  cut.py --check    says whether these files agree (runs with every pull request)
  cut.py --list     the files of the code as it is, to build a test copy of main
"""

import argparse
import datetime
import json
import re
import subprocess
import sys
from pathlib import Path

from files import KEEP, app_files

ROOT = Path(__file__).resolve().parents[2]
APP, LIST, LOG = ROOT / "app", ROOT / "releases.json", ROOT / "CHANGELOG.md"
BUILD = APP / "client/src/build.ts"
MAIN = "main"  # what build.ts says between releases
VERSION = re.compile(r"\d+\.\d+\.\d+(-alpha\.[1-9]\d*)?")


def order(v: str) -> tuple:
    base, _, alpha = v.partition("-alpha.")
    return (*map(int, base.split(".")), 0 if alpha else 1, int(alpha or 0))


def read_list() -> dict:
    return json.loads(LIST.read_text()) if LIST.exists() else {"releases": []}


def sheet_format() -> int:
    return int(re.search(r"KNOWN_SCHEMA_VERSION = (\d+)", (APP / "server/src/actions.ts").read_text())[1])


def changelog(data: dict) -> str:
    out = ["# What changed", "", "Made from `releases.json` by `tools/release/cut.py`. Don't edit it by hand."]
    for r in data["releases"]:
        out += ["", f"## {r['version']} ({r['date']})"]
        for title, key in (("New", "new"), ("Fixed", "fixed")):
            if r[key]:
                out += ["", f"### {title}", "", *(f"- {x}" for x in r[key])]
    return "\n".join(out) + "\n"


def app_version() -> str:
    return re.search(r'VERSION: string = "([^"]+)"', BUILD.read_text())[1]


def check(branch: str) -> list[str]:
    data, bad = read_list(), []
    now, versions = app_version(), [r["version"] for r in data["releases"]]
    if branch == MAIN and now != MAIN:
        return [f'build.ts says {now}. On main it always says "main"; leave that line out when you cherry-pick.']
    if branch.startswith("release/") and now != MAIN and not now.startswith(branch.removeprefix("release/") + "."):
        return [f"{now} doesn't belong on {branch}."]
    if versions != sorted(set(versions), key=order, reverse=True):
        bad.append("releases.json: newest first, and each version once.")
    if now != MAIN and versions[:1] != [now]:
        bad.append(f"build.ts says {now}, releases.json starts with {versions[:1]}.")
    if (LOG.read_text() if LOG.exists() else "") != (changelog(data) if versions else ""):
        bad.append("CHANGELOG.md doesn't match releases.json.")
    bad += [f"releases/{v}.json is missing." for v in versions if not (ROOT / f"releases/{v}.json").exists()]
    if now == MAIN:
        bad += [f"{r['version']} has no commit in releases.json. Run cut.py --record." for r in data["releases"] if not re.fullmatch(r"[0-9a-f]{40}", r.get("commit", ""))]
    # Until it is tagged, the newest list of files must be the app as it is now.
    if not bad and now != MAIN and not tagged(now) and json.loads((ROOT / f"releases/{now}.json").read_text())["files"] != app_files(APP):
        bad.append(f"The app changed after {now} was cut. Run: python3 tools/release/cut.py --refresh")
    return bad


def record(ref: str) -> list[str]:
    """Adds what a release branch has and main's list doesn't."""

    def there(path: str) -> str:
        return subprocess.run(["git", "show", f"{ref}:{path}"], cwd=ROOT, capture_output=True, text=True, check=True).stdout

    data = read_list()
    have = {r["version"] for r in data["releases"]}
    new = [r for r in json.loads(there("releases.json"))["releases"] if r["version"] not in have]
    (ROOT / "releases").mkdir(exist_ok=True)
    for r in new:
        # The install script takes files from this commit and no other.
        r["commit"] = tag_commit(r["version"])
        if not r["commit"]:
            sys.exit(f"{r['version']} has no tag yet. Record it after the release is out.")
    for r in new:
        (ROOT / f"releases/{r['version']}.json").write_text(there(f"releases/{r['version']}.json"))
    data["releases"] = sorted([*data["releases"], *new], key=lambda r: order(r["version"]), reverse=True)
    save(data)
    return [r["version"] for r in new]


def save(data: dict) -> None:
    LIST.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n")
    LOG.write_text(changelog(data))


def file_list(entry: dict) -> str:
    package = json.loads((APP / "package.json").read_text())
    out = {
        "version": entry["version"],
        "sheetFormat": entry["sheetFormat"],
        "reads": entry["reads"],
        "packages": {**package.get("dependencies", {}), **package.get("devDependencies", {})},
        "kept": sorted(KEEP),
        "files": app_files(APP),
    }
    return json.dumps(out, indent=1) + "\n"


def write_files(entry: dict) -> None:
    (ROOT / "releases").mkdir(exist_ok=True)
    (ROOT / f"releases/{entry['version']}.json").write_text(file_list(entry))


def tag_commit(version: str) -> str:
    """The commit the tag stands on, or nothing. A tag with a message comes second, with ^{}."""
    r = subprocess.run(["git", "ls-remote", "--tags", "origin", f"refs/tags/v{version}", f"refs/tags/v{version}^{{}}"], cwd=ROOT, capture_output=True, text=True, check=True)
    lines = r.stdout.split("\n")
    return next((x.split()[0] for x in reversed(lines) if x.strip()), "")


def tagged(version: str) -> bool:
    return bool(tag_commit(version))


def main() -> None:
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("version", nargs="?")
    a.add_argument("--new", action="append", default=[])
    a.add_argument("--fixed", action="append", default=[])
    a.add_argument("--important", action="store_true", help="mends a fault that can lose or show data")
    a.add_argument("--reads", default="", help="sheet formats it can read, such as 2,3 (default: its own)")
    a.add_argument("--date", default=datetime.date.today().isoformat())
    a.add_argument("--check", action="store_true")
    a.add_argument("--refresh", action="store_true", help="the app changed after the cut, before the merge")
    a.add_argument("--list", action="store_true")
    a.add_argument("--record", metavar="BRANCH")
    a.add_argument("--branch", default="", help="with --check: where the change goes, such as main")
    o = a.parse_args()
    if o.list:
        print(file_list({"version": app_version(), "sheetFormat": sheet_format(), "reads": [sheet_format()]}), end="")
        return
    if o.check:
        bad = check(o.branch)
        print("\n".join(bad) or f"Release files are as they should be ({app_version()}).")
        sys.exit(1 if bad else 0)
    if o.record:
        if app_version() != MAIN:
            a.error("do this on a branch made from main")
        print(f"Recorded: {', '.join(record(o.record)) or 'nothing new'}.")
        return
    if o.refresh:
        entry = read_list()["releases"][0]
        if tagged(entry["version"]):
            a.error(f"{entry['version']} is out already; cut a new version")
        write_files(entry)
        print(f"The file list of {entry['version']} is up to date.")
        return
    if not o.version or not VERSION.fullmatch(o.version):
        a.error("say the version, such as 1.2.0 or 1.2.0-alpha.1")
    if not o.new and not o.fixed:
        a.error("say what is new or fixed; people read it before they update")
    if any(len(x) > 200 for x in o.new + o.fixed):
        a.error("each line has at most 200 characters")
    line = f"origin/release/{'.'.join(o.version.split('.')[:2])}"
    if subprocess.run(["git", "merge-base", "--is-ancestor", line, "HEAD"], cwd=ROOT, capture_output=True).returncode:
        a.error(f"main has no versions; do this on a branch made from {line} (docs/RELEASES.md)")
    data = read_list()
    # Cutting the same version again replaces it, as long as it isn't tagged.
    if tagged(o.version):
        a.error(f"{o.version} is out already")
    data["releases"] = [r for r in data["releases"] if r["version"] != o.version]
    if data["releases"] and order(o.version) <= order(data["releases"][0]["version"]):
        a.error(f"{o.version} isn't newer than {data['releases'][0]['version']}")
    BUILD.write_text(re.sub(r'(VERSION: string = )"[^"]+"', rf'\g<1>"{o.version}"', BUILD.read_text(), count=1))
    fmt = sheet_format()
    entry = {
        "version": o.version,
        "date": o.date,
        "sheetFormat": fmt,
        "reads": sorted({int(x) for x in o.reads.split(",") if x} | {fmt}),
        "important": o.important,
        "new": o.new,
        "fixed": o.fixed,
    }
    data["releases"].insert(0, entry)
    save(data)
    write_files(entry)
    print(f"{o.version} is ready for a pull request.")


if __name__ == "__main__":
    main()
