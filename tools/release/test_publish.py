"""The public repository gets finished versions and nothing of the workshop's people."""

import json
import os
import sys
import tarfile
import tempfile
import unittest
from pathlib import Path
from unittest import mock

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE))
from publish import WORDS, git, named, owner, publish, words  # noqa: E402

WHO = ("-c", "user.name=Some Person", "-c", "user.email=person@example.org", "-c", "commit.gpgsign=false")


def write(root: Path, files: dict) -> None:
    for rel, text in files.items():
        (root / rel).parent.mkdir(parents=True, exist_ok=True)
        (root / rel).write_text(text)


class Publish(unittest.TestCase):
    def setUp(self):
        t = tempfile.TemporaryDirectory()
        self.addCleanup(t.cleanup)
        self.dir = Path(t.name)
        self.shop, self.home, self.clone = self.dir / "shop", self.dir / "home.git", self.dir / "clone"
        self.shop.mkdir()
        git(self.shop, "init", "-q", "-b", "main")
        git(self.shop, "remote", "add", "origin", "https://github.com/someperson/nivi")
        git(self.dir, "init", "-q", "--bare", "-b", "main", str(self.home))
        git(self.dir, "clone", "-q", str(self.home), str(self.clone))

    def version(self, v: str, **files: str) -> str:
        entry = {"version": v, "date": "2027-01-02", "sheetFormat": 3, "reads": [3], "important": False, "new": [f"New in {v}"], "fixed": []}
        write(self.shop, {"releases.json": json.dumps({"releases": [entry, {**entry, "version": "0.0.1", "commit": "f" * 40}]}), "releases/0.0.1.json": "{}", f"releases/{v}.json": '{"files": {}}'})
        write(self.shop, {"app/a.ts": v, ".github/workflows/merge.yml": "the workshop's own", ".gitattributes": "TODO.md export-ignore\n", "TODO.md": "left out of downloads", "tool.sh": "#!/bin/sh\n", **files})
        (self.shop / "tool.sh").chmod(0o755)
        git(self.shop, *WHO, "add", "-A")
        git(self.shop, *WHO, "commit", "-q", "-m", f"cut {v}")
        git(self.shop, "tag", f"v{v}")
        return f"v{v}"

    def list(self) -> list:
        return json.loads((self.clone / "releases.json").read_text())["releases"]

    def test_a_version_arrives_whole_and_signed_by_nobody(self):
        at = publish(self.shop, self.clone, self.version("1.0.0"), "someperson")
        self.assertEqual([(r["version"], r["commit"]) for r in self.list()], [("1.0.0", at)])
        self.assertEqual(git(self.clone, "rev-parse", "HEAD~1"), at)
        # The bot there may only tag a commit whose workflows are the ones of main.
        self.assertEqual(git(self.clone, "diff", "--name-only", at, "HEAD").split("\n"), ["releases.json"])
        self.assertEqual(set(git(self.clone, "log", "--all", "--format=%an|%cn").split("\n")), {"Nivi Budget|Nivi Budget"})
        there = set(git(self.clone, "ls-files").split("\n"))
        self.assertLessEqual({"app/a.ts", "TODO.md", "releases/1.0.0.json", ".github/workflows/release.yml"}, there)
        self.assertFalse(there & {".github/workflows/merge.yml", "releases/0.0.1.json"})
        self.assertTrue((self.clone / "tool.sh").stat().st_mode & 0o100)

    def test_the_next_one_keeps_the_ones_before(self):
        one = publish(self.shop, self.clone, self.version("1.0.0", gone="x"), "someperson")
        (self.shop / "gone").unlink()
        two = publish(self.shop, self.clone, self.version("1.0.1"), "someperson")
        self.assertEqual([(r["version"], r["commit"]) for r in self.list()], [("1.0.1", two), ("1.0.0", one)])
        self.assertFalse((self.clone / "gone").exists())
        self.assertEqual({p.name for p in (self.clone / "releases").iterdir()}, {"1.0.0.json", "1.0.1.json"})
        self.assertIn("## 1.0.0", (self.clone / "CHANGELOG.md").read_text())

    def test_between_versions_only_the_pages_for_people_change(self):
        pages = {x: "old" for x in WORDS}
        publish(self.shop, self.clone, self.version("1.0.0", **pages), "someperson")
        for x in WORDS:
            (self.shop / x).write_text("new")
        (self.shop / "app/a.ts").write_text("work in progress")
        git(self.shop, *WHO, "commit", "-q", "-am", "later")
        self.assertTrue(words(self.shop, self.clone, "HEAD", "someperson"))
        self.assertEqual({(self.clone / x).read_text() for x in WORDS}, {"new"})
        self.assertEqual((self.clone / "app/a.ts").read_text(), "1.0.0")
        self.assertFalse(words(self.shop, self.clone, "HEAD", "someperson"))
        (self.shop / "README.md").write_text("by SomePerson")
        git(self.shop, *WHO, "commit", "-q", "-am", "a name")
        with self.assertRaises(SystemExit):
            words(self.shop, self.clone, "HEAD", "someperson")

    def test_what_is_out_never_changes_and_nothing_older_comes_after(self):
        publish(self.shop, self.clone, self.version("1.0.1"), "someperson")
        for tag in ("v1.0.1", self.version("1.0.0")):
            with self.assertRaises(SystemExit):
                publish(self.shop, self.clone, tag, "someperson")
        self.assertEqual([r["version"] for r in self.list()], ["1.0.1"])

    def test_from_inside_a_hook_it_stays_in_its_own_folders(self):
        with mock.patch.dict(os.environ, {"GIT_DIR": str(self.shop / ".git"), "GIT_WORK_TREE": str(self.shop)}):
            publish(self.shop, self.clone, self.version("1.0.0"), "someperson")
        self.assertEqual(git(self.shop, "log", "--format=%s"), "cut 1.0.0")

    def test_a_file_that_names_the_owner_stops_it(self):
        tag = self.version("1.0.0", **{"docs/x.md": "see github.com/SomePerson/nivi"})
        with self.assertRaises(SystemExit) as e:
            publish(self.shop, self.clone, tag, owner(self.shop))
        self.assertIn("docs/x.md", str(e.exception))
        self.assertEqual(git(self.clone, "ls-files"), "")

    def test_nothing_in_the_real_workshop_names_its_owner(self):
        repo = HERE.parents[1]
        name = owner(repo)
        # In the public repository the owner is the project, whose name is everywhere.
        if name and name != "nivi-budget":
            with tempfile.TemporaryDirectory() as t:
                tree = git(repo, "ls-files", "-z").split("\0")
                for rel in filter(None, tree):
                    if (repo / rel).is_file():
                        (Path(t) / rel).parent.mkdir(parents=True, exist_ok=True)
                        (Path(t) / rel).write_bytes((repo / rel).read_bytes())
                self.assertEqual(named(Path(t), name), [])

    def test_a_download_of_the_tag_carries_its_commit(self):
        at = publish(self.shop, self.clone, self.version("1.0.0", **{"app/b.ts": "$Format:%h$", ".gitattributes": "app/b.ts export-subst\n"}), "someperson")
        git(self.clone, "archive", "-o", str(self.dir / "d.tar"), at)
        with tarfile.open(self.dir / "d.tar") as t:
            self.assertTrue(at.startswith(t.extractfile("app/b.ts").read().decode()))


if __name__ == "__main__":
    unittest.main()
