#!/usr/bin/env python3
"""Deletes the branches whose work is merged. GitHub does it by itself only for a merge by a person.

Started by hand: Actions, "Delete merged branches". Only claude/... and muse/... go, and only when the pull
request with exactly the branch's newest commit was merged and none is open for it. A deleted branch can
be restored on the page of its pull request.
"""
import json
import os
import subprocess


def finished(branches: dict[str, str], pulls: list[dict]) -> list[str]:
    """branches: name and newest commit. pulls: branch, sha, merged, open."""
    out = []
    for name, sha in branches.items():
        mine = [p for p in pulls if p["branch"] == name]
        if name.startswith(("claude/", "muse/")) and any(p["merged"] and p["sha"] == sha for p in mine) and not any(p["open"] for p in mine):
            out.append(name)
    return sorted(out)


def lines(path: str, pick: str) -> list[dict]:
    r = subprocess.run(["gh", "api", "--paginate", path, "--jq", pick], capture_output=True, text=True, check=True)
    return [json.loads(x) for x in r.stdout.splitlines()]


def main() -> None:
    repo = os.environ["REPO"]
    branches = {b["name"]: b["sha"] for b in lines(f"repos/{repo}/branches?per_page=100", ".[] | {name, sha: .commit.sha} | tojson")}
    pulls = lines(
        f"repos/{repo}/pulls?state=all&per_page=100",
        f'.[] | select(.head.repo.full_name == "{repo}") | {{branch: .head.ref, sha: .head.sha, merged: (.merged_at != null), open: (.state == "open")}} | tojson',
    )
    for name in finished(branches, pulls):
        subprocess.run(["gh", "api", "-X", "DELETE", f"repos/{repo}/git/refs/heads/{name}", "--silent"], check=True)
        print("Deleted", name)


if __name__ == "__main__":
    main()
