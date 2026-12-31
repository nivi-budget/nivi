"""Accounts: by hand, from the bank, and what they are worth."""
import re

from kit import flow


def form(me, kind, name, value):
    me.tap("Add", exact=True)
    me.tap(kind)
    me.field("Name").fill(name)
    me.dialog().locator("input[inputmode=decimal]:visible").first.fill(value)
    me.tap("Save", exact=True)
    me.g.wait_for_timeout(600)
    if me.has("Done", exact=True):
        me.tap("Done", exact=True)


@flow("ACC-HAND", "Accounts", "Accounts, things and debts kept by hand")
def by_hand(t, me):
    with t.step("Open Accounts in a new budget"):
        t.budget(me, account=False)
        me.go("Accounts")
        me.show()
        assert me.title().startswith("Accounts")
    with t.step("Add a bank account"):
        form(me, "Add an account by hand", "Everyday checking", "4200")
        me.sees("Everyday checking", "$4,200")
    with t.step("Add something you own"):
        form(me, "Add something you own", "Made-up car", "12000")
        me.sees("Made-up car", "$12,000")
    with t.step("Add money you owe"):
        form(me, "Add money you owe", "Made-up loan", "5000")
        me.sees("Made-up loan", "$5,000")
    with t.step("Net worth is what you own less what you owe: $11,200"):
        me.sees("$11,200")
    with t.step("Home keeps it out of sight until the eye is tapped, and again the next time"):
        me.go("Home")
        eye = me.g.get_by_role("button", name="Show net worth").filter(visible=True).first
        me.sees_not("$11,200")
        if not me.phone:
            for _ in range(2):  # "Hide amounts" on and off again shows the rest, never this
                me.g.get_by_role("checkbox", name="Hide amounts").filter(visible=True).first.click()
                me.g.wait_for_timeout(300)
                me.sees_not("$11,200")
        eye.click()
        me.sees("$11,200")
        me.go("Accounts")
        me.show()
        me.go("Home")
        me.sees_not("$11,200")
        me.go("Accounts")
        me.show()
    with t.step("Update all values on one form"):
        me.tap("Update")
        me.field("New value for Everyday checking").fill("5200")
        me.tap("Save all")
        me.g.wait_for_timeout(800)
        me.sees("$12,200")
    with t.step("Open the page of an account"):
        me.jump("account", id=next(a["accountId"] for a in me.data()["accounts"] if a["name"] == "Everyday checking"))
        me.sees("Balance history", "$5,200")
    with t.step("Add a note"):
        me.tap("Add a note")
        me.dialog().locator("textarea,input[type=text]").first.fill("Call the made-up bank")
        me.dialog().get_by_role("button", name="Save").last.click()
        me.sees("Call the made-up bank")
    with t.step("Leave it out of net worth"):
        me.field("Count in net worth").click()
        me.g.wait_for_timeout(700)
        me.go("Accounts")
        me.show()
        me.sees("$7,000")
    with t.step("All of it reaches the sheet"):
        me.saved()


@flow("ACC-BANK", "Accounts", "Accounts from the bank", bank=True)
def bank(t, me):
    with t.step("A new budget says nothing about banks by itself"):
        t.budget(me, account=False)
        me.sees_not("Made-up Card")
    with t.step("“Look for my bank accounts” finds them"):
        me.go("Accounts")
        me.show()
        me.tap("Add", exact=True)
        me.tap("Look for my bank accounts")
        me.sees("Made-up Card", within=10)
    with t.step("Add the card with its purchases"):
        me.tap("Made-up Card")
        me.g.get_by_role("button", name="Add").filter(visible=True).last.click()
        me.g.wait_for_timeout(2500)
        assert "Made-up Card" in [a["name"] for a in me.data()["accounts"]]
    with t.step("Its purchases are in the list"):
        if me.dialog().count():
            me.close()
        me.jump("transactions")
        me.filters()
        me.tap("All months")
        me.sees("Noodle House")
    with t.step("“Refresh all” asks the bank again and adds nothing twice"):
        n = len(me.data()["transactions"])
        me.go("Accounts")
        me.show()
        me.tap("Refresh all")
        me.g.wait_for_timeout(2500)
        assert len(me.data()["transactions"]) == n
    with t.step("All of it reaches the sheet"):
        me.saved()


@flow("ACC-JOIN", "Accounts", "An account kept by hand goes over to the bank", bank=True)
def join(t, me):
    with t.step("Keep a checking account and a card by hand"):
        t.budget(me, account=False)
        me.go("Accounts")
        me.show()
        form(me, "Add an account by hand", "My checking 1111", "4000")
        form(me, "Add an account by hand", "Something else", "50")
        me.sees("By hand")
    with t.step("The bank's account says which one it looks like"):
        me.tap("Add", exact=True)
        me.tap("Look for my bank accounts")
        me.sees("looks like your My checking 1111", within=10)
        if me.dialog().count():
            me.close()
    with t.step("That one is chosen already, with the reason"):
        me.tap("Made-up Checking")
        me.sees("the same last 4 digits")
        assert me.field("Which of your accounts?").input_value() != ""
    with t.step("Saying it is new asks for a name instead"):
        me.g.get_by_role("radio", name="A new account").click()
        assert me.field("What should Nivi call it?").input_value() == "Made-up Checking"
        me.g.get_by_role("radio", name="An account I added by hand").click()
    with t.step("Before joining it shows both balances and what changes"):
        me.tap("Join them")
        me.sees("$4,000", "$4,120.55", "no button to turn this back")
    with t.step("“Not now” changes nothing"):
        me.dialog().get_by_role("button", name="Not now").click()
        assert all(a["ingestionMode"] != "plaid" for a in me.data()["accounts"])
    with t.step("The account's own page offers the same"):
        mine = next(a["accountId"] for a in me.data()["accounts"] if a["name"] == "My checking 1111")
        me.jump("account", id=mine)
        me.sees("Your bank can keep this up to date", "Comes from", "Added")
        me.tap("Join them")
        me.dialog().get_by_role("button", name="Yes, join them").click()
        me.g.wait_for_timeout(2500)
    with t.step("It now comes from the bank, and its history says who gave which balance"):
        me.sees("Your bank, through Muse", "Joined to the bank", "Bank last answered", "$4,121")
        me.sees_not("Your bank can keep this up to date")
        assert len([a for a in me.data()["accounts"] if a["accountId"] == mine]) == 1
    with t.step("Show only the accounts by hand, or only the bank's; net worth stays"):
        me.go("Accounts")
        me.show()
        me.sees("From your bank", "Your banks last answered")
        me.tap("By hand", exact=True)
        me.sees("Something else")
        assert "My checking 1111" not in me.g.locator("main").inner_text()
        me.sees("Net worth still counts every account.")
        me.tap("From your bank", exact=True)
        me.sees("My checking 1111")
        assert "Something else" not in me.g.locator("main").inner_text()
        me.tap("All", exact=True)
        me.sees("Something else", "My checking 1111")
    with t.step("All of it reaches the sheet"):
        me.saved()


@flow("ACC-TROUBLE", "Accounts", "The bank does not answer", bank=True, trouble="a bank wants you to sign in again")
def trouble(t, me):
    with t.step("Look for bank accounts while the bank has trouble"):
        t.budget(me, account=False)
        me.go("Accounts")
        me.show()
        me.tap("Add", exact=True)
        me.tap("Look for my bank accounts")
        me.g.wait_for_timeout(2500)
    with t.step("The app says what is wrong in plain words"):
        me.sees("sign in again")
    with t.step("The app still works"):
        if me.dialog().count():
            me.close()
        me.go("Budget")
        assert me.title() == "Budget"


@flow("ACC-HIDDEN", "Accounts", "What is owned stays out of sight until somebody asks")
def hidden(t, me):
    with t.step("Accounts opens with dots for every amount, also with “Hide amounts” off"):
        t.budget(me)
        me.go("Accounts")
        me.sees("Everyday checking", "••••")
        assert not re.search(r"[$]\s?\d", me.g.locator("main").inner_text()), me.g.locator("main").inner_text()
    with t.step("So does the net worth report, its curve and its table included"):
        me.jump("reports", tab="networth")
        me.sees("••••")
        text = me.g.locator("main").inner_text() + " ".join(me.g.locator("main [aria-label]").evaluate_all("e=>e.map(x=>x.getAttribute('aria-label'))"))
        assert not re.search(r"[$]\s?\d", text), text
    with t.step("“Show amounts” shows them on both pages"):
        me.tap("Show amounts")
        me.sees("$4,200")
        me.go("Accounts")
        me.sees("$4,200")
    with t.step("After Home they are hidden again"):
        me.go("Home")
        me.go("Accounts")
        me.sees_not("$4,200")
