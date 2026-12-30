#!/usr/bin/env python3
"""Did the whole UI suite pass already on exactly the files of this commit?

The release runs after a merge. The pull request before it ran the suite on its last commit, and
a merge makes a new commit with, usually, the same files. Git names the files of a commit by their
content (its tree), so equal trees are equal files. Then the checklist and the score of that run are
fetched to .local/ui, and this ends with 0. In every other case it ends with 1 and the suite runs.
"""
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def right_run(tree: str, pulls: list[dict], runs: list[dict]) -> int | None:
    """pulls: sha and tree of each pull request's last commit. runs: id, sha, conclusion, event."""
    same = {p["sha"] for p in pulls if p["tree"] == tree}
    ok = [r["id"] for r in runs if r["sha"] in same and r["conclusion"] == "success" and r["event"] == "pull_request"]
    return max(ok, default=None)


def passed(folder: Path) -> bool:
    """The whole suite, not the quick one, and every check."""
    score = folder / "score.md"
    return (folder / "whole").exists() and (folder / "checklist.csv").exists() and score.read_text().startswith("# UI test score: 100.0 out of 100\n")


def ask(path: str, pick: str) -> list[dict]:
    r = subprocess.run(["gh", "api", path, "--jq", pick], capture_output=True, text=True, check=True)
    return [json.loads(x) for x in r.stdout.splitlines()]


def main() -> int:
    repo = os.environ["REPO"]
    git = lambda what: subprocess.run(["git", "rev-parse", what], cwd=ROOT, capture_output=True, text=True, check=True).stdout.strip()  # noqa: E731
    pulls = ask(f"repos/{repo}/commits/{git('HEAD')}/pulls", ".[] | {sha: .head.sha} | tojson")
    runs = []
    for p in pulls:
        p["tree"] = ask(f"repos/{repo}/git/commits/{p['sha']}", "{tree: .tree.sha} | tojson")[0]["tree"]
        runs += ask(f"repos/{repo}/actions/workflows/ui.yml/runs?head_sha={p['sha']}", ".workflow_runs[] | {id, sha: .head_sha, conclusion, event} | tojson")
    run = right_run(git("HEAD^{tree}"), pulls, runs)
    if run is None:
        print("No run of the UI suite on exactly these files.")
        return 1
    out = ROOT / ".local/ui"
    shutil.rmtree(out, ignore_errors=True)
    subprocess.run(["gh", "run", "download", str(run), "--repo", repo, "--name", "ui-checklist", "--dir", str(out)], check=True)
    if not passed(out):
        print(f"Run {run} was not the whole suite with a score of 100.")
        return 1
    print(f"The whole UI suite passed on exactly these files, in run {run}.")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (subprocess.CalledProcessError, OSError, KeyError, IndexError) as e:
        print(f"Couldn't look it up ({e}), so the suite runs.")
        sys.exit(1)
