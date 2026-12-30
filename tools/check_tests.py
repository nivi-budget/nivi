#!/usr/bin/env python3
"""Stops a change that comes without its tests. See docs/TESTING.md.

  check_tests.py --changes          app code changed, but no test did
  check_tests.py --reach            a server action, page or part of Settings that no test touches
  check_tests.py --coverage a.info  a file of sums lost coverage, or a new one has too little
  ... --coverage a.info --write     keeps the new, higher numbers
"""
import argparse, json, os, re, subprocess, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FLOOR = ROOT / "tests/floor.json"
NEW_FILE = 80  # percent of the lines a new file of sums needs
SLACK = 2
BUN = "1.3.10"  # GitHub's. Another version counts lines differently, so the numbers are kept from this one.
# Data, pictures and the platform's side: nothing to calculate.
SKIP = re.compile(r"(\.test\.ts|\.d\.ts|/fixtures/|/schema\.ts|/demo\.ts|/build\.ts|/fields\.ts|/api\.ts|/index\.ts|/privileged\.ts)$|/fixtures/")


def git(*a):
    return subprocess.run(["git", *a], cwd=ROOT, capture_output=True, text=True).stdout.strip()


def changes():
    target = os.environ.get("TARGET") or "main"
    base = git("merge-base", f"origin/{target}", "HEAD")
    if not base:
        return [f"There is no origin/{target} to compare with: git fetch origin {target}"]
    files = set(git("diff", "--name-only", base, "HEAD").splitlines())
    if not os.environ.get("CI"):
        files |= set(git("diff", "--name-only", "HEAD").splitlines()) | set(git("ls-files", "--others", "--exclude-standard").splitlines())
    code = sorted(f for f in files if re.match(r"app/(client|server)/src/.*\.(ts|tsx|css)$", f) and not SKIP.search(f))
    tests = [f for f in files if re.search(r"\.test\.ts$|^tests/ui/(flows/.*|pages)\.py$", f)]
    why = re.search(r"^No test needed: \S.{9,}", git("log", "--format=%B", f"{base}..HEAD"), re.M)
    if code and not tests and not why:
        return [f"{len(code)} files of the app changed and no test did: {', '.join(code[:6])}", "Add a test (docs/TESTING.md), or say in the commit: No test needed: <the reason>"]
    return []


def reach():
    floor, bad = json.loads(FLOOR.read_text()), []
    actions = re.findall(r"^  (\w+): defineAction\(", (ROOT / "app/server/src/actions.ts").read_text(), re.M)
    tests = "".join(p.read_text() for p in [*(ROOT / "tools/local").glob("*.test.ts"), *(ROOT / "app/server/src").glob("*.test.ts")])
    without = [a for a in actions if not re.search(rf'["\']{a}["\']', tests)]
    known = set(floor["actions without a test"])
    bad += [f"The action {a} has no test in tools/local/*.test.ts" for a in without if a not in known]
    bad += [f"{a} has a test now, or is gone: take it off the list in tests/floor.json" for a in known if a not in without]
    nav = (ROOT / "app/client/src/nav.tsx").read_text()
    ui = (ROOT / "tests/ui/pages.py").read_text()
    route = nav[nav.index("export type Route") : nav.index("export type Section")]
    bad += [f"The page “{p}” is not in tests/ui/pages.py" for p in re.findall(r'page: "([\w-]+)"', route) if f'"{p}"' not in ui]
    sections = re.search(r'page: "settings";\s*section\?:\s*([^};]+)', route)[1]
    bad += [f"The part “{s}” of Settings is not in tests/ui/pages.py" for s in re.findall(r'"([\w-]+)"', sections) if f'"{s}"' not in ui]
    return bad


def share(lines):
    return round(100 * sum(v > 0 for v in lines.values()) / len(lines), 1)


def coverage(files, write):
    hit, best = {}, {}
    for f in files:
        name, run = None, {}
        for line in Path(f).read_text().splitlines():
            if line.startswith("SF:"):
                name = "app/" + re.split(r"(?:^|/)(?=(?:client|server)/src/)", line[3:], maxsplit=1)[-1]
            elif line.startswith("DA:") and name:
                n, times = line[3:].split(",")[:2]
                hit.setdefault(name, {}).setdefault(n, 0)
                hit[name][n] += int(times)
                run.setdefault(name, {})[n] = int(times)
        # A run that only loads a file names its comments and types as lines too, all of
        # them untested. So what one run covers by itself counts, when that is more.
        for g, h in run.items():
            best[g] = max(best.get(g, 0), share(h))
    now = {f: max(share(h), best[f]) for f, h in hit.items() if h}
    floor = json.loads(FLOOR.read_text())
    want = [str(p.relative_to(ROOT)) for d in ("client", "server") for p in sorted((ROOT / f"app/{d}/src").rglob("*.ts")) if not SKIP.search("/" + str(p.relative_to(ROOT)))]
    old = floor["lines tested, percent"]
    if write:
        if subprocess.run(["bun", "--version"], capture_output=True, text=True).stdout.strip() != BUN:
            return [f"Keep the numbers of Bun {BUN}, as GitHub has it: npx bun@{BUN}, first in PATH, then tools/check.sh"]
        floor["lines tested, percent"] = {f: max(now.get(f, 0), old.get(f, 0)) for f in want}
        FLOOR.write_text(json.dumps(floor, indent=2) + "\n")
        return []
    bad = []
    for f in want:
        got = now.get(f, 0)
        if f in old and got < old[f] - SLACK:
            bad.append(f"{f}: {got}% of the lines are tested, before it was {old[f]}%")
        if f not in old and got < NEW_FILE:
            bad.append(f"{f} is new: {got}% of the lines are tested, it needs {NEW_FILE}%")
    kept = [now.get(f, 0) for f in want]
    print(f"{sum(kept) / len(kept):.0f}% of the lines on average, {len(want)} files")
    return bad


a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
a.add_argument("--changes", action="store_true")
a.add_argument("--reach", action="store_true")
a.add_argument("--coverage", nargs="+")
a.add_argument("--write", action="store_true")
o = a.parse_args()
bad = (changes() if o.changes else []) + (reach() if o.reach else []) + (coverage(o.coverage, o.write) if o.coverage else [])
print("\n".join(bad))
sys.exit(bool(bad))
