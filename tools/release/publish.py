#!/usr/bin/env python3
"""Copies a finished version from the workshop to the public repository.

  publish.py v1.0.0 --to FOLDER [--push]

FOLDER is a clone of the public repository. The workshop is where we work: pull requests, reviews
and tests. The public repository holds only versions that are out, each as one commit signed
"Nivi Budget", its tag on that commit, and then the list that names it. Nothing else goes there,
so its `main` is always the newest version (docs/RELEASES.md, "Two repositories").

Without --push it only prepares the clone, to be looked at.
"""

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

from cut import VERSION, changelog, order

ROOT = Path(__file__).resolve().parents[2]
OWN = Path(__file__).parent / "public"  # the only workflows the public repository has
NAME, MAIL = "Nivi Budget", "nivi-budget@users.noreply.github.com"


def git(where: Path, *args: str, **env: str) -> str:
    # Inside a hook git says GIT_DIR and more, and every command would land in that repository, whatever `where` is.
    clean = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
    r = subprocess.run(["git", *args], cwd=where, capture_output=True, text=True, env={**clean, **env})
    if r.returncode:
        sys.exit(f"git {' '.join(args[:2])}: {r.stderr.strip()}")
    return r.stdout.strip()


def owner(where: Path) -> str:
    """Whose workshop this is. That name must not travel along."""
    found = re.search(r"[:/]([^/:]+)/[^/]+?(\.git)?/?$", git(where, "remote", "get-url", "origin"))
    return found[1] if found else ""


def unpack(workshop: Path, tag: str, into: Path) -> None:
    """Every file of the tag as it is, also those a download leaves out."""
    with tempfile.TemporaryDirectory() as t:
        env = {"GIT_INDEX_FILE": f"{t}/index"}
        git(workshop, "read-tree", tag, **env)
        git(workshop, "checkout-index", "--all", f"--prefix={into}/", **env)


def named(folder: Path, name: str) -> list[str]:
    """Files that name somebody, in the text or in their own name."""
    if not name:
        return []
    low = name.lower().encode()
    files = [p for p in folder.rglob("*") if p.is_file() and ".git" not in p.relative_to(folder).parts[:1]]
    return sorted(p.relative_to(folder).as_posix() for p in files if low in p.read_bytes().lower() or low in p.name.lower().encode())


def commit(clone: Path, message: str) -> str:
    who = {f"GIT_{x}_{y}": z for x in ("AUTHOR", "COMMITTER") for y, z in (("NAME", NAME), ("EMAIL", MAIL))}
    git(clone, "add", "--all", "--force")
    # No hooks of this machine: they belong to the workshop.
    git(clone, "-c", "core.hooksPath=/dev/null", "-c", "commit.gpgsign=false", "commit", "-m", message, **who)
    return git(clone, "rev-parse", "HEAD")


def publish(workshop: Path, clone: Path, tag: str, never: str = "") -> str:
    version = tag.removeprefix("v")
    if not VERSION.fullmatch(version):
        sys.exit("Say the tag of a version, such as v1.0.0.")
    if git(clone, "status", "--porcelain"):
        sys.exit("The clone has changes of its own. Start with a fresh one.")
    if git(clone, "tag", "--list", tag):
        sys.exit(f"{version} is there already. A version that is out is never changed.")
    listed = clone / "releases.json"
    data = json.loads(listed.read_text()) if listed.exists() else {"releases": []}
    if data["releases"] and order(version) <= order(data["releases"][0]["version"]):
        sys.exit(f"{version} isn't newer than {data['releases'][0]['version']}.")
    old = {p.name: p.read_bytes() for p in (clone / "releases").glob("*.json")}
    with tempfile.TemporaryDirectory() as t:
        new = Path(t) / "tree"
        unpack(workshop, tag, new)
        entry = json.loads((new / "releases.json").read_text())["releases"][0]
        if entry["version"] != version:
            sys.exit(f"The tag {tag} holds {entry['version']}.")
        entry.pop("commit", None)
        files = (new / f"releases/{version}.json").read_bytes()
        # The list, the notes and the workflows of the public repository are its own.
        for x in ("releases", ".github/workflows"):
            shutil.rmtree(new / x, ignore_errors=True)
        shutil.copytree(OWN, new / ".github/workflows")
        (new / "releases").mkdir()
        for name, text in {**old, f"{version}.json": files}.items():
            (new / "releases" / name).write_bytes(text)
        data["releases"].insert(0, entry)
        write(new, data)
        found = named(new, never)
        if found:
            sys.exit(f"These files name the workshop's owner: {', '.join(found[:10])}. Nothing was changed.")
        for p in clone.iterdir():
            if p.name != ".git":
                shutil.rmtree(p) if p.is_dir() and not p.is_symlink() else p.unlink()
        shutil.copytree(new, clone, symlinks=True, dirs_exist_ok=True)
    at = commit(clone, f"Version {version}")
    git(clone, "tag", tag, at)
    # The list can name the commit only now that it exists. The app and the install script read it from `main`.
    entry["commit"] = at
    write(clone, data)
    commit(clone, f"Version {version} is in the list")
    return at


def write(folder: Path, data: dict) -> None:
    (folder / "releases.json").write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n")
    (folder / "CHANGELOG.md").write_text(changelog(data))


def main() -> None:
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("tag")
    a.add_argument("--to", required=True, metavar="FOLDER")
    a.add_argument("--push", action="store_true")
    o = a.parse_args()
    clone = Path(o.to).resolve()
    if clone == ROOT or not (clone / ".git").exists():
        a.error("--to is a clone of the public repository")
    at = publish(ROOT, clone, o.tag, owner(ROOT))
    if o.push:
        git(clone, "push", "--atomic", "origin", "HEAD:refs/heads/main", f"refs/tags/{o.tag}")
    print(f"{o.tag} is commit {at}, {'and out' if o.push else 'prepared and not pushed'}.")


if __name__ == "__main__":
    main()
