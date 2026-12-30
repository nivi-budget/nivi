"""The budget: amounts, categories, the year, closing a month."""
import re

from kit import flow

from .day import pick

SHOPS = [("Harbor Market", 2450, "Groceries")]


def unfold(me, name):
    """On a phone the lines are folded, and the amount is one tap further."""
    if me.phone:
        for x in ("Unfold all", "Open all"):
            if me.has(x):
                me.tap(x)
        if me.has(f"More about {name}"):
            me.tap(f"More about {name}")


def amount(me, name, value):
    unfold(me, name)
    me.tap(f"Change the amount for {name}")
    f = me.field(f"Amount for {name}")
    f.fill(value)
    if me.has("Save", exact=True):
        me.tap("Save", exact=True)
    else:
        f.press("Enter")
    me.g.wait_for_timeout(700)


@flow("BUD-AMOUNT", "Budget", "Give a category a monthly amount")
def monthly(t, me):
    with t.step("Open the budget of this month"):
        t.budget(me, shops=SHOPS)
        me.go("Budget")
        me.sees("Groceries" if not me.phone else "Food")
    with t.step("Set an amount"):
        amount(me, "Groceries", "400")
        me.sees("$400")
    with t.step("What is left is worked out: $400 less $24.50"):
        me.sees(re.compile(r"\$37[56]"))
    with t.step("Change it to another amount"):
        amount(me, "Groceries", "500")
        me.sees("$500")
    with t.step("Next month has the amount too"):
        me.tap("Next month")
        me.sees("$500")
    with t.step("The month before has not changed"):
        me.tap("Previous month", "Previous month")
        assert "$500" not in me.g.locator("main").inner_text()
    with t.step("It reaches the sheet and is there after opening the app again"):
        me.saved()
        me.again()
        me.jump("budget")
        me.sees("$500")


@flow("BUD-FIRST", "Budget", "The very first amount of a new budget")
def first(t, me):
    with t.step("Nothing is planned yet, and nothing is called over"):
        t.budget(me, shops=SHOPS)
        me.jump("budget")
        me.sees_not("over", "too much assigned")
    with t.step("On a phone “Set amount” stands in the row, and the amount is open to type in"):
        if me.phone:
            unfold(me, "Groceries")
            me.tap("Set the amount for Groceries")
            me.field("Amount for Groceries").press("Escape")
    with t.step("A category's own page has “Set amount” too"):
        me.jump("category", id=me.category("Groceries")["categoryId"])
        me.sees_not("of $0")
        me.tap("Set amount")
        me.field("Amount for Groceries").fill("400")
    with t.step("A first amount is for this month and the next ones, unless you say otherwise"):
        assert me.g.get_by_role("button", name="This + future").filter(visible=True).first.get_attribute("aria-pressed") == "true"
        me.tap("Save", exact=True)
        me.g.wait_for_timeout(700)
        me.sees("from now on")
        assert me.category("Groceries")["baseMonthlyAmount"] == 400
    with t.step("The other categories still ask for theirs"):
        me.jump("budget")
        if me.phone:
            unfold(me, "Restaurants")
            assert me.button("Set the amount for Restaurants").count(), "no Set amount any more"
    with t.step("With no income planned, nobody is told that too much is assigned"):
        me.sees_not("too much assigned", "more than you expect to earn")


@flow("BUD-CATEGORY", "Budget", "Make a category and look at its page")
def category(t, me):
    with t.step("Add a category"):
        t.budget(me, shops=SHOPS)
        me.go("Budget")
        me.tap("Add category")
        me.dialog().get_by_label("Name").fill("Piano lessons")
        me.dialog().get_by_label("Amount per month").fill("120")
        me.tap("Add the category")
        me.g.wait_for_timeout(700)
        assert me.category("Piano lessons")
    with t.step("Its page shows the amount"):
        me.jump("category", id=me.category("Piano lessons")["categoryId"])
        me.sees("Piano lessons", "$120")
    with t.step("Move money from it to Groceries"):
        me.tap("Move money")
        me.dialog().get_by_label("Amount").fill("20")
        me.pick("Move it to", "Groceries")
        me.dialog().get_by_role("button", name="Move it").last.click()
        me.g.wait_for_timeout(700)
        me.sees("$100")
    with t.step("Open the page of a category with purchases"):
        me.jump("category", id=me.category("Groceries")["categoryId"])
        me.sees("Harbor Market", "This year")
    with t.step("Show all its months"):
        me.tap("Show all months")
        me.sees("Harbor Market")
    with t.step("Plan it by the year instead"):
        me.tap("Edit plan")
        me.dialog().get_by_label("Non-Monthly/Annual").check()
        me.g.wait_for_timeout(300)
        me.sees("a year")
        me.close()


@flow("BUD-YEARLY", "Budget", "A cost that comes once a year")
def yearly(t, me):
    with t.step("Open Non-Monthly/Annual"):
        t.budget(me)
        me.jump("annual")
        me.sees("12-month timeline")
    with t.step("Add a cost paid once a year"):
        me.tap("Add", exact=True)
        me.dialog().get_by_label("Name").fill("Made-up club")
        me.dialog().get_by_label("Amount per year").fill("600")
        me.dialog().get_by_label("Paid once a year").check()
        me.g.wait_for_timeout(200)
        me.sees("$50 a month")
        me.dialog().get_by_role("button", name="Add", exact=True).click()
        me.g.wait_for_timeout(900)
    with t.step("The page shows it and the total for the year"):
        me.sees("Made-up club", "$600")
    with t.step("The month's budget sets a part of it aside"):
        me.jump("category", id=me.category("Made-up club")["categoryId"])
        me.sees("$50")


@flow("BUD-PLANNER", "Budget", "Plan the whole year in one table")
def planner(t, me):
    with t.step("Open the year from the budget"):
        t.budget(me, shops=SHOPS)
        me.go("Budget")
        me.tab("Year")
        assert me.title() == "Budget"
    with t.step("Choose the table of 12 months"):
        me.jump("planner", tab="budget", year=int(me.data()["today"][:4]))
        me.sees("Groceries" if not me.phone else "Food")
    with t.step("Show what was spent, then the plan and the spending together"):
        if me.phone:  # one month at a time, plan and spending in one line
            me.sees("Food", "$0")
        else:
            me.tab("Spent")
            me.sees("$25")
            me.tab("Both")
            me.sees("$25")
    with t.step("Go to the income side of the plan"):
        me.tab("Income")
        me.sees("Total income")
    with t.step("Next year opens, and this year again"):
        y = int(me.data()["today"][:4])
        me.tap("Next year")
        me.sees(str(y + 1))
        me.tap("Previous year")
        me.sees(str(y))


@flow("BUD-CLOSE", "Budget", "Close a month and do the weekly check-in")
def close(t, me):
    with t.step("Open “Close a month” from Settings"):
        t.budget(me, shops=[*SHOPS, ("Maple Diner", 3000, "Restaurants")])
        for name, cents in (("Groceries", 9000), ("Restaurants", 1000)):
            me.call("setPlan", categoryId=me.category(name)["categoryId"], month=me.data()["today"][:7], cents=cents, scope="month")
        me.again()
        me.go("Settings")
        me.tap("Close a month")
        me.sees("Move what's left")
    with t.step("What went over can be covered right there"):
        me.sees("Restaurants went $20 over")
        me.tap("Cover it")
        me.sees("Cover Restaurants")
        me.dialog().get_by_role("button", name=re.compile("^(Move|Cover)")).last.click()
        me.g.wait_for_timeout(600)
        me.sees_not("went $20 over")
        assert sum(m["amount"] for m in me.data()["moves"] if m["toCategory"] == me.category("Restaurants")["categoryId"]) == 20
    with t.step("Go through every step to the last"):
        for _ in range(6):
            if me.has("Continue", exact=True):
                me.tap("Continue", exact=True)
            elif me.has("Skip"):
                me.tap("Skip")
        me.sees("Done")
    with t.step("Open the weekly check-in"):
        me.go("Weekly check-in")
        me.sees("0 of 4 done")
    with t.step("Tick a step"):
        me.g.get_by_role("checkbox").first.click(force=True)
        me.sees("1 of 4 done")
    with t.step("The tick is still there after opening the app again"):
        me.saved()
        me.again()
        me.jump("checkin")
        me.sees("1 of 4 done")


def items_of(me, name):
    """The listed items of a category, where the category stands on the Budget page."""
    me.jump("budget")
    if me.phone:
        unfold(me, name)
    elif me.has(f"Show the items in {name}"):
        me.tap(f"Show the items in {name}")


def item(me, name):
    return next(i for i in me.data()["items"] if i["name"] == name)


def add_item(me, name, cents, often=None, due=None):
    me.field("New item").fill(name)
    me.g.get_by_role("form", name=re.compile("^Add an item to")).filter(visible=True).get_by_label("Amount").fill(cents)
    if often:
        me.field("How often").select_option(label=often)
    if due:
        me.field("Due in").select_option(label=due)
    me.button("Add", exact=True).click()
    me.g.wait_for_timeout(700)


@flow("BUD-ITEMS", "Budget", "Listed items: add one, change its amount in its row")
def items(t, me):
    with t.step("Open the list of a category"):
        t.budget(me)
        me.call("setPlan", categoryId=me.category("Travel")["categoryId"], month=me.data()["today"][:7], cents=50000, scope="onwards")
        me.again()
        items_of(me, "Travel")
    with t.step("A name with a number in it, and its amount, each in a field of its own"):
        add_item(me, "Route 66", "100")
        assert (item(me, "Route 66")["amount"], item(me, "Route 66")["period"]) == (100, "monthly")
    with t.step("One that comes once a year, with its month"):
        add_item(me, "Train pass", "240", often="Yearly", due="June")
        i = item(me, "Train pass")
        assert (i["amount"], i["period"], i["dueMonth"]) == (240, "yearly", 6), i
    with t.step("Without a name or an amount it says what is missing"):
        me.button("Add", exact=True).click()
        me.sees("Give it a name")
    with t.step("The amount is changed in the row"):
        f = me.field("Amount for Route 66")
        f.click()
        f.fill("125")
        f.press("Enter")
        me.g.wait_for_timeout(700)
        assert item(me, "Route 66")["amount"] == 125
    with t.step("Escape leaves it as it was"):
        f = me.field("Amount for Route 66")
        f.click()
        f.fill("999")
        f.press("Escape")
        me.g.wait_for_timeout(500)
        assert item(me, "Route 66")["amount"] == 125
    with t.step("A yearly one shows its share of the month, and is changed as that"):
        f = me.field("Amount for Train pass")
        f.click()
        f.fill("30")
        f.press("Enter")
        me.g.wait_for_timeout(700)
        i = item(me, "Train pass")
        assert (i["amount"], i["period"], i["dueMonth"]) == (360, "yearly", 6), i
        me.shot("items")
    with t.step("The page of the category has the same fields"):
        me.jump("category", id=me.category("Travel")["categoryId"])
        add_item(me, "Museum card", "15")
        assert item(me, "Museum card")["amount"] == 15
    with t.step("All of it reaches the sheet"):
        me.saved()


@flow("BUD-CURRENCY", "Budget", "A plan made in dollars, and then the household moves to rupees")
def other_currency(t, me):
    with t.step("A plan in dollars, with a listed item"):
        t.budget(me)
        d = me.data()
        travel = me.category("Travel")["categoryId"]
        me.call("saveRate", month=d["today"][:7], currency="INR", rate=90)
        me.call("setPlan", categoryId=travel, month=d["today"][:7], cents=50000, scope="onwards")
        me.call("saveItem", itemId="", categoryId=travel, name="Winter holidays", cents=20000, period="monthly", month=d["today"][:7], scope="onwards")
        me.saved()
        me.again()
    with t.step("Change the currency in Settings: the plan goes along"):
        me.go("Settings")
        me.tap("Country, currency, numbers and dates")
        me.pick("Main currency", "Indian Rupee", "INR")
        me.tap("Save", exact=True)
        me.g.wait_for_timeout(2000)
        d = me.data()
        assert d["settings"]["currency"] == "INR"
        left = [c["name"] for c in d["categories"] if c["currency"] != "INR"]
        assert not left, f"still in dollars: {left[:5]}"
        assert (item(me, "Winter holidays")["amount"], item(me, "Winter holidays")["currency"]) == (18000, "INR")
    with t.step("100 typed for a new item are 100 rupees"):
        items_of(me, "Travel")
        me.sees_not("in USD", "(USD)")
        add_item(me, "Tea", "100")
        assert (item(me, "Tea")["amount"], item(me, "Tea")["currency"]) == (100, "INR"), item(me, "Tea")
    with t.step("“Edit plan” offers rupees"):
        me.jump("category", id=travel)
        me.tap("Edit plan")
        me.sees("Amounts are in")
        text = me.dialog().inner_text()
        assert "Indian Rupee" in text and "Dollar" not in text, text[-500:]
        me.close()
    with t.step("A plan that was left in dollars before says so, and is changed with one button"):
        me.call("planInCurrency", **{"from": "INR", "to": "USD"})
        me.again()
        me.jump("budget")
        me.sees("This plan was made in")
        me.shot("left-in-dollars")
        items_of(me, "Travel")
        me.sees("a month in USD")
        add_item(me, "Coffee", "50")
        assert (item(me, "Coffee")["amount"], item(me, "Coffee")["currency"]) == (50, "INR"), "a new item starts in the household's currency"
        me.tap("Change to INR")
        me.g.wait_for_timeout(1500)
        me.sees_not("This plan was made in", "in USD")
        assert {i["currency"] for i in me.data()["items"]} == {"INR"}
    with t.step("All of it reaches the sheet"):
        me.saved()
