"""Income, goals and recurring charges."""
from kit import FIXTURES, flow

from .day import pick


def pay(me, name, amount):
    me.tap("Add an income source")
    me.field("Source name").fill(name)
    me.field("Take-home pay per paycheck").fill(amount)
    me.tap("Save setup")
    me.g.wait_for_timeout(700)
    if me.dialog().count():
        me.close()


@flow("PLAN-PAY", "Income", "Two people's paychecks")
def paychecks(t, me):
    with t.step("Open Income"):
        t.budget(me, pay_schedule="semimonthly")
        me.go("Income")
        me.sees("No paycheck set up")
    with t.step("The form starts with how often the household is paid"):
        me.tap("Add an income source")
        assert me.field("Pay schedule").input_value() == "semimonthly", me.field("Pay schedule").input_value()
        me.close()
    with t.step("Add the first person's pay"):
        pay(me, "Alex", "2680")
        me.sees("Alex")
    with t.step("Add the second person's"):
        pay(me, "Sam", "2100")
        me.sees("Alex", "Sam")
    with t.step("The month plans both, twice a month"):
        me.sees("$9,560")
    with t.step("The year's plan has them as columns"):
        me.jump("planner", tab="income", year=int(me.data()["today"][:4]))
        me.sees("Alex", "Sam")
    with t.step("They are there after opening the app again"):
        me.saved()
        me.again()
        me.jump("income")
        me.sees("Alex", "Sam")


@flow("PLAN-PAYSLIP", "Income", "A paycheck with its deductions", each={
    "US": dict(say="United States", country="united-states", currency="USD", kind="United States"),
    "EU": dict(say="Germany", country="germany", currency="EUR", kind="Europe", zone="Europe/Berlin", lang="de-DE"),
    "IN": dict(say="India", country="india", currency="INR", kind="India", zone="Asia/Kolkata", lang="en-IN")})
def payslip(t, me, country, currency, kind):
    with t.step("Choose the payslip of that country"):
        t.budget(me, country=country, currency=currency)
        me.go("Income")
        me.tap("Add an income source")
        me.field("Payslip type").select_option(label=kind)
        me.g.wait_for_timeout(300)
    with t.step("The usual lines of such a payslip are there"):
        me.sees({"United States": "401(k)", "India": "Provident Fund", "Europe": "State pension insurance"}[kind])
    with t.step("Close the form without saving, and nothing is added"):
        me.close()
        if me.has("Leave without saving"):
            me.tap("Leave without saving")
        me.sees("No paycheck set up")


@flow("PLAN-FILE", "Income", "Bring in a payslip as a file", zone="Europe/Berlin", lang="de-DE")
def payslip_file(t, me):
    with t.step("Set up a person with the payslip form of Europe"):
        t.budget(me, country="germany", currency="EUR")
        me.go("Income")
        me.tap("Add an income source")
        me.field("Source name").fill("Lena")
        me.field("Payslip type").select_option(label="Europe")
        me.tap("Save setup")
        me.g.wait_for_timeout(700)
        if me.dialog().count():
            me.close()
        me.sees("Lena")
    with t.step("Open “Bring in a payslip or a sheet” on the income plan"):
        me.tab("Year")
        me.tap("Bring in a payslip or a sheet")
        me.sees("The file is never kept")
    with t.step("Choose a German payslip, and its lines are read"):
        me.g.set_input_files("dialog input[type=file]", FIXTURES / "europe-payslip.pdf")
        me.sees("Lohnsteuer", "Rentenversicherung", within=8)
        me.sees_not("000000000")
        me.sees("560,50")
    with t.step("Bring it in: gross pay and the taxes are on the form"):
        me.tap("Yes — save what was found")
        me.g.wait_for_timeout(1000)
        me.sees("3.900")
        me.sees_not("401(k)")
        me.saved()


def bring_in(me, name):
    me.jump("planner", tab="income", year=int(me.data()["today"][:4]))
    me.tap("Bring in a payslip or a sheet")
    me.g.set_input_files("dialog input[type=file]", [FIXTURES / n for n in ([name] if isinstance(name, str) else name)])


def sources(me):
    import json
    return json.loads(me.data()["settings"].get("paycheck_sources") or "[]")


@flow("PLAN-YEARFILE", "Income", "A year of payslips in one file, without any paycheck set up")
def year_file(t, me):
    with t.step("Choose the file: 26 paychecks are found, and the stock pages are left out"):
        t.budget(me)
        bring_in(me, "payslips-us-year.pdf")
        me.sees("Robin Example, Paper Company", "26 paychecks, every 2 weeks", "4 more paid nothing out", within=15)
    with t.step("One paycheck stands for the others, and it says why"):
        me.sees("The newest that has every usual line", "Take-home", "$1,965.35", "This is the pay printed on the payslip")
    with t.step("“Save the paycheck” sets the person up"):
        me.tap("Save the paycheck")
        me.g.wait_for_timeout(1200)
        [s] = sources(me)
        assert (s["name"], s["employer"], s["grossCents"], s["schedule"]["kind"]) == ("Robin", "Paper Company", 300000, "biweekly"), s
        assert len([c for c in s["changes"] if c["scope"] == "once"]) == 6, s["changes"]
        me.saved()
    with t.step("Income shows the person and the paydays"):
        me.jump("income")
        me.sees("Robin")


@flow("PLAN-COUPLE", "Income", "Payslips of two people, several files at once")
def couple_file(t, me):
    with t.step("Choose two files at once"):
        t.budget(me)
        bring_in(me, ["payslips-couple.pdf", "payslips-couple.pdf"])
        me.sees("Robin Example, Paper Company", "Kim Sample, Garden Center", within=15)
    with t.step("Nobody is counted twice"):
        me.sees("3 paychecks, every 2 weeks")
    with t.step("Give one another name and save both"):
        me.field("Name in the budget", 1).fill("Kimmy")
        me.tap("Save 2 paychecks")
        me.g.wait_for_timeout(1200)
        assert sorted(s["name"] for s in sources(me)) == ["Kimmy", "Robin"]


@flow("PLAN-INDIA", "Income", "Payslips from India, a month a page", lang="en-IN", zone="Asia/Kolkata")
def india_file(t, me):
    with t.step("Four months are read, in rupees"):
        t.budget(me, country="india", currency="INR")
        bring_in(me, "payslips-india.pdf")
        me.sees("Asha Example", "4 paychecks, once a month", "Provident Fund", "₹79,825.00", within=15)
    with t.step("Save it"):
        me.tap("Save the paycheck")
        me.g.wait_for_timeout(1200)
        assert sources(me)[0]["payslipType"] == "india"


@flow("PLAN-MUSE", "Income", "The message for the Muse chat")
def muse_chat(t, me):
    with t.step("For payslips"):
        t.budget(me)
        me.jump("planner", tab="income", year=int(me.data()["today"][:4]))
        me.tap("Bring in a payslip or a sheet")
        me.g.get_by_text("Do it in the Muse chat instead").click()
        me.tap("Copy the message")
        me.sees("Please read the attached payslips", "wait for my yes")
        me.close()
    with t.step("For statements"):
        me.jump("import")
        me.g.get_by_text("Do it in the Muse chat instead").click()
        me.sees("Please bring the attached bank or card statements", "Leave out purchases that are already in the app")


@flow("PLAN-GOAL", "Goals", "Save for something")
def goal(t, me):
    with t.step("Open Goals"):
        t.budget(me, shops=[("Blue Air", 30000, "Travel")])
        me.go("Goals")
        me.sees("Emergency fund")
    with t.step("Make a goal with a cost"):
        me.tap("New goal")
        me.field("What is it for?").fill("Summer trip")
        me.field("What does it cost?").fill("2400")
        me.tap("Start the goal")
        me.g.wait_for_timeout(700)
        me.sees("Summer trip", "$2,400")
    with t.step("Set money aside for it"):
        me.jump("goal", id=next(g["goalId"] for g in me.data()["goals"] if g["name"] == "Summer trip"))
        me.tap("Set aside money")
        me.dialog().get_by_label("Amount").fill("600")
        me.tap("Add it")
        me.g.wait_for_timeout(700)
        me.sees("$600", "25%")
    with t.step("Take a part of it out for something else"):
        me.tap("Take money out", "I need it for something else")
        me.dialog().get_by_label("Amount").fill("100")
        me.dialog().get_by_role("button", name="Take").last.click()
        me.g.wait_for_timeout(700)
        me.sees("$500")
    with t.step("Change the goal's cost"):
        me.tap("Change the goal")
        me.field("What does it cost?").fill("2000")
        me.tap("Save")
        me.g.wait_for_timeout(700)
        me.sees("$2,000", "25%")
    with t.step("The Home page shows the goal"):
        me.saved()
        me.go("Home")
        me.sees("Summer trip")
    with t.step("“How goals work” opens and leads back"):
        me.go("Goals")
        me.tap("How goals work")
        me.tap("Back")
        assert me.title() == "Goals"


@flow("PLAN-BILL", "Recurring", "Charges that come back")
def bill(t, me):
    with t.step("Open Recurring"):
        t.budget(me)
        me.go("Recurring")
        me.sees("No recurring charges tracked")
    with t.step("Add one"):
        me.tap("Add a recurring charge")
        me.dialog().get_by_label("Name").fill("Made-up phone")
        me.dialog().get_by_label("Usual amount").fill("45")
        me.dialog().get_by_label("Day of the month", exact=True).fill("28")
        pick(me, "Phone")
        me.dialog().get_by_role("button", name="Add the recurring charge").click()
        me.g.wait_for_timeout(800)
        me.sees("Made-up phone", "$45")
    with t.step("The calendar shows it on its day"):
        assert me.g.get_by_role("button", name="28, ").or_(me.g.get_by_role("button", name=" 28")).filter(visible=True).count()
    with t.step("Look at the next 12 months"):
        me.tap("12 months")
        me.g.wait_for_timeout(300)
    with t.step("“What if we spend” works out a purchase you only think about"):
        me.tap("What if we spend")
        me.g.get_by_label("What if we spend…").filter(visible=True).last.fill("5000")
        me.g.wait_for_timeout(500)
        me.sees("$5,000" if "$5,000" in me.text() else "−$")
    with t.step("Go to the next month"):
        if me.has("Show the calendar"):
            me.tap("Show the calendar")
        me.tap("Next month")
        me.sees("Made-up phone")
