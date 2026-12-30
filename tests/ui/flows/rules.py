"""Rules that file purchases by themselves."""
from kit import flow



@flow("RULE-WORDS", "Rules", "Write a rule as a sentence", bank=True)
def sentence(t, me):
    with t.step("Open Rules from Settings"):
        t.budget(me, shops=[("Zyx Studio", 2600, None)])
        me.go("Settings")
        me.tap("Rules")
        me.sees("No rules yet")
    with t.step("Write a sentence, and the app shows the rule it understood"):
        me.g.get_by_placeholder("Put Uber over 20").fill("Put Zyx Studio over 20 in Travel")
        me.tap("Make the rule")
        me.sees("Travel", "What will change")
    with t.step("It says which purchase would change"):
        me.sees("1 purchase")
    with t.step("Save it"):
        me.tap("Save rule")
        me.g.wait_for_timeout(800)
        assert me.data()["ruleDefs"] if "ruleDefs" in me.data() else me.data()["rules"]
    with t.step("A purchase from that shop that the bank sends is filed by the rule"):
        me.go("Accounts")
        me.show()
        me.tap("Add", exact=True)
        me.tap("Look for my bank accounts")
        me.sees("Made-up Card", within=10)
        me.tap("Made-up Card")
        me.g.get_by_role("button", name="Add").filter(visible=True).last.click()
        me.g.wait_for_timeout(2500)
        assert any(x["merchant"] == "Zyx Studio" and x["category"] == "Travel" for x in me.data()["transactions"])


@flow("RULE-FORM", "Rules", "Build a rule step by step")
def builder(t, me):
    with t.step("Start a rule for a shop"):
        t.budget(me, shops=[("Pine Bakery", 1200, None)])
        me.jump("settings", section="rules")
        me.tap("New rule")
        me.field("Shop name words").fill("Pine")
    with t.step("Choose what it does"):
        me.tap("Add an action")
        me.dialog().get_by_role("button").filter(has_text="ategory").first.click()
        me.g.wait_for_timeout(300)
        me.pick("Category to set", "Groceries")
        me.sees("Groceries")
    with t.step("Let it change the purchases already there"):
        me.field("Also these past purchases").check()
        me.tap("Save rule")
        me.g.wait_for_timeout(1200)
        assert me.data()["transactions"][0]["category"] == "Groceries"
    with t.step("The list shows the rule"):
        me.sees("Pine", "Groceries")
    with t.step("Delete it"):
        more = me.g.get_by_role("button", name="More actions for this rule").filter(visible=True)
        if more.count():
            more.first.click()
            me.g.wait_for_timeout(300)
        me.g.get_by_role("button", name="Delete").or_(me.g.get_by_role("menuitem", name="Delete")).filter(visible=True).last.click()
        me.g.wait_for_timeout(800)
        me.sees("No rules yet")
