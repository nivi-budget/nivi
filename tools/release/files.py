"""What a release is made of: every file under app/ with its checksum."""

import hashlib
import re
from pathlib import Path

# These belong to the copy, not to the release: its name, its address and the
# platform's own package file. A release only says which packages it needs.
KEEP = {"space.json", "package.json"}
STAMP = "client/src/build.ts"
# Whatever else a copy keeps beside the source is never touched.
SOURCE = {".ts", ".tsx", ".css", ".html", ".mjs", ".json", ".sql"}
# The app's fonts, with their licences.
FONTS = "client/src/assets/fonts/"
JOURNAL = "drizzle/meta/_journal.json"
MARK = re.compile(r'(const COMMIT = )"[^"]*"')


def plain(rel: str, data: bytes) -> bytes:
    """The bytes a checksum is taken of: the commit GitHub or the install script
    writes into build.ts doesn't count, nor does the line end that the platform's
    build adds to the list of database steps."""
    if rel == JOURNAL:
        return data.rstrip(b"\r\n")
    if rel != STAMP:
        return data
    return MARK.sub(r'\1""', data.decode()).encode()


def digest(rel: str, data: bytes) -> str:
    return hashlib.sha256(plain(rel, data)).hexdigest()


def stamp(data: bytes, commit: str) -> bytes:
    if not re.fullmatch(r"[0-9a-f]{7,40}", commit):
        raise SystemExit("A commit is 7 to 40 characters, 0-9 and a-f.")
    return MARK.sub(rf'\1"{commit}"', data.decode()).encode()


def app_files(app: Path) -> dict[str, str]:
    """Checksums of the source in `app`, without what the platform makes there."""
    out = {}
    for top in ("client", "server", "drizzle"):
        for p in sorted((app / top).rglob("*")):
            rel = p.relative_to(app).as_posix()
            if p.is_symlink() or not p.is_file() or re.search(r"(^|/)(node_modules|dist|\.[^/]+)(/|$)", rel):
                continue
            if p.suffix not in SOURCE and not rel.startswith(FONTS):
                continue
            out[rel] = digest(rel, p.read_bytes())
    return out
