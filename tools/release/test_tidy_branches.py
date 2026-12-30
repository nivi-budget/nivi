import unittest

from tidy_branches import finished


def pull(branch, sha="1", merged=True, open=False):
    return {"branch": branch, "sha": sha, "merged": merged, "open": open}


class Finished(unittest.TestCase):
    def test_only_merged_work_goes(self):
        branches = {
            "main": "1", "notices": "1", "release/1.0": "1", "stable": "1",
            "claude/done": "1", "muse/done": "1", "claude/more-since": "2", "claude/closed": "1", "claude/never-asked": "1", "claude/open-again": "1",
        }  # fmt: skip
        pulls = [
            pull("main"), pull("release/1.0"), pull("claude/done"), pull("muse/done"), pull("claude/more-since"),
            pull("claude/closed", merged=False), pull("claude/open-again"), pull("claude/open-again", merged=False, open=True),
        ]  # fmt: skip
        self.assertEqual(finished(branches, pulls), ["claude/done", "muse/done"])


if __name__ == "__main__":
    unittest.main()
