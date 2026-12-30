import unittest

from check_platform import guarded_calls, other_actions


class OtherActions(unittest.TestCase):
    def of(self, action):
        page = f"""function Page() {{
  const save = () => api.saveSetting({{ key: "household_name", value: household.trim() }});
  return <input {{...FIELDS.{action}.value}} value={{household}} onChange={{(e) => setHousehold(e.target.value)}} />;
}}
"""
        return list(other_actions(page))

    def test_the_action_the_text_goes_to(self):
        self.assertEqual(self.of("saveSetting"), [])

    def test_another_action_is_named(self):
        self.assertEqual(self.of("createWorkbook"), [(3, "createWorkbook", ["saveSetting"])])


class GuardedCalls(unittest.TestCase):
    def test_a_call_behind_what_was_typed(self):
        self.assertEqual(guarded_calls("a\nif (firstName.trim()) await api.setWriterId({ writerId: firstName });"), [2])

    def test_a_call_that_is_always_made(self):
        self.assertEqual(guarded_calls("await api.setWriterId({ writerId: firstName }).catch(() => undefined);"), [])
