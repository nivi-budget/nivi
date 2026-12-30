#!/usr/bin/env python3
"""Puts a release into a copy of the app. Nothing here starts a build: Muse's agent
does that between `apply` and the last look.

  install.py plan    --space DIR --release releases/1.2.0.json --list releases.json
  install.py apply   --space DIR --release releases/1.2.0.json --list releases.json
                     --from FOLDER_OR_ARCHIVE --commit SHA --backups DIR
  install.py restore --space DIR --backup FILE
  install.py times   --backups DIR

`--list` is releases.json as it is on `main` now. Only a version in that list goes in, from
the commit its tag stands on. A try-out version needs --early, and work that was never
released needs --test-build: both only when the person asked for exactly that.

`plan` names the files that differ, so only those have to be fetched. `apply` backs up
first, checks every file against its checksum before it changes anything, and leaves
the copy as it was when something doesn't fit. Only Python's own library is used.
"""

import argparse
import json
import re
import shutil
import sys
import tarfile
import tempfile
import time
from pathlib import Path, PurePosixPath

from files import KEEP, STAMP, app_files, digest, stamp

HERE = ".release.json"  # in the space: what was installed last, to see changes made since
TIMES = "times.jsonl"


def say(**x) -> None:
    print(json.dumps(x, indent=1))


def stop(why: str, **x) -> None:
    say(ok=False, why=why, **x)
    sys.exit(1)


def read_release(path: str) -> dict:
    r = json.loads(Path(path).read_text())
    for rel in r["files"]:
        p = PurePosixPath(rel)
        if p.is_absolute() or ".." in p.parts or p.parts[0] not in ("client", "server", "drizzle"):
            stop(f"The release names a file outside the app: {rel}")
    return r


def allowed(o, release: dict) -> None:
    """What is on `main` is work in progress. It must not go into anybody's budget
    because somebody followed the plain link to the repository."""
    version = release["version"]
    if not re.fullmatch(r"\d+\.\d+\.\d+(-alpha\.[1-9]\d*)?", version):
        if o.test_build:
            return
        stop("This is work in progress, not a release. Install the newest release of releases.json; --test-build only when the person asked for a test build.")
    if "-alpha." in version and not o.early:
        stop(f"{version} is a try-out version. Install the newest one without -alpha; --early only when the person asked for a try-out.")
    if not o.list:
        stop("Say --list: releases.json as it is on main now.")
    entry = next((r for r in json.loads(Path(o.list).read_text())["releases"] if r["version"] == version), None)
    if not entry or not entry.get("commit"):
        stop(f"{version} is not in the list of releases.")
    if o.do == "apply" and not entry["commit"].startswith(o.commit):
        stop(f"{version} is commit {entry['commit']}, not {o.commit}. Fetch the files from the tag v{version}.")


def installed(space: Path, name: str, value: str) -> str:
    """The version a copy has. After the first build the platform keeps each package
    as a file of its own and writes the path here (file:...): the version is inside."""
    if not value.startswith("file:"):
        return value
    p = space / value[5:]
    try:
        if p.is_dir():
            inside = json.loads((p / "package.json").read_text())
        else:
            with tarfile.open(p) as t:
                inside = json.loads(t.extractfile("package/package.json").read())
        return inside["version"] if inside["name"] == name else value
    except (OSError, KeyError, ValueError, AttributeError, tarfile.TarError):
        return value  # not readable: it stays named, so that somebody looks


def compare(space: Path, release: dict) -> dict:
    have, want = app_files(space), release["files"]
    old = json.loads((space / HERE).read_text())["files"] if (space / HERE).exists() else None
    # Without a note of the last install nobody can tell a person's own change from
    # an older version, so `own` is unknown and `apply` asks for a yes.
    own = None if old is None else sorted(f for f in old if have.get(f) != old[f] and have.get(f) != want.get(f))
    package = json.loads((space / "package.json").read_text()) if (space / "package.json").exists() else {}
    packages = {**package.get("dependencies", {}), **package.get("devDependencies", {})}
    strange = [f for f in have if f not in want and not f.startswith("drizzle/")]
    return {
        "fetch": sorted(f for f in want if have.get(f) != want[f]),
        # A database step that ran is never taken away, also when going back.
        # Only what an earlier release brought is taken away; the rest is named.
        "remove": sorted(f for f in strange if old and f in old),
        "extra": sorted(f for f in strange if not old or f not in old),
        "own": own,
        # Missing, or there in another version. A path (file:) in the release is the platform's own library.
        "packages": {
            k: v
            for k, v in release["packages"].items()
            if k not in packages or (not v.startswith("file:") and installed(space, k, packages[k]) != v)
        },
    }


def source(where: str, tmp: Path) -> Path:
    """The folder that holds client/, server/ and drizzle/."""
    p = Path(where)
    if p.is_file():
        with tarfile.open(p) as t:
            t.extractall(tmp, filter="data")
        p = tmp
    for d in (p, p / "app", *p.glob("*/app")):
        if any((d / x).is_dir() for x in ("client", "server", "drizzle")):
            return d
    stop("There is no app in what was fetched.")


def backup(space: Path, backups: Path) -> Path:
    backups.mkdir(parents=True, exist_ok=True)
    out = backups / f"app-{time.strftime('%Y%m%d-%H%M%S')}.tar.gz"
    with tarfile.open(out, "w:gz") as t:
        for name in ("client", "server", "drizzle", HERE, *sorted(KEEP)):
            if (space / name).exists():
                t.add(space / name, name, filter=lambda i: None if re.search(r"(^|/)(node_modules|dist)(/|$)", i.name) else i)
    return out


def put_back(space: Path, file: Path) -> None:
    with tempfile.TemporaryDirectory() as t:
        with tarfile.open(file) as tar:
            tar.extractall(t, filter="data")
        steps = {f for f in app_files(space) if f.startswith("drizzle/")}
        for rel in app_files(space):
            if rel not in steps:
                (space / rel).unlink()
        for p in Path(t).rglob("*"):
            rel = p.relative_to(t).as_posix()
            if p.is_file() and rel not in KEEP:
                (space / rel).parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(p, space / rel)
        if not (Path(t) / HERE).exists():
            (space / HERE).unlink(missing_ok=True)


class Clock:
    def __init__(self, backups: Path, version: str):
        self.file, self.version, self.last = backups / TIMES, version, time.time()

    def mark(self, step: str) -> None:
        now = time.time()
        with self.file.open("a") as f:
            f.write(json.dumps({"version": self.version, "step": step, "at": round(now), "seconds": round(now - self.last, 1)}) + "\n")
        self.last = now


def apply(o) -> None:
    space, backups, release = Path(o.space), Path(o.backups), read_release(o.release)
    allowed(o, release)
    todo = compare(space, release)
    if todo["own"] is None and not o.first:
        stop("This copy has no note of what was installed. Look at `plan`; then add --first if nobody changed the code here.")
    if todo["own"]:
        stop("Somebody changed these files in this copy. Nothing was touched.", own=todo["own"])
    if todo["packages"]:
        stop("This release needs packages this copy doesn't have. Add them first.", packages=todo["packages"])
    backups.mkdir(parents=True, exist_ok=True)
    clock = Clock(backups, release["version"])
    with tempfile.TemporaryDirectory() as t:
        src = source(o.source, Path(t))
        ready = {}
        for rel in todo["fetch"]:
            p = src / rel
            data = p.read_bytes() if p.is_file() and not p.is_symlink() else None
            if data is None or digest(rel, data) != release["files"][rel]:
                stop(f"{rel} is {'missing' if data is None else 'not the file of this release'}. Nothing was touched.")
            ready[rel] = data
        clock.mark("checked")
        saved = backup(space, backups)
        clock.mark("backed up")
        try:
            for rel, data in ready.items():
                (space / rel).parent.mkdir(parents=True, exist_ok=True)
                (space / rel).write_bytes(data)
            for rel in todo["remove"]:
                (space / rel).unlink()
            (space / STAMP).write_bytes(stamp((space / STAMP).read_bytes(), o.commit))
            now = app_files(space)
            wrong = [f for f, d in release["files"].items() if now.get(f) != d]
            if wrong:
                raise OSError(f"not as in the release: {', '.join(wrong[:5])}")
            (space / HERE).write_text(json.dumps({"version": release["version"], "commit": o.commit, "files": release["files"]}, indent=1))
        except OSError as e:
            put_back(space, saved)
            stop(f"It didn't work, and the old files are back: {e}")
        clock.mark("in place")
    say(ok=True, version=release["version"], changed=len(ready), removed=len(todo["remove"]), backup=str(saved), next="Start the build.")


def times(o) -> None:
    file = Path(o.backups) / TIMES
    for line in file.read_text().splitlines() if file.exists() else []:
        r = json.loads(line)
        print(f"{r['version']:<16} {time.strftime('%Y-%m-%d %H:%M:%S', time.localtime(r['at']))}  {r['seconds']:>7.1f} s  {r['step']}")


def main() -> None:
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    s = a.add_subparsers(dest="do", required=True)
    for name in ("plan", "apply", "restore", "mark", "times"):
        p = s.add_parser(name)
        if name in ("plan", "apply", "restore"):
            p.add_argument("--space", required=True)
        if name in ("plan", "apply"):
            p.add_argument("--release", required=True)
            p.add_argument("--list", help="releases.json from main")
            p.add_argument("--early", action="store_true", help="the person asked for a try-out version")
            p.add_argument("--test-build", action="store_true", help="the person asked for work that isn't released")
        if name in ("apply", "mark", "times"):
            p.add_argument("--backups", required=True)
        if name == "apply":
            p.add_argument("--from", dest="source", required=True)
            p.add_argument("--commit", required=True)
            p.add_argument("--first", action="store_true", help="the first install by this script here")
        if name == "restore":
            p.add_argument("--backup", required=True)
        if name == "mark":
            p.add_argument("--step", required=True, help="what just ended, such as 'built'")
    o = a.parse_args()
    if o.do == "plan":
        r = read_release(o.release)
        allowed(o, r)
        say(ok=True, version=r["version"], **compare(Path(o.space), r))
    elif o.do == "apply":
        if not re.fullmatch(r"[0-9a-f]{7,40}", o.commit):
            stop("Say the commit of the release.")
        apply(o)
    elif o.do == "restore":
        put_back(Path(o.space), Path(o.backup))
        say(ok=True, next="Start the build. The database keeps its newer steps; they do no harm.")
    elif o.do == "mark":
        f = Path(o.backups) / TIMES
        rows = [json.loads(x) for x in f.read_text().splitlines()] if f.exists() else []
        if not rows:
            stop("There is no install to add a time to.")
        now = time.time()
        with f.open("a") as out:
            out.write(json.dumps({"version": rows[-1]["version"], "step": o.step, "at": round(now), "seconds": round(now - rows[-1]["at"], 1)}) + "\n")
        say(ok=True)
    else:
        times(o)


if __name__ == "__main__":
    main()
