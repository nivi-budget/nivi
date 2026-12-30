#!/usr/bin/env python3
"""Stops a change that would fail the platform's build after merging.

Twelve rules, each learned from a build that failed late:

1. Server action code uses ordinary imports. The platform build refuses a
   dynamic import(...) in app/server/src, however well it works locally. The
   same goes for the files in app/client/src that the server uses.
2. The server's base64 limit for reading a PDF is worked out from the one
   file-size limit, MAX_FILE_BYTES in app/client/src/statement.ts (four
   characters for every three bytes). A second, hand-typed limit can quietly
   disagree with the first, and did.
3. The type check keeps the platform's strict settings (an unused variable
   or parameter is an error). The settings live in the tsconfig.base.json
   that tools/local/run.sh writes; loosening them there lets a fault like
   an unused import sail through every local check and fail the build.
4. No byte array is spread into String.fromCharCode(...). It overflows on a
   file of a few megabytes, so the platform build refuses it in the app's
   code. Use bytesToBase64 from the space SDK, or compare the bytes.
5. A box that people type text into carries the server's own limit for the
   field it fills: {...FIELDS.action.field}. Otherwise somebody types more than
   the server takes and only hears about it when saving.
6. Code the server uses names nothing that only a browser or only Node has
   (localStorage, window, Buffer). The build for sharing refuses it.
7. A new database step can run twice: CREATE ... IF NOT EXISTS. Copies differ
   in which steps they ran. The steps up to 0014 are history and stay.
8. A box with {...FIELDS.action.field} has no maxLength, minLength or pattern of
   its own beside it: the spread brings the server's limit, and the platform
   build refuses a second one.
9. zod stands at the version the platform's own library brings. The platform
   refuses a second one, so a newer one stops every fresh install.
10. The contracts in privileged.ts use nothing that is imported but z. The
   platform makes them from that block alone and drops the other imports.
11. A box carries the limit of the action its text goes to, not of another one
   that happens to fit. The platform build compares the two.
12. A call to the server isn't put behind "only when something was typed"
   (if (name.trim()) await api...). The server decides that; the platform
   build refuses a second opinion in the page.
"""
import json
import math
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
problems = []


def look(relpath):
    path = os.path.join(ROOT, relpath)
    try:
        return open(path, encoding="utf-8").read().splitlines()
    except FileNotFoundError:
        problems.append(f"{relpath}: missing")
        return []


def server_files():
    """Every file the server is made of: its own folder, and each app file that
    one of them uses, however many steps away."""
    base = os.path.join(ROOT, "app", "server", "src")
    todo = [os.path.join(d, n) for d, _dirs, names in os.walk(base) for n in names if n.endswith(".ts")]
    seen = set()
    while todo:
        path = os.path.normpath(todo.pop())
        if path in seen or path.endswith(".test.ts"):
            continue
        seen.add(path)
        text = open(path, encoding="utf-8").read()
        # "import type" and "export type" leave nothing behind in the build.
        for m in re.finditer(r'^(?:import|export)\s+(?!type\b)(?:[^;"]*?\sfrom\s+)?"(\.[^"]+)"', text, re.M):
            target = os.path.join(os.path.dirname(path), m.group(1))
            todo += [target + end for end in (".ts", ".tsx", "/index.ts", "/index.tsx") if os.path.isfile(target + end)][:1]
    return sorted(os.path.relpath(p, ROOT) for p in seen)


PLATFORM_ZOD = "4.4.3"


def check_zod():
    asked = json.loads("\n".join(look("app/package.json")) or "{}").get("dependencies", {}).get("zod")
    if asked != PLATFORM_ZOD:
        problems.append(f"app/package.json: zod {asked}, but the platform holds {PLATFORM_ZOD} and takes no second one (docs/DEVELOPER_GUIDE.md, 6)")


def check_dynamic_imports():
    for relpath in server_files():
        for n, line in enumerate(look(relpath), 1):
            if line.strip().startswith(("//", "*", "/*")):
                continue
            # import("./x").Name is a type and leaves nothing behind.
            if re.search(r"(?<![\w$.])import\s*\((?!\s*[\"'][^\"']*[\"']\s*\)\s*\.\s*[A-Z])", line):
                problems.append(
                    f"{relpath}:{n}: dynamic import in code the server uses; "
                    "the platform build refuses it — import the module at the top of the file instead"
                )


def check_server_names():
    for relpath in server_files():
        for n, line in enumerate(look(relpath), 1):
            if line.strip().startswith(("//", "*", "/*")):
                continue
            m = re.search(r"(?<![\w$.\"'`])(localStorage|sessionStorage|window|document|navigator|Buffer|process|require)\s*[.(\[]", line)
            if m:
                problems.append(f"{relpath}:{n}: the server uses this file and has no {m.group(1)}; move it to a file only the screens use")


def check_database_steps():
    base = os.path.join(ROOT, "app", "drizzle")
    for name in sorted(os.listdir(base)):
        if not name.endswith(".sql") or name[:4] <= "0014":
            continue
        for n, line in enumerate(look(f"app/drizzle/{name}"), 1):
            if re.search(r"\bCREATE\s+(?:UNIQUE\s+)?(?:TABLE|INDEX)\s+(?!IF\s+NOT\s+EXISTS)", line, re.I):
                problems.append(f"app/drizzle/{name}:{n}: write CREATE ... IF NOT EXISTS, so the step can run twice")


def check_spread_bytes():
    for sub in ("app/client/src", "app/server/src"):
        for dirpath, _dirs, names in os.walk(os.path.join(ROOT, sub)):
            for name in sorted(names):
                if not name.endswith((".ts", ".tsx")):
                    continue
                relpath = os.path.relpath(os.path.join(dirpath, name), ROOT)
                for n, line in enumerate(look(relpath), 1):
                    if line.strip().startswith(("//", "*", "/*")):
                        continue
                    if re.search(r"from(CharCode|CodePoint)\s*(\(\s*\.\.\.|\.apply\s*\()", line):
                        problems.append(
                            f"{relpath}:{n}: bytes spread into String.fromCharCode; the platform build "
                            "refuses it — use bytesToBase64 from @hatch/space-sdk/client, or compare the bytes"
                        )


def limited_fields():
    """The text fields of each action that have a limit: {action: {field}}."""
    text = "\n".join(look("app/server/src/actions.ts"))
    starts = [(m.group(1), m.start()) for m in re.finditer(r"^  (\w+): defineAction\(\{", text, re.M)]
    out = {}
    for i, (name, at) in enumerate(starts):
        body = text[at:starts[i + 1][1] if i + 1 < len(starts) else len(text)]
        request = body.split("response:", 1)[0]
        out[name] = set(re.findall(r"(\w+):\s*z\s*\.string\(\)(?:\s*\.\w+\((?:/[^\n]*?/|[^()\n]*)\))*?\s*\.(?:max|regex)\(", request))
    return out


def tag_at(text, start):
    """The whole opening tag that starts here, arrow functions and all."""
    depth = 0
    for i in range(start, len(text)):
        if text[i] == "{":
            depth += 1
        elif text[i] == "}":
            depth -= 1
        elif text[i] == ">" and depth == 0:
            return text[start:i + 1]
    return text[start:]


def check_form_limits():
    limits = limited_fields()
    base = os.path.join(ROOT, "app", "client", "src")
    for dirpath, _dirs, names in os.walk(base):
        for name in sorted(names):
            if not name.endswith(".tsx"):
                continue
            relpath = os.path.relpath(os.path.join(dirpath, name), ROOT)
            text = "\n".join(look(relpath))
            feeds = {}
            for m in re.finditer(r"\bapi\s*\.(\w+)\(\{(.*?)\}\s*,?\s*\)", text, re.S):
                for field in limits.get(m.group(1), ()):
                    v = re.search(rf"(?:^|[,\s]){field}\s*(?::\s*(\w+)(?:\.trim\(\))?\s*)?(?:,|$)", m.group(2).strip())
                    if v:
                        feeds.setdefault(v.group(1) or field, f"FIELDS.{m.group(1)}.{field}")
            for m in re.finditer(r"<(?:input|textarea)\b", text):
                tag = tag_at(text, m.start())
                own = re.search(r"\b(maxLength|minLength|pattern)=", tag)
                if own and "...FIELDS." in tag:
                    line = text.count("\n", 0, m.start()) + 1
                    problems.append(f"{relpath}:{line}: {own.group(1)} beside a FIELDS spread, which brings the limit already; take it out")
                value = re.search(r"\bvalue=\{(\w+)\}", tag)
                if value and value.group(1) in feeds and "FIELDS." not in tag and not re.search(r'type="(?:month|checkbox|radio)"', tag):
                    line = text.count("\n", 0, m.start()) + 1
                    problems.append(f"{relpath}:{line}: a box without the server's limit; add {{...{feeds[value.group(1)]}}}")


def check_contracts():
    text = "\n".join(look("app/server/src/privileged.ts"))
    at = text.find("definePrivilegedContracts({")
    end = text.find("\n});", at)
    for names in re.findall(r"^import (?:type )?\{([^}]*)\} from", text, re.M):
        for name in (n.strip().split(" as ")[-1] for n in names.split(",")):
            if name and name != "z" and re.search(rf"\b{re.escape(name)}\b", text[at + 26:end]):
                problems.append(f"app/server/src/privileged.ts: a contract uses the imported {name}; write it out there")


def other_actions(text):
    """Boxes with the limit of one action whose text is sent to another."""
    for part in re.finditer(r"^(?:export )?function \w.*?(?=^(?:export )?function \w|\Z)", text, re.M | re.S):
        body = part.group(0)
        for m in re.finditer(r"<(?:input|textarea)\b", body):
            tag = tag_at(body, m.start())
            has, value = re.search(r"\.\.\.FIELDS\.(\w+)\.", tag), re.search(r"\bvalue=\{(\w+)\}", tag)
            if not has or not value:
                continue
            calls = re.findall(r"\bapi\s*\.(\w+)\(\{([^{}]*)\}", body)
            to = {name for name, args in calls if re.search(rf"\b{value.group(1)}\b", args)}
            if to and has.group(1) not in to:
                yield text.count("\n", 0, part.start() + m.start()) + 1, has.group(1), sorted(to)


def check_other_actions():
    base = os.path.join(ROOT, "app", "client", "src")
    for dirpath, _dirs, names in os.walk(base):
        for name in sorted(n for n in names if n.endswith(".tsx")):
            relpath = os.path.relpath(os.path.join(dirpath, name), ROOT)
            for line, has, to in other_actions("\n".join(look(relpath))):
                problems.append(f"{relpath}:{line}: a box with the limit of {has}, but its text goes to {', '.join(to)}; use that one's")


def guarded_calls(text):
    """The lines where a call waits for a box to be filled."""
    return [text.count("\n", 0, m.start()) + 1 for m in re.finditer(r"\bif \(!?\w+\.trim\(\)[^)]*\)\s*\{?\s*(?:await |void )?api\s*\.\w+\(", text)]


def check_guarded_calls():
    base = os.path.join(ROOT, "app", "client", "src")
    for dirpath, _dirs, names in os.walk(base):
        for name in sorted(n for n in names if n.endswith(".tsx")):
            relpath = os.path.relpath(os.path.join(dirpath, name), ROOT)
            for line in guarded_calls("\n".join(look(relpath))):
                problems.append(f"{relpath}:{line}: a call behind a check of what was typed; call it anyway and let the server decide")


def check_pdf_cap():
    limit = None
    for sub in ("app/client/src", "app/server/src"):
        base = os.path.join(ROOT, sub)
        for dirpath, _dirs, names in os.walk(base):
            for name in sorted(names):
                if not name.endswith((".ts", ".tsx")):
                    continue
                relpath = os.path.relpath(os.path.join(dirpath, name), ROOT)
                for n, line in enumerate(look(relpath), 1):
                    m = re.search(r"\bMAX_FILE_BYTES\s*=\s*([\d_]+)", line)
                    if m:
                        if limit is not None:
                            problems.append(f"{relpath}:{n}: MAX_FILE_BYTES is defined twice; keep the one in app/client/src/statement.ts")
                        elif relpath != "app/client/src/statement.ts":
                            problems.append(f"{relpath}:{n}: MAX_FILE_BYTES belongs in app/client/src/statement.ts, the one place it is defined")
                        limit = int(m.group(1).replace("_", ""))
    if limit is None:
        problems.append("app/client/src/statement.ts: MAX_FILE_BYTES is not defined")
        return
    needed = math.ceil(limit / 3) * 4
    lines = look("app/server/src/actions.ts")
    text = "\n".join(lines)
    m = re.search(r"base64:\s*z\.string\(\)\.min\(\d+\)\.max\(([^)]+)\)", text)
    if not m:
        problems.append("app/server/src/actions.ts: the readPdf base64 limit was not found; it must be worked out from MAX_FILE_BYTES")
        return
    arg = m.group(1).strip()
    if re.fullmatch(r"[\d_]+", arg):
        problems.append(
            f"app/server/src/actions.ts: the readPdf base64 limit is typed by hand ({arg}); "
            f"work it out from MAX_FILE_BYTES instead — a {limit}-byte file needs {needed} characters, "
            "and a hand-typed number can quietly stop matching the file-size limit"
        )
        return
    d = re.search(rf"\b{re.escape(arg)}\s*=\s*([^;]+);", text)
    expr = re.sub(r"\s+", "", d.group(1)) if d else ""
    if "MAX_FILE_BYTES" not in expr or "/3" not in expr or "*4" not in expr:
        problems.append(
            "app/server/src/actions.ts: the readPdf base64 limit must be worked out from MAX_FILE_BYTES "
            "(four characters for every three bytes), so it can never disagree with the file-size limit"
        )


def check_strict_types():
    runsh = "\n".join(look("tools/local/run.sh"))
    m = re.search(r"tsconfig\.base\.json\" <<'JSON'\n(.*?)\nJSON", runsh, re.S)
    if not m:
        problems.append("tools/local/run.sh: the tsconfig.base.json it writes was not found")
        return
    try:
        options = json.loads(m.group(1)).get("compilerOptions", {})
    except json.JSONDecodeError:
        problems.append("tools/local/run.sh: the tsconfig.base.json it writes is not valid JSON")
        return
    for flag in ("strict", "noUnusedLocals", "noUnusedParameters", "noUncheckedIndexedAccess"):
        if options.get(flag) is not True:
            problems.append(
                f"tools/local/run.sh: the type check must keep the platform setting {flag}: true; "
                "loosening it lets faults through that only the platform build catches"
            )
    for relpath in ("app/client/tsconfig.json", "app/server/tsconfig.json"):
        if '"extends": "../tsconfig.base.json"' not in "\n".join(look(relpath)):
            problems.append(f"{relpath}: must extend ../tsconfig.base.json, so the platform's strict settings apply")


def main() -> int:
    check_zod()
    check_dynamic_imports()
    check_server_names()
    check_database_steps()
    check_spread_bytes()
    check_form_limits()
    check_contracts()
    check_other_actions()
    check_guarded_calls()
    check_pdf_cap()
    check_strict_types()
    for p in problems:
        print(p)
    print("Platform build rules hold." if not problems else f"{len(problems)} platform rule(s) broken.")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
