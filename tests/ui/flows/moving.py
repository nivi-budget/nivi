"""Getting around: menus, back, reloading, scrolling, hiding amounts."""
from kit import flow

PAGES = {"Home": "Home", "Budget": "Budget", "Transactions": "Transactions", "Accounts": "Accounts and net worth", "Goals": "Goals", "Recurring": "Recurring",
         "Reports": "Reports", "Income": "Income", "Weekly check-in": "Weekly check-in", "Owed to you": "Owed to you", "Settings": "Settings"}


@flow("MOVE-MENU", "Getting around", "Every entry of the menu")
def menu(t, me):
    def visit(name):
        me.go(name)
        assert me.title() == PAGES[name] or (me.phone and name == me.title() == "Accounts"), me.title()

    with t.step("Home"):
        t.budget(me)
        visit("Home")
    with t.step("Budget"):
        visit("Budget")
    with t.step("Transactions"):
        visit("Transactions")
    with t.step("Accounts"):
        visit("Accounts")
    with t.step("Goals"):
        visit("Goals")
    with t.step("Recurring"):
        visit("Recurring")
    with t.step("Reports"):
        visit("Reports")
    with t.step("Income"):
        visit("Income")
    with t.step("Weekly check-in"):
        visit("Weekly check-in")
    with t.step("Owed to you"):
        visit("Owed to you")
    with t.step("Settings"):
        visit("Settings")


@flow("MOVE-SETTINGS", "Getting around", "Every page of Settings, and back")
def settings(t, me):
    def there_and_back(name, sees):
        me.tap(name)
        me.sees(sees)
        me.tap("Back")
        assert me.title() == "Settings", me.title()
        me.sees("The budget")

    with t.step("Categories"):
        t.budget(me)
        me.go("Settings")
        there_and_back("Categories", "New category")
    with t.step("Rules"):
        there_and_back("Rules", "No rules yet")
    with t.step("Country, currency, numbers and dates"):
        there_and_back("Country, currency, numbers and dates", "Dates look like")
    with t.step("Help from Muse"):
        there_and_back("Suggestions for new purchases", "It only suggests")
    with t.step("Google Sheet"):
        there_and_back("Google Sheet", "Every change has reached the sheet")
    with t.step("Connections"):
        there_and_back("Connections", "Connect a sheet")
    with t.step("Backup and restore"):
        there_and_back("Backup and restore", "Download a backup")
    with t.step("Activity"):
        there_and_back("Activity", "Newest first")
    with t.step("About this app"):
        # A copy of main says "Test build" here, a release its version.
        there_and_back("Version" if me.has("Version") else "Test build", "Sheet format")


@flow("MOVE-BACK", "Getting around", "Back, opening the app again, and long pages")
def back(t, me):
    with t.step("Go deeper: Transactions, then one purchase"):
        t.budget(me, shops=[(f"Shop {i:02}", 1000 + i, "Groceries") for i in range(30)])
        me.go("Transactions")
        me.jump("transaction", id=me.data()["transactions"][0]["txnId"])
        me.sees("Split this purchase")
    with t.step("The app's “Back” leads to the list"):
        me.tap("Back")
        assert me.title() == "Transactions", me.title()
    with t.step("A long page scrolls to its end"):
        me.g.mouse.move(me.w / 2, me.h / 2)
        for _ in range(12):
            me.g.mouse.wheel(0, 700)
            me.g.wait_for_timeout(60)
        last = me.g.get_by_text("Shop 00").filter(visible=True).last
        box = last.bounding_box()
        assert box and box["y"] + box["height"] < me.h, box
    with t.step("The next page starts at its top"):
        me.go("Accounts")
        me.show()
        assert me.g.locator("h1").filter(visible=True).first.bounding_box()["y"] < 200
    with t.step("Opening the app again shows the page you were on"):
        me.again()
        assert me.title().startswith("Accounts"), me.title()


def switch(me):
    if me.phone:
        me.tap("More")
    me.g.get_by_label("Hide amounts").filter(visible=True).last.click()
    me.g.wait_for_timeout(300)
    if me.phone and me.dialog().count():
        me.close()


@flow("MOVE-HIDE", "Getting around", "Hide the amounts, and the dark look")
def hide(t, me):
    with t.step("Hide the amounts"):
        t.budget(me)
        me.go("Accounts")
        me.show()
        me.sees("$4,200")
        switch(me)
        me.sees_not("$4,200")
    with t.step("They stay hidden on other pages and after opening the app again"):
        me.go("Home")
        me.sees_not("$4,200")
        me.again()
        me.sees_not("$4,200")
    with t.step("Show them again"):
        switch(me)
        me.go("Accounts")
        me.show()
        me.sees("$4,200")
    with t.step("Choose the dark look"):
        me.go("Settings")
        light = me.g.evaluate("getComputedStyle(document.body).backgroundColor")
        me.tap("Dark")
        dark = me.g.evaluate("getComputedStyle(document.body).backgroundColor")
        assert dark != light
    with t.step("It is still dark after opening the app again"):
        me.again()
        assert me.g.evaluate("getComputedStyle(document.body).backgroundColor") == dark
