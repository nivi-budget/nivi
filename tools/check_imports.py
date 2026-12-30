#!/usr/bin/env python3
"""Stops a change that imports a package a copy does not have.

The platform build is the first place an undeclared package fails today:
the code imports it, every local check passes, and only the build of a
copy finds that the package was never installed there. That is too late.

This check scans the app's source (app/client/src and app/server/src,
.ts and .tsx) for the packages it imports, and names any imported package
that is missing from either of the two lists a copy is built from:

1. app/package.json, in "dependencies" or "devDependencies", and
2. when this code is a release — the VERSION in app/client/src/build.ts
   is not "main" — that release's own packages, in
   releases/<VERSION>.json.

On "main" only the first list is used: main runs ahead of the last
release, whose list cannot know a package a change has just added.
package.json is the right list there, and the release's list is copied
from it when a release is cut (tools/release/cut.py).

Relative imports (./x, ../x) are this app's own files, Node and Bun
builtins (fs, node:path, bun:test, ...) need no package, and @space/...
is the platform's own name for this app's server side, so all three are
left out. A scoped name counts as its first two parts (@scope/name),
any other name as its first part (name/sub/path is the package "name").

  check_imports.py [--root DIR]

--root is the repository root; it is where this script's tools folder
sits, unless said otherwise. Only Python's own library is used.
"""
import argparse
import json
import re
import sys
from pathlib import Path

# Node's builtins, with or without the "node:" in front, and Bun's.
BUILTINS = {
    "assert", "buffer", "child_process", "cluster", "console", "constants",
    "crypto", "dgram", "dns", "domain", "events", "fs", "http", "http2",
    "https", "inspector", "module", "net", "os", "path", "perf_hooks",
    "process", "punycode", "querystring", "readline", "repl", "stream",
    "string_decoder", "sys", "timers", "tls", "trace_events", "tty",
    "url", "util", "v8", "vm", "wasi", "worker_threads", "zlib",
    "bun", "bun:test",
}

SPECIFIERS = [
    # import ... from "x" and export ... from "x", at the start of a line:
    # a statement, not the word "import" inside a sentence or a string.
    re.compile(r"""^[ \t]*(?:import|export)\b[^;"']*?\bfrom\s*["']([^"']+)["']""", re.M),
    re.compile(r"""^[ \t]*import\s*["']([^"']+)["']""", re.M),  # import "x"
    re.compile(r"""\bimport\s*\(\s*["']([^"']+)["']"""),  # import("x")
    re.compile(r"""\brequire\s*\(\s*["']([^"']+)["']"""),  # require("x")
]


def package_name(specifier: str):
    """The package a specifier belongs to, or None when it needs none."""
    if not specifier or specifier.startswith((".", "/", "\\")):
        return None
    if specifier.startswith(("node:", "bun:")):
        return None
    if specifier.startswith("@space/"):
        return None  # the platform's own names for this app's server side
    name = specifier.split("/")[0]
    if name in BUILTINS:
        return None
    if specifier.startswith("@"):
        parts = specifier.split("/")
        return "/".join(parts[:2]) if len(parts) > 1 else specifier
    return name


def imported_packages(root: Path) -> dict:
    """{package: first file that imports it}, over the app's source."""
    found = {}
    for sub in ("app/client/src", "app/server/src"):
        base = root / sub
        if not base.is_dir():
            continue
        for path in sorted(base.rglob("*")):
            if path.suffix not in (".ts", ".tsx") or not path.is_file():
                continue
            text = path.read_text(encoding="utf-8", errors="replace")
            for pattern in SPECIFIERS:
                for m in pattern.finditer(text):
                    pkg = package_name(m.group(1))
                    if pkg:
                        found.setdefault(pkg, path.relative_to(root).as_posix())
    return found


def declared_in_package_json(root: Path) -> set:
    path = root / "app" / "package.json"
    data = json.loads(path.read_text(encoding="utf-8"))
    return set(data.get("dependencies", {})) | set(data.get("devDependencies", {}))


VERSION_LINE = re.compile(r"""^\s*export\s+const\s+VERSION(?::\s*string)?\s*=\s*["']([^"']+)["']""", re.M)


def build_version(root: Path):
    """The VERSION this code says it is, or None when build.ts does not say."""
    path = root / "app" / "client" / "src" / "build.ts"
    try:
        text = path.read_text(encoding="utf-8", errors="replace")
    except FileNotFoundError:
        return None
    m = VERSION_LINE.search(text)
    return m.group(1) if m else None


def release_packages(root: Path, version: str) -> set:
    """The packages of one release, from releases/<version>.json."""
    manifest = root / "releases" / f"{version}.json"
    return set(json.loads(manifest.read_text(encoding="utf-8"))["packages"])


def problems(root: Path) -> list:
    """One line per imported package that a copy would not have."""
    try:
        in_package_json = declared_in_package_json(root)
    except (FileNotFoundError, json.JSONDecodeError, KeyError) as e:
        return [f"app/package.json: could not be read ({e})"]
    # The release's list is compared only when this code is that release:
    # on "main" the last release's list would refuse every new package.
    version = build_version(root)
    in_release = None
    if version is not None and version != "main":
        try:
            in_release = release_packages(root, version)
        except (FileNotFoundError, json.JSONDecodeError, KeyError) as e:
            return [f"releases/{version}.json: the packages of release {version} could not be read ({e})"]
    out = []
    for pkg, where in sorted(imported_packages(root).items()):
        if pkg not in in_package_json:
            out.append(f"{where}: package '{pkg}' is imported but is not in app/package.json")
        if in_release is not None and pkg not in in_release:
            out.append(f"{where}: package '{pkg}' is imported but is not in release {version}'s packages (releases/{version}.json)")
    return out


def main() -> int:
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("--root", default=str(Path(__file__).resolve().parent.parent), help="repository root (default: this script's repository)")
    o = a.parse_args()
    found = problems(Path(o.root))
    for line in found:
        print(line)
    print("Every imported package is declared." if not found else f"{len(found)} imported package(s) to declare.")
    return 1 if found else 0


if __name__ == "__main__":
    sys.exit(main())
