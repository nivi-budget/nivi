import tempfile
import unittest
from pathlib import Path

from ui_passed import passed, right_run


def run(id, sha="a", conclusion="success", event="pull_request"):
    return {"id": id, "sha": sha, "conclusion": conclusion, "event": event}


class UiPassed(unittest.TestCase):
    def test_only_a_good_run_on_the_same_files_counts(self):
        same, other = [{"sha": "a", "tree": "T"}], [{"sha": "a", "tree": "X"}]
        self.assertEqual(right_run("T", same, [run(1), run(2)]), 2)
        self.assertIsNone(right_run("T", other, [run(1)]))
        self.assertIsNone(right_run("T", same, [run(1, conclusion="failure"), run(2, sha="b"), run(3, event="workflow_dispatch")]))
        self.assertIsNone(right_run("T", [], [run(1)]))

    def test_only_the_whole_suite_with_a_full_score_counts(self):
        with tempfile.TemporaryDirectory() as d:
            f = Path(d)
            (f / "checklist.csv").touch()
            (f / "score.md").write_text("# UI test score: 100.0 out of 100\n")
            self.assertFalse(passed(f))
            (f / "whole").touch()
            self.assertTrue(passed(f))
            (f / "score.md").write_text("# UI test score: 99.9 out of 100\n")
            self.assertFalse(passed(f))


if __name__ == "__main__":
    unittest.main()
