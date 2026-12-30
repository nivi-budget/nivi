#!/usr/bin/env python3
"""messages.json is what docs/MESSAGES.md says. The app leaves out what it can't
read without a word, so a slip would only show as a message nobody sees.

  python3 tools/check_messages.py path/to/messages.json   (it stands on the branch `notices`)"""
import datetime
import json
import pathlib
import re
import sys

PLACES = {"update", "feedback", "invite", "refer"}
KINDS = {"info", "news", "warning", "offer"}
FORM = r"https://docs\.google\.com/forms/d/e/[\w-]{20,120}/formResponse"
VERSION = r"\d{1,4}\.\d{1,4}\.\d{1,4}(-alpha\.[1-9]\d{0,3})?"


def is_day(value):
    try:
        return datetime.date.fromisoformat(value).isoformat() == value
    except (TypeError, ValueError):
        return False


def countries():
    """Every way to write a country: name, id or two letters. list.ts has the list."""
    here = pathlib.Path(__file__).parent.parent / "app/client/src/countries/list.ts"
    rows = re.findall(r'region: "(\w\w)", name: "([^"]+)"', here.read_text())
    return {plain(x) for row in rows for x in row}


def plain(name):
    return re.sub(r"[\s_-]+", " ", str(name).strip()).lower()


def wrong_for(e):
    if not isinstance(e, dict):
        return ["eligibility is a group of conditions in { }"]
    out = [f"unknown condition {k}" for k in sorted(set(e) - {"countries", "rollout", "group", "minVersion", "maxVersion"})]
    known = e.get("countries", [])
    bad = known if not isinstance(known, list) else [c for c in known if plain(c) not in countries()]
    if bad:
        out.append(f"no such country: {bad}. docs/MESSAGES.md has them all")
    if type(e.get("rollout", 100)) is not int or not 0 <= e.get("rollout", 100) <= 100:
        out.append("rollout is a whole number from 0 to 100")
    if "group" in e and not (isinstance(e["group"], str) and 1 <= len(e["group"].strip()) <= 60):
        out.append("group is a name of up to 60 characters")
    for key in ("minVersion", "maxVersion"):
        if key in e and not re.fullmatch(VERSION, e[key]):
            out.append(f"{key} is a version, as in 1.2.0")
    return out


def wrong(file):
    out, seen = [], set()
    if set(file) != {"messages", "feedback"} or not isinstance(file["messages"], list):
        return ['it needs "messages" (a list) and "feedback", and nothing else']
    for i, m in enumerate(file["messages"]):
        name = m.get("id") or f"message {i + 1}"
        extra = set(m) - {"id", "kind", "title", "text", "button", "from", "until", "eligibility"}
        if extra:
            out.append(f"{name}: unknown {', '.join(sorted(extra))}")
        if not 1 <= len(m.get("id", "")) <= 60 or m["id"] in seen:
            out.append(f"{name}: an id of its own, up to 60 characters")
        seen.add(m.get("id"))
        if m.get("kind") not in KINDS:
            out.append(f"{name}: kind is one of {', '.join(sorted(KINDS))}")
        if not 1 <= len(m.get("title", "")) <= 80 or len(m.get("text", "")) > 300:
            out.append(f"{name}: a title up to 80 characters, a text up to 300")
        button = m.get("button")
        if button is not None and (
            not 1 <= len(button.get("label", "")) <= 30
            or not (button.get("open") in PLACES or re.fullmatch(r"https://[^\s/@]+(/\S*)?", button.get("open", "")))
        ):
            out.append(f"{name}: a button has a label up to 30 characters and opens {', '.join(sorted(PLACES))} or an https address")
        for key in ("from", "until"):
            if key in m and not is_day(m[key]):
                out.append(f"{name}: {key} is a day, as in 2027-01-31")
        out += [f"{name}: {x}" for x in wrong_for(m.get("eligibility", {}))]
        if m.get("kind") in ("offer", "warning") and "until" not in m:
            out.append(f"{name}: an offer or a warning has a last day (until)")
    form = file["feedback"]
    if form is not None:
        fields = [form.get(k, "") for k in ("text", "kind", "page", "contact", "version")]
        if not re.fullmatch(FORM, form.get("url", "")) or not all(re.fullmatch(r"entry\.\d{1,15}", f) for f in fields):
            out.append("feedback: the lines from the log of tools/feedback/create_form.gs")
    return out


if __name__ == "__main__":
    found = wrong(json.loads(pathlib.Path(sys.argv[1]).read_text()))
    print("\n".join(found) or "messages.json is right.")
    sys.exit(bool(found))
