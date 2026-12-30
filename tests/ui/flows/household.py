"""Changing the household's settings later."""
from kit import flow

from .day import pick  # noqa: F401


@flow("HOME-SETTINGS", "Settings", "Change dates, pay and the second currency later")
def later(t, me):
    with t.step("Change how dates look"):
        t.budget(me)
        me.go("Settings")
        me.tap("Country, currency, numbers and dates", "Change how dates look", "25 Dec 2026", "Save")
        me.g.wait_for_timeout(700)
        me.jump("country-setup")
        me.sees("25 Dec 2026")
    with t.step("Show net worth in a second currency"):
        me.pick("Second currency", "Indian Rupee", "INR")
        me.tap("Save")
        me.g.wait_for_timeout(700)
        me.jump("settings")
        assert me.data()["settings"]["second_currency"] == "INR"
    with t.step("Fix an exchange rate by hand"):
        me.tap("Exchange rates")
        me.pick("Currency for the hand-fixed rate", "Indian Rupee", "INR")
        me.dialog().get_by_label("Rate: how many").fill("90")
        me.tap("Save the rate")
        me.g.wait_for_timeout(700)
        me.close()
    with t.step("Accounts can show both"):
        me.go("Accounts")
        me.show()
        me.sees("$4,200", "INR")
    with t.step("All of it reaches the sheet"):
        me.saved()


@flow("HOME-CATEGORIES", "Settings", "Categories and groups")
def categories(t, me):
    with t.step("Make a group"):
        t.budget(me, shops=[("Paw Clinic", 9000, None)])
        me.jump("settings", section="categories")
        me.tap("New group")
        me.dialog().get_by_label("Name").fill("Garden")
        me.tap("Add the group")
        me.g.wait_for_timeout(700)
        me.sees("Garden")
    with t.step("Groups start folded and say how many categories are in use"):
        me.sees("in use")
        me.sees_not("Groceries")
    with t.step("Make a category in it"):
        me.tap("New category")
        me.dialog().get_by_label("Name").fill("Seeds")
        me.dialog().get_by_label("Group").select_option(label="Garden")
        me.tap("Add the category")
        me.g.wait_for_timeout(700)
        assert me.category("Seeds")
    with t.step("Give it another name"):
        me.sees("Seeds")  # its group has unfolded by itself
        me.tap("Change Seeds")
        me.dialog().get_by_label("Name").fill("Seeds and soil")
        me.tap("Save", exact=True)
        me.g.wait_for_timeout(700)
        me.sees("Seeds and soil")
    with t.step("Switch a category on"):
        me.field("Find a category").fill("gifts rec")
        me.g.get_by_role("switch", name="Switch Gifts received on or off").click()
        me.g.wait_for_timeout(700)
        me.saved()
    with t.step("Finding one shows it and no other; what is not there is said"):
        me.sees_not("Seeds and soil")
        me.field("Find a category").fill("zzz")
        me.sees("No category has that in its name")
        me.field("Find a category").fill("")
    with t.step("A group that was unfolded is still unfolded after going away"):
        me.jump("home")
        me.jump("settings", section="categories")
        me.sees("Seeds and soil")
    with t.step("Remove the group: its category moves to the one that is chosen"):
        me.tap("Remove the Garden group")
        me.dialog().get_by_label("Move them to").select_option(label="Housing")
        me.tap("Remove the group")
        me.g.wait_for_timeout(900)
        assert next(c for c in me.data()["categories"] if c["name"] == "Seeds and soil")["groupId"] == "housing"
        assert me.g.get_by_role("region", name="Garden group").count() == 0


@flow("HOME-UNDO", "Settings", "Activity: take a change back")
def activity(t, me):
    with t.step("Every change is in the list"):
        t.budget(me, shops=[("Harbor Market", 2450, "Groceries")])
        me.go("Settings")
        me.tap("Activity")
        me.sees("Added Harbor Market")
    with t.step("“Undo” takes one back"):
        me.tap("Undo")
        me.g.wait_for_timeout(900)
        assert not [x for x in me.data()["transactions"] if not x["deletedAt"]]


@flow("HOME-NEXT", "Settings", "Start the next year")
def next_year(t, me):
    with t.step("See what would be copied"):
        t.budget(me)
        y = int(me.data()["today"][:4]) + 1
        me.go("Settings")
        me.tap(f"Start {y}", "Show me what would be copied")
        me.g.wait_for_timeout(700)
    with t.step("Start the year"):
        me.dialog().get_by_role("button", name="Start").last.click()
        me.g.wait_for_timeout(2500)
        if me.dialog().count():
            me.close()
    with t.step("Its plan opens"):
        me.jump("planner", tab="budget", year=y)
        me.sees(str(y))


@flow("HOME-NEWYEAR", "Settings", "New Year's Day: the budget goes on by itself", each={
    "US": dict(say="United States", country="united-states", currency="USD", sign="$", zone="America/Los_Angeles"),
    "IN": dict(say="India", country="india", currency="INR", sign="₹", zone="Asia/Kolkata", lang="en-IN")})
def new_year(t, me, country, currency, sign):
    with t.step("In December a budget with rent, food and saving"):
        t.clock("2026-12-31T06:00:00Z")
        t.budget(me, country=country, currency=currency, shops=[("Harbor Market", 5000, "Groceries")])
        ids = {c["name"]: c["categoryId"] for c in me.data()["categories"]}
        for name, cents in (("Rent or mortgage", 145000), ("Groceries", 40000), ("Retirement", 20000)):
            me.call("setPlan", categoryId=ids[name], month="2026-12", cents=cents, scope="onwards")
        me.saved()
    with t.step("On January 1 the same amounts are there, and nothing is spent"):
        t.clock("2027-01-01T18:00:00Z")
        me.g.wait_for_timeout(1500)
        me.jump("budget")
        me.sees("January 2027", f"{sign}2,050")
        me.sees_not("didn't save")
    with t.step("An amount can be changed at once"):
        me.call("setPlan", categoryId=ids["Groceries"], month="2027-01", cents=42000, scope="onwards")
        me.again()
        me.jump("budget")
        me.sees(f"{sign}2,070")
        me.saved()
    with t.step("December stays as it was"):
        me.tap("Previous month")
        me.sees("December 2026", f"{sign}2,050")
    with t.step("Every page opens in the new year"):
        for page in ("home", "transactions", "accounts", "goals", "bills", "income", "annual", "reports", "checkin", "close-month"):
            me.jump(page)
            assert not me.wrong(), (page, me.wrong())
        me.jump("planner", tab="budget", year=2027)
        me.sees("2027")


@flow("HOME-LEAVE", "Settings", "Disconnect and delete the app's copy")
def leave(t, me):
    with t.step("The app asks before it does anything"):
        t.budget(me)
        me.go("Settings")
        me.tap("Disconnect and delete my data")
        me.sees("stays exactly as it is")
    with t.step("“Keep everything” changes nothing"):
        me.tap("Keep everything")
        assert me.data()["accounts"]
    with t.step("Delete the app's copy, and the setup starts again"):
        me.tap("Disconnect and delete my data", "Delete my data here")
        me.g.wait_for_timeout(2500)
        me.again()
        me.sees("Is there a budget already?")
    with t.step("The sheet still holds the budget: joining it brings everything back"):
        me.tap("Join a budget that exists")
        me.field("Link to the budget sheet").fill(t.sheet_link())
        me.tap("Connect")
        me.g.wait_for_timeout(3000)
        assert [a["name"] for a in me.data()["accounts"]] == ["Everyday checking"]


@flow("HOME-NEWSHEET", "Settings", "Start over with a new sheet")
def new_sheet(t, me):
    with t.step("“Create a new sheet” asks first and says what becomes of the old one"):
        t.budget(me, shops=[("Harbor Market", 2450, "Groceries")])
        me.jump("settings", section="connections")
        me.tap("Create a new sheet")
        me.sees("Start with a new sheet?", "stays in your Google Drive")
    with t.step("“Cancel” changes nothing"):
        me.tap("Cancel")
        assert len(me.data()["transactions"]) == 1
    with t.step("With the example plan, the new one has its amounts and items, and no purchases"):
        me.tap("Create a new sheet")
        me.g.get_by_role("radio", name="An example plan").check()

        def slowly(route):  # as Google is: the page has to say what it is doing
            if "createWorkbook" in (route.request.post_data or ""):
                me.g.wait_for_timeout(1500)
            route.continue_()

        me.g.route("**/actions", slowly)
        me.tap("Make the new sheet")
        me.sees("Making “__Nivi_Budget” with all its tabs")
        me.g.wait_for_timeout(3000)
        d = me.data()
        assert not d["transactions"] and len(d["items"]) > 10, (len(d["transactions"]), len(d["items"]))
        assert d["settings"]["country"] == "united-states", d["settings"]
    with t.step("“Go back to it” brings the first one back, with its purchase"):
        me.tap("Skip and open the app")
        me.jump("settings", section="connections")
        me.sees("Before this one, the app showed")
        me.tap("Go back to it")
        me.g.wait_for_timeout(2500)
        assert [x["merchant"] for x in me.data()["transactions"]] == ["Harbor Market"], me.data()["transactions"]
