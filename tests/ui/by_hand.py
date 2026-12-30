#!/usr/bin/env python3
"""The checks only Muse can show. They are done by hand and written down here.

  by_hand.py                               the list, and how many are done on this version of the app
  by_hand.py HAND-04 pass --by Claude      writes a result down; add --note "what you saw"
  by_hand.py --release                     fails when one is missing, failed, or older than the app
"""
import argparse, csv, datetime, subprocess, sys
from pathlib import Path

FILE = Path(__file__).with_name("by-hand.csv")
a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
a.add_argument("id", nargs="?")
a.add_argument("result", nargs="?", choices=["pass", "FAIL"])
a.add_argument("--by", default="")
a.add_argument("--note", default="")
a.add_argument("--commit", help="the commit the copy in Muse runs; without it, this one")
a.add_argument("--release", action="store_true")
o = a.parse_args()
git = lambda *x: subprocess.run(["git", *x], cwd=FILE.parent, capture_output=True, text=True)
rows = list(csv.DictReader(open(FILE, newline="")))
if o.id:
    if not (o.result and o.by) or o.id not in [r["id"] for r in rows]:
        sys.exit("Which one, pass or FAIL, and --by whom? For example: by_hand.py HAND-04 pass --by Claude")
    commit = o.commit or git("rev-parse", "--short", "HEAD").stdout.strip()
    for r in rows:
        if r["id"] == o.id:
            r.update(result=o.result, commit=commit, date=str(datetime.date.today()), by=o.by, note=o.note)
    with open(FILE, "w", newline="") as f:
        w = csv.DictWriter(f, list(rows[0]))
        w.writeheader()
        w.writerows(rows)


def fresh(r):
    """Done on a commit after which the app did not change."""
    return r["result"] == "pass" and git("diff", "--quiet", r["commit"], "HEAD", "--", "../../app/client", "../../app/server/src/privileged.ts").returncode == 0


done = [r for r in rows if fresh(r)]
for r in rows:
    mark = "x" if r in done else "!" if r["result"] == "FAIL" else "~" if r["result"] else " "
    print(f"[{mark}] {r['id']} {r['area']} ({r['screen']}): {r['do']} → {r['see']}")
print(f"\n{len(done)} of {len(rows)} passed on this version. [~] passed on an older one, [!] failed.")
sys.exit(o.release and len(done) < len(rows))
