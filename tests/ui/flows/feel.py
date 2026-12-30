"""How it feels: a task done the way a person does it, each step asked the questions of
docs/TESTING.md, "Is it pleasant to use?". Saved data alone proves nothing here."""
import json
import re

from kit import flow

from .day import add_form, find

FIELD = re.compile("^Category:")


def in_view(me, name):
    b = me.dialog().get_by_role("button", name=name, exact=True).last.bounding_box()
    assert b and b["y"] >= 0 and b["y"] + b["height"] <= me.g.evaluate("innerHeight") + 1, f"“{name}” is out of view"


def plan(me, name):
    """The twelve planned amounts of a category this year, in dollars."""
    d = me.data()
    c = next(x for x in d["categories"] if x["name"] == name)["categoryId"]
    rows = sorted((l for l in d["planLines"] if l["categoryId"] == c and l["month"][:4] == d["today"][:4]), key=lambda l: l["month"])
    return [l["override"] if l["override"] is not None else l["monthly"] for l in rows]


@flow("FEEL-ADD", "How it feels", "Add a purchase, as a person would")
def add(t, me):
    with t.step("Every field says what it wants, and there is a place for a note"):
        t.budget(me, shops=[("Pine Bakery", 1200, "Groceries")])
        add_form(me)
        for x in ("Shop or merchant", "Amount", "Paid with", "Date", "Note"):
            assert me.dialog().get_by_label(x).count(), x
    with t.step("The category is closed until it is wanted: no long list in the form"):
        assert me.g.locator("[role=option]").count() == 0
        assert me.dialog().get_by_role("button", name="Restaurants").count() == 0
        in_view(me, "Add it")
    with t.step("A tap opens the list, letters narrow it"):
        me.dialog().get_by_role("button", name=FIELD).click()
        assert me.g.locator("[role=option]").count() > 10
        me.g.get_by_role("combobox", name="Search categories").fill("rest")
        me.g.wait_for_timeout(200)
        assert me.g.locator("[role=option]").count() <= 3
        me.shot("category-open")
    with t.step("Taking one closes the list, and the field shows the choice"):
        me.g.locator("[role=option]").filter(has_text="Restaurants").click()
        me.g.wait_for_timeout(250)
        assert me.g.locator("[role=option]").count() == 0
        assert me.dialog().get_by_role("button", name="Category: Restaurants").is_visible()
        assert "rest" not in me.dialog().get_by_role("button", name=FIELD).inner_text().replace("Restaurants", "")
    with t.step("It can be changed again, by keyboard alone"):
        me.dialog().get_by_role("button", name=FIELD).press("Enter")
        me.g.keyboard.type("groc")
        me.g.keyboard.press("Enter")
        me.g.wait_for_timeout(250)
        assert me.dialog().get_by_role("button", name="Category: Groceries").is_visible()
    with t.step("Add it with a note; the note is there"):
        me.dialog().get_by_label("Shop or merchant").fill("Harbor Market")
        me.dialog().get_by_label("Amount").fill("24.50")
        me.dialog().get_by_label("Note").fill("For the made-up party")
        me.shot("add-filled")
        me.dialog().get_by_role("button", name="Add it").click()
        me.g.wait_for_timeout(600)
        x = find(me, "Harbor Market")[0]
        assert (x["category"], x["note"]) == ("Groceries", "For the made-up party"), x
    with t.step("What is missing is said beside the button, in view"):
        add_form(me)
        me.dialog().get_by_role("button", name="Add it").click()
        me.sees("Enter the shop or merchant.")


@flow("FEEL-YEAR", "How it feels", "Plan a year without typing an amount twelve times")
def year(t, me):
    y = lambda: int(me.data()["today"][:4])

    def cell(name, month, amount, onwards=None):
        if me.phone:
            for _ in range(12):
                if me.has("Previous month"):
                    me.button("Previous month").click()
            for _ in range(month):
                me.button("Next month").click()
            me.g.get_by_role("button", name=re.compile(f"^{name}: ")).filter(visible=True).first.click()
        else:
            row = me.g.locator("tr", has=me.g.get_by_role("button", name=name, exact=True)).first
            row.locator("td").nth(month).dblclick()
        box = me.g.get_by_label(re.compile(f"^Amount for {name}")).first
        box.fill(amount)
        if onwards is not None:
            me.g.get_by_role("button", name=re.compile("to Dec$" if onwards else "^Only ")).first.click()
        me.shot(f"year-cell-{'dec' if onwards else 'one'}")
        if me.phone:
            me.button("Save", exact=True).click()
        else:
            box.press("Enter")
        me.g.wait_for_timeout(700)

    with t.step("Open the year of the budget"):
        t.budget(me)
        me.jump("planner", tab="budget", year=y())
        me.g.wait_for_timeout(400)
    with t.step("Rent in January goes on to December by itself, and the switch says so"):
        cell("Rent or mortgage", 0, "2000")
        assert plan(me, "Rent or mortgage") == [2000] * 12, plan(me, "Rent or mortgage")
    with t.step("One month can be different"):
        cell("Rent or mortgage", 2, "2500", onwards=False)
        assert plan(me, "Rent or mortgage") == [2000, 2000, 2500] + [2000] * 9
    with t.step("And one can change it from there on"):
        cell("Rent or mortgage", 5, "2100", onwards=True)
        assert plan(me, "Rent or mortgage") == [2000, 2000, 2500, 2000, 2000] + [2100] * 7
    with t.step("Items can be added in the year's view too"):
        if me.phone:
            me.g.get_by_role("button", name=re.compile("^Rent or mortgage: ")).filter(visible=True).first.click()
        else:
            me.g.get_by_role("button", name="Show the items in Rent or mortgage").click()
        me.tap("Add or change items")
        me.sees("Items in Rent or mortgage")
        me.close()
    with t.step("An amount planned by the year is undone as one"):
        if not me.phone:  # with the keyboard, as in a sheet
            c = me.category("Car insurance")
            me.call("saveCategory", id=c["categoryId"], name=c["name"], kind="irregular", yearlyCents=120000, annualType="once", dueMonth=6)
            me.again()
            me.jump("planner", tab="budget", year=y())
            me.g.wait_for_timeout(500)
            me.tap("Change the year total for Car insurance")
            me.g.get_by_label("Year total", exact=True).fill("1500")
            me.tap("Save the year total")
            me.g.wait_for_timeout(700)
            assert me.category("Car insurance")["yearlyAmount"] == 1500, me.category("Car insurance")["yearlyAmount"]
            me.g.keyboard.press("Control+z")
            me.g.wait_for_timeout(700)
            assert me.category("Car insurance")["yearlyAmount"] == 1200, me.category("Car insurance")["yearlyAmount"]
    with t.step("A cost spread through the year takes a new year total as well"):
        if not me.phone:
            c = me.category("Car maintenance")
            me.call("saveCategory", id=c["categoryId"], name=c["name"], kind="irregular", yearlyCents=60000, annualType="through")
            me.again()
            me.jump("planner", tab="budget", year=y())
            me.g.wait_for_timeout(500)
            me.tap("Change the year total for Car maintenance")
            me.g.get_by_label("Year total", exact=True).fill("960")
            me.tap("Save the year total")
            me.g.wait_for_timeout(700)
            assert me.category("Car maintenance")["yearlyAmount"] == 960, me.category("Car maintenance")["yearlyAmount"]
    with t.step("A save whose answer gets lost is found again, not called lost"):
        if not me.phone:
            def lose(route):
                if '"setPlan' in (route.request.post_data or ""):
                    route.fetch()
                    route.fulfill(status=500, content_type="application/json", body='{"ok":false,"error":{"message":"Something went wrong. Please try again."}}')
                else:
                    route.continue_()
            me.g.route("**/actions*", lose)
            cell("Restaurants", 0, "321")
            for _ in range(12):  # the message, whichever comes, stands a few seconds
                me.g.wait_for_timeout(500)
                me.sees_not("didn't save")
            me.g.unroute("**/actions*")
            me.sees_not("didn't save")
            assert plan(me, "Restaurants") == [321] * 12, plan(me, "Restaurants")
            me.g.wait_for_timeout(500)
    with t.step("Undo takes an amount up to December back for next year too"):
        if not me.phone:
            before = me.category("Groceries")["baseMonthlyAmount"] or 0
            cell("Groceries", 0, "555")
            assert me.category("Groceries")["baseMonthlyAmount"] == 555
            me.g.get_by_role("button", name="Undo", exact=True).first.click()
            me.g.wait_for_timeout(900)
            assert (me.category("Groceries")["baseMonthlyAmount"] or 0) == before, me.category("Groceries")["baseMonthlyAmount"]
    with t.step("Shares of take-home are on from the start, and what is chosen instead stays"):
        if not me.phone:  # the phone shows the share beside each amount, always
            me.sees("The small number is the share of take-home")
            me.g.get_by_text("Options", exact=True).click()
            me.g.get_by_role("button", name="Off", exact=True).click()
            box = me.g.get_by_role("group", name="Percent of")
            assert box.is_visible(), "a choice inside keeps the box open"
            me.g.mouse.click(700, 60)
            me.g.wait_for_timeout(200)
            assert not box.is_visible(), "a click elsewhere closes the box"
            me.g.get_by_text("Options", exact=True).click()
            me.g.wait_for_timeout(200)
            me.g.keyboard.press("Escape")
            me.g.wait_for_timeout(200)
            assert not box.is_visible(), "Escape closes the box"
            me.jump("budget")
            me.jump("planner", tab="budget", year=y())
            me.sees_not("The small number is")
            me.g.wait_for_timeout(500)
            me.again()
            me.jump("planner", tab="budget", year=y())
            me.g.wait_for_timeout(400)
            me.sees_not("The small number is")
    with t.step("Every change reaches the sheet"):
        me.saved()


@flow("FEEL-RENT", "How it feels", "Rent received every month, without any paycheck")
def rent(t, me):
    y = lambda: int(me.data()["today"][:4])

    def money(row, month, amount, onwards=None):
        me.g.get_by_role("button", name=re.compile(f"^{row} in {month} ")).click()
        me.dialog().get_by_label("Amount").fill(amount)
        if onwards is not None:
            me.dialog().get_by_role("button", name=re.compile("to Dec$" if onwards else "^Only ")).click()
        in_view(me, "Save")
        me.shot("other-income")
        me.dialog().get_by_role("button", name="Save", exact=True).click()
        me.g.wait_for_timeout(600)

    with t.step("Income can be planned without a paycheck, and the page says so"):
        t.budget(me)
        me.jump("planner", tab="income", year=y())
        me.sees("No paycheck set up", "You don't need one")
    with t.step("Add an income of one's own: its form opens at once"):
        me.field("New other-income row name").fill("Parking space")
        me.button("Add", exact=True).click()
        me.sees("Month", "Remove Parking space")
        me.close()
    with t.step("An amount in January goes on to December"):
        money("Rental income", "Jan", "10000")
        assert me.text().count("$10,000") >= 12
    with t.step("Stock sold stays in its month"):
        money("Stock sold", "Mar", "500")
        assert "Stock sold in Apr" in me.g.content() and me.g.get_by_role("button", name=re.compile(r"^Stock sold in Apr \d+: \$0")).count() == 1
    with t.step("The month's budget counts it"):
        me.jump("budget")
        me.sees("$10,000")
    with t.step("Next year does not have it until somebody says so"):
        me.jump("planner", tab="income", year=y() + 1)
        me.sees("Rental income")
        me.sees_not("$10,000")
    with t.step("It is there when the app is opened again"):
        me.saved()
        me.again()
        me.jump("income")
        me.sees("Rental income", "$10,000")


# Every form a person fills in: where it is, what opens it, and the button that finishes it.
FORMS = [
    ("transactions", "Add", "Add it"), ("budget", "Add category", "Add the category"), ("bills", "Add", "Add the recurring charge"),
    ("goals", "New goal", "Start the goal"), ("annual", "Add", "Add"), ("accounts", "Add", None),
]
# A field's name stands over it, in sight: words inside the box are gone once somebody types.
NAMELESS = """()=>{const d=[...document.querySelectorAll('dialog[open]')].pop();return [...d.querySelectorAll('input:not([type=checkbox]):not([type=radio]),select,textarea')].filter(f=>f.checkVisibility()).filter(f=>{
const l=[...(f.labels||[])].find(l=>{const c=l.cloneNode(true);c.querySelectorAll('.sr-only,select,input').forEach(x=>x.remove());return c.textContent.trim()});return !l}).map(f=>f.getAttribute('aria-label')||f.placeholder||f.type)}"""


@flow("FEEL-FORMS", "How it feels", "Every form: named fields, no long list, its button in view")
def forms(t, me):
    with t.step("Open the app with a purchase in it"):
        t.budget(me, shops=[("Pine Bakery", 1200, "Groceries")])
    with t.step("Go through all forms"):
        bad = []
        for page, opener, done in FORMS:
            me.jump(page)
            me.g.wait_for_timeout(400)
            me.g.get_by_role("button", name=opener).filter(visible=True).first.click()
            me.g.wait_for_timeout(400)
            if not done:
                me.g.get_by_text("Add an account by hand").click()
                me.g.wait_for_timeout(300)
                done = "Save"
            b = me.dialog().get_by_role("button", name=done, exact=True).last.bounding_box()
            if not b or b["y"] + b["height"] > me.g.evaluate("innerHeight") + 1:
                bad.append(f"{page}: “{done}” is out of view")
            if me.dialog().locator("ul li button").count() > 8:
                bad.append(f"{page}: a long list stands in the form")
            bad += [f"{page}: no name over “{x}”" for x in me.g.evaluate(NAMELESS)]
            me.close()
        assert not bad, "; ".join(bad)
    with t.step("“Send feedback” too, which stands in the menu and not on a page"):
        form = {"url": "https://docs.google.com/forms/d/e/" + "x" * 56 + "/formResponse", "text": "entry.1"}
        release = {"version": "1.0.0", "sheetFormat": 3, "reads": [3]}
        me.call("setReleases", list=json.dumps({"releases": [release]}), messages=json.dumps({"messages": [], "feedback": form}))
        me.again()
        if me.phone:
            me.tap("More")
        me.tap("Send feedback")
        me.sees("Where in the app?")
        b = me.dialog().get_by_role("button", name="Send", exact=True).bounding_box()
        assert b["y"] + b["height"] <= me.g.evaluate("innerHeight") + 1, "“Send” is out of view"
        assert not me.g.evaluate(NAMELESS), me.g.evaluate(NAMELESS)
        me.close()


@flow("FEEL-HOME", "How it feels", "From Home: the form at once, and no false alarm about the sheet")
def from_home(t, me):
    with t.step("“Add” on Home opens the form right there"):
        t.budget(me)
        me.jump("home")
        me.tap("Add")
        me.sees("Shop or merchant")
        assert me.title() == "Home", me.title()
        me.close()
    with t.step("After hours away, a check that finds nothing new leaves no warning"):
        import json, time
        old = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(time.time() - 3 * 3600))

        def aged(route):
            if '"getData"' not in (route.request.post_data or ""):
                return route.fallback()
            r = route.fetch()
            d = r.json()
            (d.get("result") or d)["lastCheckAt"] = old
            route.fulfill(response=r, body=json.dumps(d))

        me.g.route("**/actions", aged)
        me.g.clock.install()
        me.g.reload()
        me.g.wait_for_timeout(1500)
        me.g.clock.fast_forward(120_000)
        me.g.wait_for_timeout(1500)
        me.jump("budget")
        me.jump("home")
        me.sees_not("hasn't answered for over an hour")


@flow("FEEL-WIDE", "How it feels", "The year fills its card, and says only what it has to say", screens=("wide",))
def year_fills(t, me):
    y = lambda: int(me.data()["today"][:4])
    size = lambda w, h: (me.g.set_viewport_size({"width": w, "height": h}), me.g.wait_for_timeout(500))
    with t.step("On a big screen the table is as wide and as high as its place"):
        t.budget(me, shops=[("Harbor Market", 2450, "Groceries")])
        me.jump("planner", tab="budget", year=y())
        size(1920, 1200)
        box, table = (me.g.locator(q).bounding_box() for q in ("[role=grid]", "[role=grid] table"))
        assert table["width"] >= box["width"] - 20, (table, box)
        assert 1200 - (box["y"] + box["height"]) < 70, box
        me.shot("year-big")
        size(1280, 900)
    with t.step("No row for take-home or paychecks while there is no payslip"):
        names = me.g.locator("[role=grid] tbody th").all_inner_texts()
        assert "Income" in names and "Take-home" not in names and "From paychecks" not in names, names[:9]
    with t.step("A month without income is named as the reason for a missing share"):
        me.sees("a month without income has none")
    with t.step("Income of the year is as wide too"):
        me.jump("planner", tab="income", year=y())
        size(1920, 1200)
        for q in ("section[aria-label='Other income']", "main table"):
            assert me.g.locator(q).first.bounding_box()["width"] > 1400, q
        me.shot("income-big")
        size(1280, 900)


@flow("FEEL-NAMES", "How it feels", "Names of other income")
def names(t, me):
    y = lambda: int(me.data()["today"][:4])
    with t.step("Rental income is there from the start, and one amount fills the year"):
        t.budget(me)
        me.jump("planner", tab="income", year=y())
        me.g.get_by_role("button", name=re.compile("^Rental income in Jan")).first.click()
        me.dialog().get_by_label("Amount").fill("900")
        me.tap("Save", exact=True)
        me.g.wait_for_timeout(700)
        assert me.g.get_by_role("button", name=re.compile(r"^Rental income in Dec.*\$900")).count()
    with t.step("Tap a name to change it; the amounts stay"):
        me.g.get_by_role("button", name="Change Refund", exact=True).click()
        me.dialog().get_by_label("Name").fill("Child benefit")
        me.tap("Save", exact=True)
        me.sees("Refund is now Child benefit")
        me.g.wait_for_timeout(700)
        me.sees("Child benefit")
        assert not me.g.get_by_role("button", name="Change Refund", exact=True).count()
    with t.step("It is still so after opening the app again"):
        me.saved()
        me.again()
        me.jump("planner", tab="income", year=y())
        me.sees("Child benefit", "Rental income")


@flow("FEEL-HOUSE", "How it feels", "A house down payment to start from", each={
    "USA": dict(say="dollars", currency="USD", country="united-states", target="$100,000", monthly="$1,670", cents=(100000, 1670)),
    "INDIA": dict(say="rupees", currency="INR", country="india", target="₹20,00,000", monthly="₹33,400", cents=(2000000, 33400)),
    "GERMANY": dict(say="euros", currency="EUR", country="germany", target="40.000", monthly="670", cents=(40000, 670))})
def house(t, me, currency, country, target, monthly, cents):
    with t.step("The form for a new goal offers it, with its amounts"):
        t.budget(me, currency=currency, country=country)
        me.jump("goals")
        me.tap("New goal")
        me.sees("House down payment in 5 years", target, monthly)
    with t.step("One tap fills in everything, and says that it is an example"):
        me.g.get_by_role("button", name=re.compile("^House down payment in 5 years")).click()
        me.sees("change it to your own")
        assert me.field("What is it for?").input_value() == "House down payment"
        me.shot(f"house-{currency}")
    with t.step("It can be changed before it is saved"):
        me.field("What is it for?").fill("Our house")
        me.tap("Start the goal")
        me.g.wait_for_timeout(800)
        g = next(x for x in me.data()["goals"] if x["name"] == "Our house")
        assert (g["targetAmount"], g["currency"]) == (cents[0], currency), g
        assert int(g["targetDate"][:4]) == int(me.data()["today"][:4]) + 5
    with t.step("The goals page and the month's budget know it"):
        me.sees("Our house")
        me.jump("budget")
        me.sees("Our house", monthly)


@flow("FEEL-COVER", "How it feels", "Cover a category that is over, and see it afterwards")
def cover(t, me):
    def go():
        me.jump("budget")
        me.g.wait_for_timeout(500)

    with t.step("A category that is over offers to be covered, on the Budget page"):
        t.budget(me, shops=[("Harbor Market", 5000, "Groceries"), ("Maple Diner", 6000, "Restaurants")])
        month = me.data()["today"][:7]
        ids = {c["name"]: c["categoryId"] for c in me.data()["categories"]}
        for name, cents in (("Groceries", 40000), ("Restaurants", 4000)):
            me.call("setPlan", categoryId=ids[name], month=month, cents=cents, scope="month")
        me.again()
        go()
        me.g.get_by_role("button", name="Cover Restaurants", exact=True).filter(visible=True).wait_for()
        me.shot("cover-row")
    with t.step("The form says how much each place has left, and fills in the first"):
        me.g.get_by_role("button", name="Cover Restaurants", exact=True).filter(visible=True).click()
        me.sees("Restaurants is $20 over", "$350 left")
        assert me.field("Amount from Groceries").input_value() == "20"
        me.shot("cover-form")
    with t.step("Less is allowed, and the form says what stays over"):
        me.field("Amount from Groceries").fill("5")
        me.sees("$15 stays over")
        me.field("Amount from Groceries").fill("500")
        me.sees("Groceries only has $350 left")
        me.field("Amount from Groceries").fill("20")
    with t.step("One tap moves it, and both amounts say so"):
        me.tap("Move $20")
        me.g.wait_for_timeout(1200)
        me.sees("+$20 moved", "−$20 moved", "Money moved this month")
        assert not me.g.get_by_role("button", name="Cover Restaurants", exact=True).filter(visible=True).count()
        me.shot("cover-after")
    with t.step("The mark tells from where, and the amount before and after"):
        me.g.get_by_role("button", name=re.compile("moved into Restaurants")).filter(visible=True).click()
        me.sees("Budgeted $40, and with the moves $60", "from Groceries to Restaurants", "today")
        me.close()
    with t.step("The category's own page says today, not tomorrow, and draws the amount after the move"):
        me.jump("category", id=ids["Restaurants"], month=month)
        me.sees("$20 moved in from Groceries")
        me.sees_not("tomorrow")
    with t.step("Undo in the list puts both back"):
        go()
        me.g.get_by_role("region", name="Money moved this month").get_by_role("button", name="Undo").click()
        me.g.wait_for_timeout(1500)
        me.sees_not("+$20 moved")
        me.sees("Cover it")
    with t.step("From two places it is one step: behind either mark the other is named, and Undo takes both"):
        me.call("setPlan", categoryId=ids["Phone"], month=month, cents=5000, scope="month")
        me.again()
        go()
        me.g.get_by_role("button", name="Cover Restaurants", exact=True).filter(visible=True).click()
        me.tap("More choices")
        me.field("Amount from Groceries").fill("12")
        me.field("Amount from Phone").fill("8")
        me.tap("Move $20")
        me.g.wait_for_timeout(1500)
        me.g.get_by_role("button", name=re.compile("moved out of Groceries")).filter(visible=True).click()
        me.sees("Together with $8 from Phone", "Undo both")
        me.shot("cover-both")
        me.g.get_by_role("dialog").get_by_role("button", name="Undo both").click()
        me.g.wait_for_timeout(1500)
        me.close()
        me.sees_not("+$20 moved", "−$8 moved")


@flow("FEEL-CENTER", "How it feels", "On a very wide screen every page stands in the middle", screens=("wide",))
def center(t, me):
    with t.step("As far from the left as from the right, on a screen of 2400 pixels"):
        t.budget(me)
        me.g.set_viewport_size({"width": 2400, "height": 1200})
        for page, args in (("planner", {"tab": "budget"}), ("planner", {"tab": "income"}), ("reports", {}), ("transactions", {}), ("budget", {})):
            me.jump(page, **args, **({"year": int(me.data()["today"][:4])} if page == "planner" else {}))
            me.g.wait_for_timeout(500)
            box = me.g.locator("main").bounding_box()
            menu = me.g.locator("aside,nav").filter(visible=True).first.bounding_box()
            menu = menu["x"] + menu["width"]
            left, right = box["x"] - menu, 2400 - (box["x"] + box["width"])
            assert "NaN" not in me.text(), [x for x in me.text().split("\n") if "NaN" in x][:3]
            assert abs(left - right) < 20 and left > 100, (page, args, left, right)
            me.shot(f"center-{page}-{args.get('tab', '')}")
        me.g.set_viewport_size({"width": 1280, "height": 900})


@flow("FEEL-FIRST", "How it feels", "What a form starts with, in a budget with the example accounts")
def first(t, me):
    with t.step("Start with the example plan, whose first account by name is a 401(k)"):
        me.tap("Start a new budget", "Looks right", "Rent", "Make the sheet")
        me.sees("Your budget is ready", within=30)
        me.tap("Skip and open the app")
        assert me.data()["accounts"][0]["name"] == "401(k)"
    with t.step("A purchase is paid from the checking account"):
        me.jump("transactions")
        me.tap("Add", exact=True)
        chosen = me.field("Paid with").evaluate("e=>e.options[e.selectedIndex].text")
        assert "Checking" in chosen, chosen
        me.close()
    with t.step("A goal with a cost and a date says what it takes each month"):
        me.jump("goals")
        me.tap("New goal")
        me.field("What is it for?").fill("Garden shed")
        me.field("What does it cost?").fill("2400")
        me.field("When do you want it?").fill(f"{int(me.data()['today'][:4]) + 2}{me.data()['today'][4:8]}15")
        me.sees("Use $100 a month: there in time")
        me.shot("goal-month")
    with t.step("One tap takes it over, and the goal starts on track, in savings"):
        me.tap("Use $100 a month")
        me.tap("Start the goal")
        me.g.wait_for_timeout(800)
        me.sees("Garden shed", "Savings")
        assert "Behind" not in me.text(), "a new goal is behind from its first minute"
