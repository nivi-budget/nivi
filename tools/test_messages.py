import pathlib
import re
import unittest

from check_messages import wrong

GOOD = {"id": "a", "kind": "info", "title": "Hello", "button": {"label": "Look", "open": "https://example.com/a"}}


class Messages(unittest.TestCase):
    def of(self, **more):
        return wrong({"messages": [{**GOOD, **more}], "feedback": None})

    def test_a_good_one(self):
        self.assertEqual(self.of(), [])
        self.assertEqual(self.of(kind="offer", until="2027-01-31", eligibility={"countries": ["India", "US", "united-kingdom"], "rollout": 10, "group": "testers", "maxVersion": "1.0.0-alpha.4"}), [])

    def test_what_the_app_would_leave_out(self):
        for more in (
            {"kind": "loud"}, {"title": ""}, {"text": "x" * 301}, {"from": "31.1.2027"}, {"until": "2027-02-30"},
            {"eligibility": {"minVersion": "1.0"}}, {"eligibility": {"countries": ["atlantis"]}}, {"eligibility": {"rollout": 101}}, {"eligibility": {"planet": "earth"}}, {"untill": "2027-01-01"}, {"kind": "offer"},
            {"button": {"label": "Go", "open": "http://example.com"}}, {"button": {"label": "Go", "open": "https://a@b"}},
        ):
            self.assertEqual(len(self.of(**more)), 1, more)

    def test_the_guide_names_every_country(self):
        root = pathlib.Path(__file__).parent.parent
        names = re.findall(r'region: "\w\w", name: "([^"]+)"', (root / "app/client/src/countries/list.ts").read_text())
        listed = (root / "docs/MESSAGES.md").read_text().split("### Countries")[1].split("\n\n")[2]
        self.assertEqual(re.sub(r"\s+", " ", listed).strip(" ."), ", ".join(names))

    def test_the_form(self):
        form = {"url": "https://docs.google.com/forms/d/e/" + "x" * 56 + "/formResponse"}
        fields = {k: "entry.1" for k in ("text", "kind", "page", "contact", "version")}
        self.assertEqual(wrong({"messages": [], "feedback": {**form, **fields}}), [])
        self.assertEqual(len(wrong({"messages": [], "feedback": form})), 1)
        self.assertEqual(len(wrong({"messages": [], "feedback": {**fields, "url": "https://example.com"}})), 1)
