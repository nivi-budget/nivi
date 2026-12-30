"""python3 -m unittest discover tools/release"""

import json
import subprocess
import sys
import tarfile
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE))
from files import app_files  # noqa: E402

BUILD = 'export const VERSION: string = "%s";\nconst COMMIT = "$Format:%%h$";\n'


def write(root: Path, files: dict) -> None:
    for rel, text in files.items():
        (root / rel).parent.mkdir(parents=True, exist_ok=True)
        (root / rel).write_text(text)


def run(*args, ok=True) -> dict:
    r = subprocess.run([sys.executable, str(HERE / "install.py"), *map(str, args)], capture_output=True, text=True)
    out = json.loads(r.stdout)
    assert out["ok"] is ok and r.returncode == (0 if ok else 1), r.stdout + r.stderr
    return out


class Install(unittest.TestCase):
    def setUp(self):
        t = tempfile.TemporaryDirectory()
        self.addCleanup(t.cleanup)
        self.dir = Path(t.name)
        self.space, self.backups = self.dir / "space", self.dir / "backups"
        self.one = {"client/src/build.ts": BUILD % "1.0.0", "client/src/a.ts": "a1", "server/src/old.ts": "old", "drizzle/1.sql": "one"}
        self.two = {"client/src/build.ts": BUILD % "1.1.0", "client/src/a.ts": "a2", "client/src/new.ts": "new", "client/src/assets/fonts/f.woff2": "letters", "drizzle/1.sql": "one", "drizzle/2.sql": "two"}
        write(self.space, {**self.one, "space.json": "mine", "package.json": '{"dependencies":{"react":"1"}}', "client/fonts/x.woff2": "font"})
        self.apply("1.0.0", self.one, "--first")

    def release(self, version, files, packages=None):
        src = self.dir / version / "app"
        write(src, files)
        f = self.dir / f"{version}.json"
        f.write_text(json.dumps({"version": version, "packages": packages or {"react": "1"}, "files": app_files(src)}))
        return f, src

    def apply(self, version, files, *more, ok=True, packages=None):
        f, src = self.release(version, files, packages)
        return run("apply", "--space", self.space, "--release", f, "--list", self.list(), "--from", src, "--commit", "0123abc", "--backups", self.backups, *more, ok=ok)

    def list(self, versions=("1.1.0", "1.1.0-alpha.1", "1.0.1", "1.0.0")):
        f = self.dir / "releases.json"
        f.write_text(json.dumps({"releases": [{"version": v, "commit": "0123abc" + "0" * 33} for v in versions]}))
        return f

    def text(self, rel):
        return (self.space / rel).read_text()

    def test_only_what_changed_is_fetched_and_the_copys_own_files_stay(self):
        f, _ = self.release("1.1.0", self.two)
        plan = run("plan", "--space", self.space, "--release", f, "--list", self.list())
        self.assertEqual(plan["fetch"], ["client/src/a.ts", "client/src/assets/fonts/f.woff2", "client/src/build.ts", "client/src/new.ts", "drizzle/2.sql"])
        self.assertEqual((plan["remove"], plan["own"]), (["server/src/old.ts"], []))
        self.apply("1.1.0", self.two)
        self.assertEqual((self.text("client/src/a.ts"), self.text("space.json"), self.text("client/fonts/x.woff2")), ("a2", "mine", "font"))
        self.assertIn('COMMIT = "0123abc"', self.text("client/src/build.ts"))
        self.assertFalse((self.space / "server/src/old.ts").exists())
        self.assertEqual(run("plan", "--space", self.space, "--release", f, "--list", self.list())["fetch"], [])

    def test_the_way_back(self):
        out = self.apply("1.1.0", self.two)
        run("restore", "--space", self.space, "--backup", out["backup"])
        self.assertEqual((self.text("client/src/a.ts"), self.text("server/src/old.ts")), ("a1", "old"))
        self.assertFalse((self.space / "client/src/new.ts").exists())
        self.assertTrue((self.space / "drizzle/2.sql").exists())
        self.apply("1.1.0", self.two)

    def test_only_a_release_of_the_list_goes_in(self):
        before = self.text("client/src/a.ts")
        said = [
            self.apply("main", self.two, ok=False),
            self.apply("1.1.0-alpha.1", self.two, ok=False),
            self.apply("1.2.0", self.two, ok=False),
        ]
        for x, words in zip(said, ("work in progress", "try-out version", "not in the list")):
            self.assertIn(words, x["why"])
        f, src = self.release("1.1.0", self.two)
        other = run("apply", "--space", self.space, "--release", f, "--list", self.list(), "--from", src, "--commit", "9999999", "--backups", self.backups, ok=False)
        self.assertIn("from the tag v1.1.0", other["why"])
        self.assertIn("Say --list", run("plan", "--space", self.space, "--release", f, ok=False)["why"])
        self.assertEqual(self.text("client/src/a.ts"), before)

    def test_a_try_out_or_a_test_build_goes_in_when_it_was_asked_for(self):
        self.apply("1.1.0-alpha.1", self.two, "--early")
        self.assertEqual(self.text("client/src/a.ts"), "a2")
        self.apply("main", self.one, "--test-build")
        self.assertEqual(self.text("client/src/a.ts"), "a1")

    def test_a_persons_own_change_stops_it(self):
        write(self.space, {"client/src/a.ts": "mine"})
        self.assertEqual(self.apply("1.1.0", self.two, ok=False)["own"], ["client/src/a.ts"])
        self.assertEqual((self.text("client/src/a.ts"), self.text("server/src/old.ts")), ("mine", "old"))

    def test_the_line_end_the_platform_adds_is_no_change_of_a_person(self):
        journal = "drizzle/meta/_journal.json"
        self.one[journal] = self.two[journal] = "{}"
        self.apply("1.0.1", self.one)
        write(self.space, {journal: "{}\n"})
        f, _ = self.release("1.1.0", self.two)
        plan = run("plan", "--space", self.space, "--release", f, "--list", self.list())
        self.assertEqual((plan["own"], journal in plan["fetch"]), ([], False))
        self.apply("1.1.0", self.two)

    def test_a_wrong_file_changes_nothing(self):
        f, src = self.release("1.1.0", self.two)
        (src / "client/src/new.ts").write_text("something else")
        args = ("apply", "--space", self.space, "--release", f, "--list", self.list(), "--from", src, "--commit", "0123abc", "--backups", self.backups)
        self.assertIn("not the file of this release", run(*args, ok=False)["why"])
        self.assertEqual(self.text("client/src/a.ts"), "a1")

    def test_missing_packages_and_files_outside_are_refused(self):
        self.assertEqual(self.apply("1.1.0", self.two, ok=False, packages={"react": "1", "chart": "2"})["packages"], {"chart": "2"})
        # Another version of a package is not the one the tests ran against.
        self.assertEqual(self.apply("1.1.0", self.two, ok=False, packages={"react": "2"})["packages"], {"react": "2"})
        f = self.dir / "bad.json"
        f.write_text(json.dumps({"version": "9.0.0", "packages": {}, "files": {"client/../../x.ts": "0"}}))
        run("plan", "--space", self.space, "--release", f, "--list", self.list(), ok=False)

    def test_packages_that_the_platform_keeps_as_files_are_read(self):
        # After the first build package.json holds paths, not versions (M153).
        def pack(name, version):
            (self.space / "packages").mkdir(exist_ok=True)
            f = self.dir / "package.json"
            f.write_text(json.dumps({"name": name, "version": version}))
            with tarfile.open(self.space / f"packages/{name}.tgz", "w:gz") as t:
                t.add(f, "package/package.json")

        write(self.space, {"package.json": json.dumps({"dependencies": {"react": "1", "zip": "file:./packages/zip.tgz"}})})
        want = {"react": "1", "zip": "0.8.4", "sdk": "file:/opt/sdk.tgz"}
        named = lambda: self.apply("1.1.0", self.two, ok=False, packages=want)["packages"]  # noqa: E731
        pack("zip", "0.8.2")
        self.assertEqual(named(), {"zip": "0.8.4", "sdk": "file:/opt/sdk.tgz"})
        pack("zip", "0.8.4")
        self.assertEqual(named(), {"sdk": "file:/opt/sdk.tgz"})
        (self.space / "packages/zip.tgz").write_text("not a package")
        self.assertIn("zip", named())
        pack("zip", "0.8.4")
        write(self.space, {"package.json": json.dumps({"dependencies": {"react": "1", "zip": "file:./packages/zip.tgz", "sdk": "file:/x/sdk.tgz"}})})
        self.apply("1.1.0", self.two, packages=want)

    def test_the_whole_archive_works_too(self):
        f, src = self.release("1.1.0", self.two)
        with tarfile.open(self.dir / "r.tar.gz", "w:gz") as t:
            t.add(src, "nivi-1.1.0/app")
        run("apply", "--space", self.space, "--release", f, "--list", self.list(), "--from", self.dir / "r.tar.gz", "--commit", "0123abc", "--backups", self.backups)
        self.assertEqual(self.text("client/src/a.ts"), "a2")

    def test_a_download_holds_the_app_and_nothing_for_developers(self):
        """An install needs no hooks, no tests and no tools but the install script."""
        repo = HERE.parents[1]
        with open(self.dir / "d.tar", "wb") as f:
            subprocess.run(["git", "archive", "--worktree-attributes", "HEAD"], cwd=repo, stdout=f, check=True)
        out = self.dir / "download"
        with tarfile.open(self.dir / "d.tar") as t:
            t.extractall(out, filter="data")
        names = {p.relative_to(out).as_posix() for p in out.rglob("*") if p.is_file()}
        self.assertEqual({n for n in names if n.startswith("tools/")}, {"tools/release/files.py", "tools/release/install.py"})
        self.assertEqual({n for n in names if n.startswith((".git", "tests/")) and n != ".gitattributes"}, set())
        self.assertEqual({n for n in names if (out / n).stat().st_mode & 0o111}, set())
        self.assertLessEqual({"LICENSE", "THIRD_PARTY.md", "releases.json", "docs/INSTALL.md", "docs/RELEASES.md", "docs/MUSE_CONTEXT.md", "app/package.json"}, names)
        self.assertEqual(app_files(out / "app"), app_files(repo / "app"))


if __name__ == "__main__":
    unittest.main()
