"""Day to day: purchases, sorting them, the review page, money owed."""
import re

from kit import flow

SHOPS = [("Harbor Market", 2450, "Groceries"), ("Maple Diner", 4000, None)]


def find(me, shop):
    return [x for x in me.data()["transactions"] if x["merchant"] == shop and not x["deletedAt"]]


def open_it(me, shop):
    me.jump("transaction", id=find(me, shop)[-1]["txnId"])


def pick(me, name, label="Category"):
    """A category: from the field of a form, or in the dialog that asks only for it."""
    if me.dialog().get_by_role("button", name=re.compile(f"^{label}:")).count():
        me.pick(label, name)
        return
    me.dialog().get_by_label("Find a category").fill(name)
    me.g.wait_for_timeout(200)
    me.dialog().get_by_role("button", name=name, exact=True).first.click()
    me.g.wait_for_timeout(300)


@flow("DAY-ADD", "Purchases", "Add purchases and money in by hand")
def add(t, me):
    def new(shop, amount, category):
        me.tap("Add", exact=True)
        me.dialog().get_by_label("Shop or merchant").fill(shop)
        me.dialog().get_by_label("Amount").fill(amount)
        if category:
            pick(me, category)
        me.dialog().get_by_role("button", name="Add").last.click()
        me.g.wait_for_timeout(500)

    with t.step("Open Transactions in a budget with nothing in it yet"):
        t.budget(me)
        me.go("Transactions")
        assert me.title() == "Transactions"
    with t.step("Add a purchase with a category"):
        new("Harbor Market", "24.50", "Groceries")
        me.sees("Harbor Market", "24.50")
    with t.step("Add a second one straight after"):
        new("Maple Diner", "40", "Restaurants")
        me.sees("Maple Diner")
        assert len(me.data()["transactions"]) == 2
    with t.step("Add money that came in"):
        me.tap("Add", exact=True)
        me.dialog().get_by_role("button", name="Money in").click()
        me.dialog().get_by_label("Who paid you").fill("Harbor Foods pay")
        me.dialog().get_by_label("Amount").fill("2680")
        pick(me, "Paychecks")
        me.dialog().get_by_role("button", name="Add it").click()
        me.g.wait_for_timeout(500)
        assert find(me, "Harbor Foods pay")[0]["amount"] == -2680
    with t.step("Every one reaches the sheet"):
        me.saved()
    with t.step("They are still there when the app is opened again"):
        me.again()
        me.go("Transactions")
        me.sees("Harbor Market", "Maple Diner", "Harbor Foods pay")
    with t.step("The budget counts the two purchases as spent"):
        me.go("Home")
        me.sees("$65")


def wallet(me):
    return next(a for a in me.data()["accounts"] if a["acctType"] == "cash")


def add_form(me):
    me.go("Transactions")
    me.tap("Add", exact=True)


def add_it(me):
    me.dialog().get_by_role("button", name="Add it").click()
    me.g.wait_for_timeout(700)


@flow("DAY-CASH", "Purchases", "Pay in cash, take cash out and count it")
def cash(t, me):
    with t.step("Pay for something with Cash, though there is no Cash account yet"):
        t.budget(me)
        add_form(me)
        me.dialog().get_by_label("Shop or merchant").fill("Pine Bakery")
        me.dialog().get_by_label("Amount").fill("12.50")
        me.dialog().get_by_label("Paid with").select_option(label="Cash")
        me.sees("This adds a Cash account")
        # In view though the list of categories goes on below.
        b = me.dialog().get_by_role("button", name="Add it").bounding_box()
        assert b["y"] + b["height"] <= me.g.evaluate("innerHeight")
        me.shot("pay-with-cash")
        add_it(me)
        assert find(me, "Pine Bakery")[0]["accountName"] == "Cash"
        assert wallet(me)["currentBalance"] is None
    with t.step("Open the Cash account: it says that nobody has counted it"):
        me.jump("account", id=wallet(me)["accountId"])
        me.sees("Not counted yet", "Pine Bakery")
        me.sees_not("Counted today")
    with t.step("Count it"):
        me.tap("Count your cash")
        me.dialog().get_by_label("What you have in cash").fill("40")
        me.dialog().get_by_role("button", name="Save").click()
        me.g.wait_for_timeout(700)
        assert wallet(me)["currentBalance"] == 40
        me.sees("$40")
    with t.step("Take $200 out of a machine"):
        add_form(me)
        me.dialog().get_by_role("button", name="From an ATM").click()
        me.dialog().get_by_label("Amount").fill("200")
        me.sees("It goes into Cash")
        me.shot("cash-from-an-atm")
        add_it(me)
        assert find(me, "ATM withdrawal")[0]["category"] == "ATM withdrawal"
        assert wallet(me)["currentBalance"] == 240
        # The bank account is kept by hand: the money is in one place, not in two.
        assert next(a for a in me.data()["accounts"] if a["name"] == "Everyday checking")["currentBalance"] == 4000
        me.sees("−$12.50")
        me.sees_not("−$212.50")
    with t.step("“Undo” takes it out of the wallet again"):
        me.tap("Undo")
        me.g.wait_for_timeout(900)
        assert wallet(me)["currentBalance"] == 40
    with t.step("Count less than there should be: the rest was spent"):
        me.jump("account", id=wallet(me)["accountId"])
        me.tap("Count your cash")
        me.dialog().get_by_label("What you have in cash").fill("33")
        me.sees("The missing $7")
        me.shot("cash-missing")
        me.dialog().get_by_role("button", name="Save").click()
        me.g.wait_for_timeout(700)
        assert wallet(me)["currentBalance"] == 33
        assert find(me, "Cash spent")[0]["needsReview"]
    with t.step("Everything reaches the sheet and is there when the app is opened again"):
        me.saved()
        me.again()
        me.jump("account", id=wallet(me)["accountId"])
        me.sees("$33")


@flow("DAY-ATM", "Purchases", "Cash from an ATM without a Cash account")
def atm(t, me):
    def out(keep):
        add_form(me)
        me.dialog().get_by_role("button", name="From an ATM").click()
        me.dialog().get_by_label("Amount").fill("60")
        me.sees("Keep track of my cash")
        if not keep:
            me.dialog().get_by_label("Keep track of my cash").uncheck()
            me.sees("counts as spent now")
        add_it(me)

    with t.step("Take cash out and don't keep track: all of it is spent"):
        t.budget(me)
        out(False)
        assert find(me, "ATM withdrawal")[0]["category"] == "Cash withdrawn"
        assert not [a for a in me.data()["accounts"] if a["acctType"] == "cash"]
    with t.step("Take cash out and keep track: it goes into a new Cash account"):
        out(True)
        assert wallet(me)["currentBalance"] == 60
    with t.step("The purchase says where the money went"):
        me.jump("transaction", id=next(x for x in find(me, "ATM withdrawal") if x["category"] == "ATM withdrawal")["txnId"])
        me.sees("This went into Cash")
    with t.step("Only the first $60 is spent"):
        me.go("Home")
        me.sees("$60")
        me.sees_not("$120")
    with t.step("Both reach the sheet"):
        me.saved()


@flow("DAY-CHANGE", "Purchases", "Change, note, split and delete a purchase")
def change(t, me):
    with t.step("Open a purchase from the list"):
        t.budget(me, shops=SHOPS)
        me.go("Transactions")
        me.g.get_by_text("−$40.00").filter(visible=True).last.click()
        me.sees("Split this purchase")
    with t.step("Give it a category"):
        open_it(me, "Maple Diner")
        me.tap("Change", exact=True)
        pick(me, "Restaurants")
        assert find(me, "Maple Diner")[0]["category"] == "Restaurants"
    with t.step("“Undo” takes the category back"):
        me.tap("Undo")
        me.g.wait_for_timeout(600)
        assert find(me, "Maple Diner")[0]["category"] != "Restaurants"
    with t.step("Write a note"):
        me.field("Note").fill("Dinner with the made-up neighbors")
        me.field("Note").blur()
        me.g.wait_for_timeout(700)
        assert find(me, "Maple Diner")[0]["note"].startswith("Dinner")
    with t.step("Add a tag"):
        me.field("Tags").fill("trip")
        me.field("Tags").blur()
        me.g.wait_for_timeout(700)
        me.again()
        open_it(me, "Maple Diner")
        assert me.field("Tags").input_value() == "trip"
    with t.step("Split it in two categories"):
        me.tap("Split this purchase")
        for i, (amount, cat) in enumerate((("30", "Restaurants"), ("10", "Gifts"))):
            me.dialog().get_by_label(f"Part {i + 1}", exact=True).fill(amount)
            pick(me, cat, f"Category of part {i + 1}")
        me.tap("Split it")
        me.g.wait_for_timeout(700)
        me.sees("Gifts", "$30", "$10")
    with t.step("Delete a purchase"):
        open_it(me, "Harbor Market")
        me.tap("Delete this purchase")
        me.g.wait_for_timeout(700)
        assert not find(me, "Harbor Market")
    with t.step("“Undo” brings it back"):
        me.tap("Undo")
        me.g.wait_for_timeout(900)
        assert find(me, "Harbor Market")
    with t.step("Every change reaches the sheet"):
        me.saved()


@flow("DAY-FIND", "Purchases", "Search and filter the list")
def search(t, me):
    with t.step("Open the list"):
        t.budget(me, shops=[*SHOPS, ("Pine Bakery", 1200, "Groceries"), ("Harbor Foods pay", -268000, "Paychecks")])
        me.go("Transactions")
        me.sees("Pine Bakery")
    with t.step("Search for a shop"):
        me.g.get_by_placeholder("Search").or_(me.g.get_by_label("Search transactions")).filter(visible=True).first.fill("pine")
        me.g.wait_for_timeout(500)
        me.sees("Pine Bakery")
        me.sees_not("Maple Diner")
    with t.step("Clear the search"):
        me.g.get_by_placeholder("Search").or_(me.g.get_by_label("Search transactions")).filter(visible=True).first.fill("")
        me.g.wait_for_timeout(500)
        me.sees("Maple Diner")
    with t.step("Show only what has no category"):
        me.filters()
        me.tap("No category")
        me.sees("Maple Diner")
        me.sees_not("Pine Bakery")
    with t.step("Show only money in"):
        me.tap("Money in")
        me.sees("Harbor Foods pay")
        me.sees_not("Pine Bakery")
    with t.step("Show all of them again"):
        me.tap("All", exact=True)
        me.sees("Pine Bakery", "Harbor Foods pay")
    with t.step("Go to the month before and come back"):
        me.tap("Previous month")
        me.sees_not("Pine Bakery")
        me.tap("Next month")
        me.sees("Pine Bakery")
    with t.step("Show all months"):
        me.tap("All months")
        me.sees("Pine Bakery")
    with t.step("Open everything from one shop"):
        me.tap("Month", exact=True)
        me.tap("See everything from Pine Bakery")
        me.sees("Pine Bakery", "$12")


@flow("DAY-REVIEW", "Purchases", "Sort what needs a decision")
def review(t, me):
    with t.step("Home says that a purchase needs a category"):
        t.budget(me, shops=[("Maple Diner", 4000, None), ("Zyx Studio", 2000, None), ("Corner Books", 1500, None), ("Riverside Garden", 3650, None)])
        me.sees("no category yet")
    with t.step("Open Review from there"):
        me.tap("Review", exact=True)
        me.sees("Needs deciding")
    with t.step("Choose a category from the whole list"):
        shop = [s for s in ("Maple Diner", "Zyx Studio", "Corner Books", "Riverside Garden") if s in me.text()][0]
        me.tap("All categories")
        pick(me, "Entertainment")
        me.g.wait_for_timeout(500)
        assert sum(x["category"] == "Entertainment" for x in me.data()["transactions"]) == 1, shop
    with t.step("“Always for this shop” counts for one shop, and is not ticked for the next"):
        me.g.get_by_label("Always for this shop").first.check()
        me.tap("All categories")
        pick(me, "Gifts")
        me.g.wait_for_timeout(700)
        assert not me.g.get_by_label("Always for this shop").first.is_checked()
        assert len(me.data()["rules"]) + len(me.data()["merchants"]) >= 1
    with t.step("“Leave as it is” moves on without a category"):
        me.tap("Leave as it is")
        me.g.wait_for_timeout(500)
    with t.step("Add a note from the menu"):
        me.g.get_by_role("button", name="More", exact=True).filter(visible=True).last.click()
        me.g.wait_for_timeout(300)
        me.g.get_by_role("menuitem", name="Add a note").or_(me.g.get_by_role("button", name="Add a note")).filter(visible=True).last.click()
        me.dialog().get_by_label("Note").fill("Ask about this")
        me.dialog().get_by_role("button", name="Save").last.click()
        me.g.wait_for_timeout(500)
        assert any(x["note"] == "Ask about this" for x in me.data()["transactions"])
    with t.step("When all is sorted, the page says so"):
        me.tap("All categories")
        pick(me, "Gifts")
        me.g.wait_for_timeout(700)
        me.sees_not("Needs deciding")


@flow("DAY-MANY", "Purchases", "File several purchases at once")
def several(t, me):
    with t.step("Choose “Select several”"):
        t.budget(me, shops=[("Maple Diner", 4000, None), ("Zyx Studio", 2000, None), ("Pine Bakery", 1200, "Groceries")])
        me.go("Transactions")
        me.tap("More actions")
        me.g.get_by_role("menuitem", name="Select several").click()
        me.g.wait_for_timeout(300)
    with t.step("Tick two purchases"):
        for x in me.g.locator("main input[type=checkbox]:visible").all()[:2]:
            x.check()
        me.sees("2 chosen")
    with t.step("File them together"):
        me.tap("File them together")
        pick(me, "Entertainment")
        me.g.wait_for_timeout(800)
        assert sum(x["category"] == "Entertainment" for x in me.data()["transactions"]) == 2


@flow("DAY-OWED", "Purchases", "Money somebody will pay back")
def owed(t, me):
    with t.step("Open “Owed to you”"):
        t.budget(me)
        me.go("Owed to you")
        me.sees("Nothing is owed to you")
    with t.step("Write down who owes what"):
        me.tap("Someone will pay you back")
        me.field("Who will pay you back").fill("Sam")
        me.field("What it is for").fill("Tickets")
        me.dialog().get_by_label("Amount").fill("60")
        me.tap("Add it")
        me.sees("Sam", "$60")
    with t.step("Say that it has arrived"):
        me.tap("It arrived")
        me.g.wait_for_timeout(700)
        assert me.data()["owed"][0]["status"] != "open", me.data()["owed"]
