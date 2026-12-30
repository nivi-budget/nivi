"""Setting up: a new budget, one or two currencies, joining one that exists."""
import json
import re

from kit import flow

COUNTRIES = {
    "US": dict(say="United States", country="United States", currency="USD", money="$4,200"),
    "IN": dict(say="India", country="India", currency="INR", money="₹4,200", zone="Asia/Kolkata", lang="en-IN"),
    "EU": dict(say="Germany", country="Germany", currency="EUR", money="4.200\u00a0€", zone="Europe/Berlin", lang="de-DE"),
    "GB": dict(say="United Kingdom", country="United Kingdom", currency="GBP", money="£4,200", zone="Europe/London", lang="en-GB"),
}


def make(me):
    me.tap("Looks right", "Rent", "Make the sheet")
    me.sees("Your budget is ready", within=30)


def by_hand(me, name, balance, kind=None):
    me.go("Accounts")
    me.show()
    me.tap("Add")
    me.tap("Add an account by hand")
    if kind:
        me.dialog().get_by_label("Kind").select_option(label=kind)
    me.field("Name").fill(name)
    me.dialog().locator("input[inputmode=decimal]:visible").first.fill(balance)
    me.tap("Save", exact=True)
    me.sees(name)
    me.tap("Done")


@flow("SET-ONE", "Setting up", "A new budget with one currency", each=COUNTRIES)
def one_currency(t, me, country, currency, money):
    with t.step("The first screen asks whether there is a budget already"):
        me.sees("Is there a budget already?", "Start a new budget", "Join a budget that exists")
        assert me.g.get_by_role("link", name="New here? Watch the video").get_attribute("href").endswith("/docs/VIDEOS.md")
    with t.step("“Start a new budget” shows a guess for country, currency, numbers, dates and pay"):
        me.tap("Start a new budget")
        me.sees("Country", "Main currency", "Numbers look like", "Dates look like", "Pay is usually")
    with t.step("Choose the country, and the currency follows"):
        me.pick("Country", country)
    with t.step("“Looks right” goes on to the questions about the home"):
        me.tap("Looks right")
        me.sees("Do you rent or own?", currency)
    with t.step("Answer the questions and make the sheet"):
        me.tap("Rent", "Make the sheet")
        me.sees("Your budget is ready", within=30)
    with t.step("The sheet holds the country and the currency that were chosen"):
        s = me.data()["settings"]
        assert s["currency"] == currency, s["currency"]
        assert "display_currency" not in s or s["display_currency"] in ("", currency), s
    with t.step("Open the app from there"):
        me.tap("Skip and open the app")
        me.again()  # skipped once is skipped for good, also after the page was closed
        me.sees_not("Your budget is ready")
        assert me.title() == "Home", me.title()
    with t.step("An account by hand shows its balance in that currency"):
        by_hand(me, "Everyday account", "4200")
        me.sees(money)
    with t.step("Opening the app again goes to the budget, not to the setup"):
        me.again()
        me.sees_not("Is there a budget already?")
        me.sees("Everyday account")


@flow("SET-TWO", "Setting up", "A new budget with two currencies")
def two_currencies(t, me):
    with t.step("Open the second currency on the first setup page"):
        me.tap("Start a new budget")
        me.sees("Also show totals in", "None")
    with t.step("Choose the Indian rupee beside the US dollar"):
        me.pick("Second currency", "Indian Rupee", "rupee")
    with t.step("Make the sheet"):
        make(me)
    with t.step("The sheet holds both currencies"):
        s = me.data()["settings"]
        assert (s["currency"], s["second_currency"]) == ("USD", "INR"), s
    with t.step("Add an account in each currency"):
        me.tap("Skip and open the app")
        by_hand(me, "Everyday checking", "4200")
        me.tap("Add", "Add an account by hand")
        me.field("Name").fill("Pune savings")
        me.pick("Where it is (country)", "India")
        me.dialog().locator("input[inputmode=decimal]:visible").first.fill("450000")
        me.tap("Save", exact=True)
        me.sees("Pune savings")
        me.tap("Done")
        assert {a["currency"] for a in me.data()["accounts"]} == {"USD", "INR"}
    with t.step("Each account shows its own currency"):
        me.sees("$4,200", "₹4,50,000")
    with t.step("Net worth can be shown in either currency"):
        me.g.get_by_label("Show net worth in").filter(visible=True).first.get_by_text("INR").click()
        me.g.wait_for_timeout(500)
        me.sees("₹")


def open_items(me, name):
    if me.phone:  # the way a person goes: open the group, tap the category
        me.g.get_by_role("button", name=re.compile("Travel and fun")).filter(visible=True).first.click()
        me.g.wait_for_timeout(300)
        me.g.get_by_text(name, exact=True).filter(visible=True).first.click()
        me.sees("Listed items")
        return
    row = me.g.get_by_role("button", name="Show the items in " + name).filter(visible=True)
    if row.count() == 0:
        me.g.get_by_role("button", name=re.compile("Travel and fun")).filter(visible=True).first.click()
        me.g.wait_for_timeout(300)
    row = me.g.get_by_role("button", name="Show the items in " + name).filter(visible=True)
    (row if row.count() else me.g.get_by_text(name, exact=True).filter(visible=True)).first.click()
    me.g.wait_for_timeout(400)


@flow("SET-EXAMPLE", "Setting up", "Start with an example plan, or without", each={"IN": COUNTRIES["IN"], "US": COUNTRIES["US"], "EU": COUNTRIES["EU"]})
def example_plan(t, me, country, currency, money):
    item = {"INR": "Diwali", "USD": "Summer vacation", "EUR": "Summer holiday"}[currency]
    with t.step("The example plan is recommended and already chosen"):
        me.tap("Start a new budget")
        me.pick("Country", country)
        me.tap("Looks right")
        me.field("Your first name").fill("Asha")
        me.field("What is your household called?").fill("Garden Street family")
        me.sees("Garden Street family budget")
        me.sees("What the budget starts with", "Recommended", "a month", "They are examples")
        assert me.g.get_by_role("radio", name="An example plan").is_checked()
    with t.step("What is in it can be read before anything is made"):
        me.g.get_by_text("See what is in the example plan").click()
        me.sees(item, "Swimming", "What you own and owe", "Savings account")
    with t.step("An answer changes it at once: no kids, no swimming"):
        me.g.get_by_role("group", name="Any kids?").get_by_text("No", exact=True).click()
        me.sees_not("Swimming")
        me.g.get_by_role("group", name="Any kids?").get_by_text("No", exact=True).click()
        me.sees("Swimming")
    with t.step("Make the sheet"):
        me.tap("Make the sheet")
        me.sees("Your budget is ready", "Go through the example amounts", within=30)
    with t.step("The Budget page has the amounts and says that they are examples"):
        me.tap("Skip and open the app")
        me.jump("budget")
        me.sees("These are example amounts")
        d = me.data()
        assert d["settings"]["household_name"] == "Garden Street family"
        assert d["writerId"] == "Asha", d["writerId"]
        assert item in [i["name"] for i in d["items"]], d["items"]
        assert not d["transactions"], "a plan holds no purchases"
    with t.step("Example accounts say what they are, and go in one tap; one that was changed stays"):
        me.go("Accounts")
        me.show()
        me.sees("values here are examples", "Savings account")
        me.call("bulkUpdateBalances", asOf=d["today"], entries=[{"accountId": "example_start_savings", "cents": 123400}])
        me.again()
        me.go("Accounts")
        me.show()
        me.tap("Remove the examples")
        me.g.wait_for_timeout(1200)
        assert [a["name"] for a in me.data()["accounts"] if a["active"]] == ["Savings account"]
        me.sees_not("Remove the examples")
        me.jump("budget")
    with t.step("An item that doesn't fit is deleted in one tap, and its amount goes with it"):
        home, name = {"INR": ("festivals", "Festivals"), "USD": ("travel", "Travel"), "EUR": ("travel", "Travel")}[currency]
        def year():
            return next(c["yearlyAmount"] for c in me.data()["categories"] if c["categoryId"] == home)
        before, gone = year(), next(i["amount"] for i in me.data()["items"] if i["name"] == item)
        if me.g.get_by_role("button", name="Remove " + item).filter(visible=True).count() == 0:
            open_items(me, name)
        me.tap("Remove " + item)
        me.g.wait_for_timeout(1000)
        assert year() == before - gone, (before, year())
        me.sees_not("Remove " + item)
        me.jump("budget")
    with t.step("“Got it” takes the note away for good"):
        me.tap("Got it")
        me.g.wait_for_timeout(800)
        me.sees_not("These are example amounts")
        me.again()
        me.jump("budget")
        me.sees_not("These are example amounts")


@flow("SET-EMPTY", "Setting up", "Start with categories only")
def categories_only(t, me):
    with t.step("Choose “Categories only” and make the sheet"):
        me.tap("Start a new budget", "Looks right")
        me.g.get_by_role("radio", name="Categories only").check()
        me.tap("Make the sheet")
        me.sees("Your budget is ready", within=30)
    with t.step("No amount and no item is filled in"):
        d = me.data()
        assert not d["items"], d["items"]
        assert not [p for p in d["planLines"] if p["monthly"]], "an amount is there"
    with t.step("The first name was left empty, and nothing stopped on it"):
        assert d["writerId"], "the saves carry no name"
    with t.step("The Budget page says nothing about examples"):
        me.tap("Skip and open the app")
        me.jump("budget")
        me.sees_not("These are example amounts")


@flow("SET-CHANGE", "Setting up", "Change every answer of the first setup page")
def change_answers(t, me):
    def line(name):
        return me.g.get_by_text(name, exact=True).locator("..").inner_text()

    with t.step("Open the first setup page"):
        me.tap("Start a new budget")
    with t.step("Change how numbers look"):
        me.tap("Change how numbers look", "$12,34,567")
        assert "12,34,567" in line("Numbers look like")
    with t.step("Change how dates look"):
        me.tap("Change how dates look", "25 Dec 2026")
        assert "25 Dec 2026" in line("Dates look like")
    with t.step("Change how often the pay comes"):
        me.tap("Change how often you are paid", "Twice a month")
        assert "Twice a month" in line("Pay is usually")
    with t.step("Change the country, and the rest follows it"):
        me.pick("Country", "India")
        assert "Indian Rupee" in line("Main currency")
    with t.step("Change it back"):
        me.pick("Country", "United States")
        assert "US Dollar" in line("Main currency")
    with t.step("Go on, come back, and the answers are still there"):
        me.tap("Change how dates look", "25 Dec 2026", "Looks right", "Change")
        assert "25 Dec 2026" in line("Dates look like")
    with t.step("“Back” leads to the first question"):
        me.tap("Back", "Back")
        me.sees("Is there a budget already?")
    with t.step("Make the sheet with these answers"):
        me.tap("Start a new budget")
        make(me)
    with t.step("The app writes dates the way that was chosen"):
        me.tap("Skip and open the app")
        me.jump("country-setup")
        me.sees("25 Dec 2026")


@flow("SET-HOME", "Setting up", "The questions about the home choose the categories")
def home_questions(t, me):
    with t.step("Answer: own, a car, kids, pets"):
        me.tap("Start a new budget", "Looks right", "Own")
        for i in range(3):
            me.tap("Yes", i=i, exact=True)
    with t.step("Give the sheet a name of your own"):
        me.field("Name of the sheet").fill("Our made-up home")
    with t.step("Make the sheet"):
        me.tap("Make the sheet")
        me.sees("Your budget is ready", within=30)
    with t.step("Categories for a car, kids and a pet are switched on"):
        on = {c["name"] for c in me.data()["categories"] if c["active"] is not False and not c.get("archived")}
        assert {"Gas and charging", "Childcare"} <= on and any("et" in n for n in on), on
    with t.step("The sheet has the name that was given"):
        me.tap("Skip and open the app")
        me.jump("sheet")
        me.sees("Our made-up home")


@flow("SET-LOOK", "Setting up", "Look around with made-up numbers first")
def look_around(t, me):
    with t.step("Make a sheet"):
        me.tap("Start a new budget")
        make(me)
    with t.step("“Add sample data” fills the app with made-up numbers"):
        me.button("Add sample data").scroll_into_view_if_needed()
        me.g.evaluate("scrollTo(0, 9999)")
        me.tap("Add sample data")
        me.g.wait_for_timeout(1500)
        assert len(me.data()["transactions"]) > 5
        assert me.g.evaluate("scrollY") == 0, "Home doesn't start at its top"
    with t.step("The pages show them"):
        me.jump("transactions")
        assert me.g.locator("main button:visible").count() > 10
    with t.step("Home names the made-up goal"):
        me.jump("home")
        me.sees("Weekend trip (sample)")
    with t.step("“Take it out” on Home does it in one tap"):
        me.tap("Take it out")
        me.g.wait_for_timeout(1500)
        me.sees("The sample data is gone")
        assert not [x for x in me.data()["transactions"] if not x["deletedAt"]], "some are left"
    with t.step("Nothing of it is left: not on Home, in Accounts or in Goals"):
        me.sees_not("Weekend trip (sample)")
        me.jump("accounts")
        me.show()
        me.sees_not("Sample Checking")
        me.jump("goals")
        me.sees_not("Weekend trip (sample)", "Sample Checking", "$2,350")


@flow("SET-JOIN", "Setting up", "Join a budget that exists")
def join(t, me):
    with t.step("One person makes a budget with an account and a purchase"):
        t.budget(me, shops=[("Harbor Market", 2450, "Groceries")])
        before = me.data()["settings"]
    with t.step("“Invite your partner” leads through sharing the app and the sheet, and installs nothing"):
        me.go("Settings")
        me.tap("Invite your partner")
        me.sees("1. Share the app", "Invite collaborators", "2. Share the sheet", "3. Tell them")
        text = me.g.get_by_label("Message for your partner").input_value()
        assert "nothing to install" in text and "github" not in text and "docs.google" not in text, text
        assert "Space" in me.g.get_by_label("Message for your Muse").input_value()
        assert me.g.get_by_role("link", name="Watch how to share").get_attribute("href").endswith("/docs/VIDEOS.md#share-with-your-partner")
        me.tap("Copy the message")
        assert me.g.get_by_role("link", name="Open the sheet").get_attribute("href") == t.sheet_link()
    with t.step("“Help from Muse” has the message for a daily briefing, which needs no key"):
        me.jump("settings", section="muse")
        text = me.g.get_by_label("Message for a daily briefing").input_value()
        assert "Never add, file, change or delete" in text and "look_" not in text, text
    with t.step("“Tell a friend” has the install line and nothing of this budget"):
        me.go("Settings")
        me.tap("Tell a friend")
        text = me.g.get_by_label("Message for a friend").input_value()
        assert "Install https://github.com/" in text and "docs.google.com" not in text, text
        assert "See it first: https://github.com/" in text, text
    with t.step("“Watch the video” is in the menu, or under More on a phone, and opens in a new tab"):
        me.go("Home")
        me.tap("More") if me.phone else None
        film = me.g.get_by_role("link", name=re.compile("^Watch the video")).filter(visible=True).first
        assert film.get_attribute("href").endswith("/docs/VIDEOS.md") and film.get_attribute("target") == "_blank"
        me.g.keyboard.press("Escape") if me.phone else None
    with t.step("“Send it” copies the message where the page around the app refuses the share menu, and closing the menu says nothing"):
        refuse = "(name)=>{navigator.share=()=>Promise.reject(new DOMException('no',name))}"
        for name, said in (("AbortError", False), ("NotAllowedError", True)):
            me.g.evaluate(refuse, name)
            me.go("Settings")
            me.tap("Tell a friend")
            me.tap("Send it")
            me.g.wait_for_timeout(400)
            assert (me.g.get_by_text("Copied instead").count() == 1) == said, name
    with t.step("The household gives itself a name, and the menu shows it"):
        me.go("Settings")
        me.field("What your household is called").fill("Garden Street family")
        me.g.locator("form", has=me.g.get_by_label("What your household is called")).get_by_role("button", name="Save").click()
        me.g.wait_for_timeout(600)
        assert me.data()["settings"]["household_name"] == "Garden Street family"
        if not me.phone:
            me.sees("Garden Street family budget")
        me.go("Home")
        assert me.title() == "Garden Street family", me.title()
        me.call("setWriterId", writerId="Asha")
        me.call("setWriterId", writerId="Asha R")
        me.saved()
        me.again()
        assert me.data()["partner"] == "", "an old name of one's own is no partner"
    with t.step("Their partner opens a new copy of the app"):
        you = t.partner()
        you.sees("Is there a budget already?")
    with t.step("“Join a budget that exists” asks for the link and nothing else"):
        you.tap("Join a budget that exists")
        assert you.g.locator("input:visible").count() == 1
    with t.step("A link that is not a sheet is refused in plain words"):
        you.field("Link to the budget sheet").fill("https://example.com/no")
        you.tap("Connect")
        you.g.wait_for_timeout(500)
        assert not you.data()["accounts"]
    with t.step("A link to a sheet that isn't shared says what to check"):
        you.field("Link to the budget sheet").fill("https://docs.google.com/spreadsheets/d/not-shared/edit")
        you.tap("Connect")
        you.sees("shared with you as an editor", within=8)
    with t.step("The right link opens the budget"):
        you.field("Link to the budget sheet").fill(t.sheet_link())
        you.tap("Connect")
        you.g.wait_for_timeout(3000)
        assert [a["name"] for a in you.data()["accounts"]] == ["Everyday checking"]
    with t.step("Joining changes nothing in the household's settings"):
        after = me.call("refreshData") and me.data()["settings"]
        assert {k: after.get(k) for k in ("country", "currency", "date_style")} == {k: before.get(k) for k in ("country", "currency", "date_style")}
    with t.step("A purchase the partner adds shows for the first person"):
        d = you.data()
        you.call("setWriterId", writerId="Ravi")
        you.call("addTransaction", date=d["today"], merchant="Pine Bakery", amountCents=1200, direction="spent", accountId=d["accounts"][0]["accountId"])
        you.saved()
        me.call("refreshData")
        me.again()
        me.go("Transactions")
        me.sees("Pine Bakery")
    with t.step("From then on the menu invites no partner any more; Settings still has it"):
        assert me.data()["partner"] == "Ravi", me.data()["partner"]
        if me.phone:
            me.tap("More")
        me.sees("Tell a friend")
        me.sees_not("Invite your partner")
        if me.phone:
            me.close()
        me.go("Settings")
        me.tap("Invite your partner")
        me.sees("Ravi is in this budget already")
    with t.step("Each of them can choose their own look"):
        you.jump("settings")
        you.tap("Dark")
        me.go("Home")
        assert me.g.evaluate("getComputedStyle(document.body).backgroundColor") != you.g.evaluate("getComputedStyle(document.body).backgroundColor")


@flow("SET-OFFLINE", "Setting up", "Google Sheets does not answer")
def no_google(t, me):
    with t.step("Start a new budget while Google Sheets is not reachable"):
        me.tap("Start a new budget", "Looks right", "Rent")
        t.post("/local/down", down=True)
        me.tap("Make the sheet")
        me.g.wait_for_timeout(1500)
    with t.step("The app says so and keeps the answers"):
        me.sees_not("Your budget is ready")
        assert me.has("Make the sheet") or me.has("Try again"), "no way to try again"
    with t.step("When Google answers again, the same button works"):
        t.post("/local/down", down=False)
        me.tap("Make the sheet" if me.has("Make the sheet") else "Try again")
        me.sees("Your budget is ready", within=30)


@flow("SET-FIND", "Settings", "Find a country and a currency by typing")
def find(t, me):
    def box():
        return me.g.get_by_role("combobox", name="Search")

    def names():
        return [x.split("\n") for x in me.g.get_by_role("option").all_inner_texts()]

    with t.step("One line in Settings opens the page with all of it"):
        t.budget(me)
        me.go("Settings")
        me.sees("United States, US Dollar ($)")
        me.tap("Country, currency, numbers and dates")
        me.sees("Country", "Main currency", "Also show totals in")
    with t.step("The country list is one alphabetical list, with none set apart"):
        me.tap("Change country")
        got = [n[0] for n in names()]
        assert got[:-1] == sorted(got[:-1]) and len(got) > 50 and "Germany" in got, got
        assert "Europe" not in got, got
    with t.step("Typing narrows it, and Enter takes the first"):
        box().fill("ger")
        assert [n[0] for n in names()] == ["Germany"], names()
        box().press("Enter")
        me.g.wait_for_timeout(300)
        assert not me.g.get_by_role("listbox").count()
        me.sees("Germany", "Euro (€)", "1.234.567")
    with t.step("The currency list is short, without a repeat, each with its sign and code"):
        me.tap("Change main currency")
        got = names()
        assert 30 < len(got) < 50 and len({n[-1] for n in got}) == len(got), got
        assert ["€", "Euro", "EUR"] in got and ["zł", "Polish Zloty", "PLN"] in got, got
    with t.step("A currency is found by its name, its code, its sign and its country"):
        for typed in ("euro", "EUR", "€", "france"):
            box().fill(typed)
            assert [n[-1] for n in names()] == ["EUR"], (typed, names())
        box().fill("qqq")
        me.sees("Nothing fits")
    with t.step("Arrows move, and Escape closes the list and changes nothing"):
        box().fill("dollar")
        box().press("ArrowDown")
        assert me.g.locator("#" + box().get_attribute("aria-activedescendant").replace(":", "\\:")).count() == 1
        box().press("Escape")
        me.g.wait_for_timeout(300)
        assert not me.g.get_by_role("listbox").count()
        me.sees("Euro (€)")
    with t.step("The list stays on the screen"):
        me.tap("Change second currency")
        b = me.g.get_by_role("listbox").bounding_box()
        assert b["x"] >= 0 and b["y"] >= 0 and b["x"] + b["width"] <= me.w and b["y"] + b["height"] <= me.h, b
        box().press("Escape")
    with t.step("Save, and the sheet holds the new answers"):
        me.tap("Save")
        me.g.wait_for_timeout(900)
        s = me.data()["settings"]
        assert (s["country"], s["currency"]) == ("germany", "EUR"), s
        me.jump("settings")
        me.sees("Germany, Euro (€)")
    with t.step("In a dialog the list opens over it, and closes without closing the dialog"):
        me.go("Income")
        me.tap("Add an income source")
        me.pick("Currency", "Swedish Krona", "swe")
        me.sees("Swedish Krona")
        me.button("Currency: Swedish Krona").click()
        box().press("Escape")
        me.g.wait_for_timeout(300)
        assert me.dialog().count() == 1
        me.sees("Swedish Krona")


@flow("SET-MESSAGES", "Setting up", "Messages from the makers, and feedback to them")
def messages(t, me):
    form = {"url": "https://docs.google.com/forms/d/e/" + "x" * 56 + "/formResponse", "text": "entry.1", "kind": "entry.2", "contact": "entry.3", "version": "entry.4", "page": "entry.5"}
    say = [
        {"id": "m1", "kind": "info", "title": "A made-up hello", "text": "Nothing to do.", "button": {"label": "Tell a friend", "open": "refer"}},
        {"id": "m2", "kind": "warning", "title": "A made-up warning", "button": {"label": "Read more", "open": "https://example.com/more"}},
    ]

    def feedback():
        if me.phone:
            me.tap("More")
        me.tap("Send feedback")

    release = {"version": "1.0.0", "date": "2026-12-01", "sheetFormat": 3, "reads": [3], "important": False, "new": ["A made-up line"], "fixed": []}
    with t.step("Without a form, feedback leads to GitHub"):
        t.budget(me)
        feedback()
        me.sees("Write it on GitHub")
        me.g.keyboard.press("Escape")
    with t.step("Two messages at the top of Home, the warning first, a link with its site"):
        me.call("setReleases", list=json.dumps({"releases": [release]}), messages=json.dumps({"messages": say, "feedback": form}))
        me.again()
        me.go("Home")
        me.sees("Important: A made-up warning", "A made-up hello", "example.com")
        tops = [me.g.get_by_role("region", name=n).bounding_box()["y"] for n in ("A made-up warning", "A made-up hello")]
        assert tops[0] < tops[1], tops
    with t.step("Its button opens the page, and one that is put away stays away"):
        me.tap("Tell a friend") if me.phone else me.g.get_by_role("region", name="A made-up hello").get_by_role("button", name="Tell a friend").click()
        me.sees("Nivi for their own budget")
        me.go("Home")
        me.g.get_by_role("button", name="Put away: A made-up warning").click()
        me.g.wait_for_timeout(500)
        me.again()
        me.go("Home")
        me.sees("A made-up hello")
        me.sees_not("A made-up warning")
    with t.step("The bell counts what is new, and its list still has the one that was put away"):
        bell = me.g.get_by_role("button", name=re.compile("^Messages")).filter(visible=True).first
        assert bell.get_attribute("aria-label") == "Messages, 1 new", bell.get_attribute("aria-label")
        bell.click()
        me.sees("A made-up warning", "A made-up hello", "All versions and what was new")
        me.g.wait_for_timeout(400)
        me.close()
        assert bell.get_attribute("aria-label") == "Messages"
        me.sees("A made-up hello")
    with t.step("On another page: in its header, or under More on a phone"):
        me.go("Budget")
        me.tap("More") if me.phone else None
        me.g.get_by_role("button", name=re.compile("^Messages")).filter(visible=True).first.click()
        assert "A made-up warning" in me.dialog().inner_text()
        me.close()
    with t.step("Feedback opens over the page somebody is on, and knows which one"):
        me.go("Transactions")
        feedback()
        box = me.dialog()
        assert box.get_by_label("Where in the app?").input_value() == "Transactions"
        me.sees("Nothing of your budget goes along")
        assert box.get_by_role("button", name="Send", exact=True).is_disabled()
        assert box.get_by_role("link", name="r/nivibudget on Reddit").get_attribute("href") == "https://www.reddit.com/r/nivibudget/"
    with t.step("Closed to look at something again, it keeps the text"):
        box.get_by_label("Your message").fill("A made-up fault, for the test")
        me.g.keyboard.press("Escape")
        me.go("Budget")
        feedback()
        assert box.get_by_label("Your message").input_value() == "A made-up fault, for the test"
        assert box.get_by_label("Where in the app?").input_value() == "Transactions"
    with t.step("It is sent, and the page behind is still there"):
        box.get_by_role("button", name="Send", exact=True).click()
        me.sees("Thank you. It was sent.")
        me.tap("Done")
        assert me.g.get_by_role("dialog").count() == 0
