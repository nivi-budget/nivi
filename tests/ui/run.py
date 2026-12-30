#!/usr/bin/env python3
"""Runs the UI tests and writes the checklist and the score. See docs/TESTING.md."""
import argparse, csv, os, shutil, signal, socket, subprocess, sys, threading, time, urllib.request
from collections import defaultdict
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
sys.path.insert(0, str(HERE))
from playwright.sync_api import sync_playwright  # noqa: E402

import crawl, kit, pages  # noqa: E402
from flows import accounts, budget, day, feel, files, household, moving, plan, reports, rules, setup  # noqa: E402,F401

COLUMNS = ["id", "area", "flow", "check", "screen", "look", "household", "result", "why", "seconds"]


def start(out, workers, port):
    """The demo on `port`, and one resettable household for each worker after it."""
    procs = []
    for name, extra in (("demo", {"PORT": str(port)}), ("save", {"PORT": str(port + 10), "LOCAL_SAVE": "1", "LOCAL_HOUSEHOLDS": str(max(2, workers))})):
        log = open(out / f"{name}.log", "w")
        procs.append(subprocess.Popen([str(ROOT / "tools/local/run.sh"), "serve"], env={**os.environ, "LOCAL_WORK": str(ROOT / f".local/ui-{name}"), **extra},
                                      stdout=log, stderr=log, start_new_session=True))
    for p in (port, port + 10 + 2 * (max(2, workers) - 1)):
        for _ in range(180):
            try:
                urllib.request.urlopen(f"http://localhost:{p}").read()
                break
            except OSError:
                time.sleep(1)
        else:
            sys.exit(f"The app did not start; see {out}/*.log")
    return procs


def share(jobs, part):
    """What one of several computers does: part 2 of 6 is (2, 6). The long jobs are dealt
    out first and one to each, so that no computer gets them all."""
    long = {"press": 0, "widths": 1, "pages": 2, "flow": 3}
    return sorted(jobs, key=lambda j: long[j[0]])[part[0] - 1::part[1]]


def join(folder, out, parts):
    """One checklist and one score from what the computers brought. One that brought nothing
    is a fault: its checks did not run."""
    lists = sorted(Path(folder).rglob("checklist.csv"))
    if len(lists) != parts:
        sys.exit(f"{len(lists)} of {parts} parts are here; the others did not finish.")
    rows = [r for x in lists for r in csv.DictReader(open(x, newline=""))]
    write(rows, out, max(float((x.parent / "took.txt").read_text()) for x in lists), whole=all((x.parent / "whole").exists() for x in lists))
    return rows


def write(rows, out, took, whole):
    rows.sort(key=lambda r: (r["area"] in ("Pages", "Every width", "Every button"), r["id"], r["screen"], r["look"]))
    with open(out / "checklist.csv", "w", newline="") as f:
        w = csv.DictWriter(f, COLUMNS)
        w.writeheader()
        w.writerows(rows)
    (out / "took.txt").write_text(str(took))
    if whole:
        (out / "whole").touch()  # the release looks for it
    report(rows, out, took, whole)


def main():
    a = argparse.ArgumentParser(description=__doc__)
    a.add_argument("--only", default="", help="flows or pages whose id starts with this, several with commas")
    a.add_argument("--screen", choices=["wide", "phone"])
    a.add_argument("--quick", action="store_true", help="the flows, and for one household the pages in the light look, at seven widths, and every button on a phone")
    a.add_argument("--list", action="store_true", help="only print the flows and their steps")
    a.add_argument("--part", default="", help="2/6: the second of six computers that share the work")
    a.add_argument("--join", default="", metavar="FOLDER", help="with --part 1/6: put the checklists of six computers together")
    a.add_argument("--workers", type=int, default=2)
    a.add_argument("--port", type=int, default=4700)
    a.add_argument("--running", action="store_true", help="the app is already served on --port")
    o = a.parse_args()
    if o.list:
        for f in kit.FLOWS:
            print(f"\n{f['id']}  {f['area']}: {f['title']}")
            for n, s in enumerate(f["steps"], 1):
                print(f"  {n:2}. {s}")
        return
    want = tuple(x for x in o.only.split(",") if x)
    out = ROOT / ".local/ui"
    shutil.rmtree(out, ignore_errors=True)
    out.mkdir(parents=True)
    part = tuple(map(int, o.part.split("/"))) if o.part else (1, 1)
    if not 1 <= part[0] <= part[1]:
        a.error("--part is like 2/6")
    if o.join:
        sys.exit(any(r["result"] == "FAIL" for r in join(o.join, out, part[1])))
    jobs = [("flow", f, s) for f in kit.FLOWS for s in f["screens"] if (not want or f["id"].startswith(want)) and s in (o.screen or s)]
    jobs += [("pages", h, s, look) for h in pages.HOUSEHOLDS for s in kit.SCREENS for look in ("light", "dark")
             if (not want or f"PAGE-{h}".startswith(want)) and s in (o.screen or s) and not (o.quick and (look == "dark" or h != "US"))]
    # Every width and every button. Pages are dealt out in parts, so that the workers share them.
    jobs += [("widths", h, "all") for h in pages.HOUSEHOLDS if (not want or f"WIDTH-{h}".startswith(want)) and not o.screen and not (o.quick and h != "US")]
    jobs += [("press", h, s, (n, 3)) for h in ("US", "IN") for s in kit.SCREENS for n in range(3)
             if (not want or f"PRESS-{h}".startswith(want)) and s in (o.screen or s) and not (o.quick and (h, s) != ("US", "phone"))]
    if o.part:
        jobs = share(jobs, part)
    if not o.running:
        for port in (o.port, o.port + 10):
            with socket.socket() as c:
                if c.connect_ex(("localhost", port)) == 0:
                    sys.exit(f"Something is on port {port} already, perhaps an earlier run that was cut off: pkill -f tools/local/serve")
    # Cut off from outside, it still takes its servers along.
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(143))
    procs = [] if o.running else start(out, o.workers, o.port)
    rows, lock, todo = [], threading.Lock(), list(reversed(jobs))
    began = time.time()

    def work(n):
        with sync_playwright() as p:
            chrome = os.environ.get("CHROME") or shutil.which("google-chrome")
            b = p.chromium.launch(**({"executable_path": chrome} if chrome else {}), args=["--no-sandbox"])
            while True:
                with lock:
                    if not todo:
                        break
                    j = todo.pop()
                port = o.port + 10 + 2 * n
                try:
                    if j[0] == "flow":
                        got = kit.Run(j[1], j[2], b, port, out).play()
                    elif j[0] == "widths":
                        got = crawl.widths(j[1], o.quick, b, o.port, port, out)
                    elif j[0] == "press":
                        got = crawl.press(j[1], j[2], b, o.port, port, out, j[3])
                    else:
                        got = pages.check(j[1], j[2], j[3], b, o.port, port, out)
                except Exception as e:
                    got = [dict(id=f"{j[1]['id'] if j[0] == 'flow' else j[0] + ' ' + j[1]}.0", area="Pages", flow="", check="the check itself runs", screen=j[2], look="", household="", result="FAIL", why=str(e)[:300], seconds=0)]
                with lock:
                    rows.extend(got)
                    if len(rows) > 10 and not any(r["result"] == "pass" for r in rows):
                        todo.clear()
                        print("Nothing works at all: the app does not open. Stopped.", flush=True)
                    bad = [r for r in got if r["result"] == "FAIL"]
                    print(f"{'FAIL' if bad else 'ok  '} {got[0]['id'].rsplit('.', 1)[0]:22} {j[2]:5} {got[0]['look']:5} {len(got) - len(bad)}/{len(got)}", flush=True)
                    for r in [r for r in bad if r["why"] != "not reached"][:12]:
                        print(f"       {r['id']} {r['check'][:90]}: {r['why'][:600]}", flush=True)

    try:
        ts = [threading.Thread(target=work, args=(n,)) for n in range(o.workers)]
        [t.start() for t in ts]
        [t.join() for t in ts]
    finally:
        for p in procs:
            os.killpg(p.pid, 15)
    write(rows, out, time.time() - began, whole=not (want or o.screen or o.quick))
    sys.exit(any(r["result"] == "FAIL" for r in rows))


def score(rows):
    ok = sum(r["result"] == "pass" for r in rows)
    # Rounded down, so that 100 means every single one.
    return ok, len(rows), int(1000 * ok / len(rows)) / 10 if rows else 0


def report(rows, out, took, whole):
    ok, n, s = score(rows)
    commit = subprocess.run(["git", "rev-parse", "--short", "HEAD"], cwd=ROOT, capture_output=True, text=True).stdout.strip()
    if subprocess.run(["git", "diff", "--quiet", "HEAD", "--", "app"], cwd=ROOT).returncode:
        commit += " with changes not committed yet"
    areas = defaultdict(list)
    for r in rows:
        areas[r["area"]].append(r)
    lines = [f"# UI test score: {s} out of 100{'' if whole else ' (not the whole suite)'}", "",
             f"{ok} of {n} checks passed, in {took / 60:.0f} minutes, on commit {commit}.", "", "| Area | Passed | Checks | Score |", "| --- | ---: | ---: | ---: |"]
    lines += [f"| {a} | {score(r)[0]} | {len(r)} | {score(r)[2]} |" for a, r in areas.items()]
    bad = [r for r in rows if r["result"] == "FAIL"]
    if bad:
        lines += ["", "## Not passed", ""] + [f"- `{r['id']}` {r['screen']} {r['look']}: {r['check']} — {r['why']}" for r in bad[:200]]
    (out / "score.md").write_text("\n".join(lines) + "\n")
    print("\n".join(lines[:6 + len(areas)]))
    print(f"\nChecklist: {out}/checklist.csv, pictures beside it")


if __name__ == "__main__":
    main()
