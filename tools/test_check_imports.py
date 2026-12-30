"""python3 -m unittest discover -s tools -p "test_*.py" """

import json
import sys
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE))
import check_imports  # noqa: E402


def write(root: Path, files: dict) -> None:
    for rel, text in files.items():
        (root / rel).parent.mkdir(parents=True, exist_ok=True)
        (root / rel).write_text(text)


class CheckImports(unittest.TestCase):
    def setUp(self):
        t = tempfile.TemporaryDirectory()
        self.addCleanup(t.cleanup)
        self.root = Path(t.name)
        write(self.root, {
            "app/client/src/a.ts": 'import { x } from "left-pad";\nimport { y } from "@scope/tool/sub";\nimport "./own";\n',
            "app/client/src/build.ts": 'export const VERSION: string = "1.0.0";\n',
            "app/server/src/b.ts": 'import { readFileSync } from "node:fs";\nimport { z } from "zod";\n',
            "app/package.json": json.dumps({"dependencies": {"left-pad": "1", "zod": "2"}, "devDependencies": {"@scope/tool": "3"}}),
            "releases.json": json.dumps({"releases": [{"version": "1.0.0"}]}),
            "releases/1.0.0.json": json.dumps({"version": "1.0.0", "packages": {"left-pad": "1", "zod": "2", "@scope/tool": "3"}}),
        })

    def test_a_declared_tree_passes(self):
        self.assertEqual(check_imports.problems(self.root), [])

    def test_a_package_missing_from_package_json_is_named(self):
        write(self.root, {"app/package.json": json.dumps({"dependencies": {"zod": "2"}, "devDependencies": {"@scope/tool": "3"}})})
        found = check_imports.problems(self.root)
        self.assertTrue(any("'left-pad'" in line and "app/package.json" in line for line in found), found)

    def test_a_package_missing_from_the_release_is_named(self):
        write(self.root, {"releases/1.0.0.json": json.dumps({"version": "1.0.0", "packages": {"zod": "2", "@scope/tool": "3"}})})
        found = check_imports.problems(self.root)
        self.assertTrue(any("'left-pad'" in line and "release" in line for line in found), found)

    def test_on_main_the_release_list_is_not_compared(self):
        # "main" runs ahead of the last release: a package package.json has
        # just gained must pass even though no release list knows it yet,
        # and the release files are not read at all.
        write(self.root, {"app/client/src/build.ts": 'export const VERSION: string = "main";\n'})
        (self.root / "releases/1.0.0.json").unlink()
        (self.root / "releases.json").unlink()
        self.assertEqual(check_imports.problems(self.root), [])

    def test_a_release_is_compared_with_its_own_versions_list(self):
        # The list that counts is releases/<VERSION>.json, not the newest
        # entry of releases.json: 1.0.0's list is complete here, 2.0.0's is not.
        write(self.root, {
            "app/client/src/build.ts": 'export const VERSION: string = "2.0.0";\n',
            "releases/2.0.0.json": json.dumps({"version": "2.0.0", "packages": {"zod": "2", "@scope/tool": "3"}}),
        })
        found = check_imports.problems(self.root)
        self.assertTrue(any("'left-pad'" in line and "2.0.0" in line for line in found), found)

    def test_relative_and_builtin_imports_need_no_package(self):
        self.assertIsNone(check_imports.package_name("./own"))
        self.assertIsNone(check_imports.package_name("../up"))
        self.assertIsNone(check_imports.package_name("node:fs"))
        self.assertIsNone(check_imports.package_name("fs"))
        self.assertIsNone(check_imports.package_name("bun:test"))
        self.assertEqual(check_imports.package_name("@scope/tool/sub"), "@scope/tool")
        self.assertEqual(check_imports.package_name("unpdf/pdfjs"), "unpdf")


if __name__ == "__main__":
    unittest.main()
