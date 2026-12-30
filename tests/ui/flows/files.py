"""Statements in, reports and backups out."""
import json
import re

from kit import FIXTURES, flow


@flow("FILE-IN", "Files", "Bring in a bank statement", each={
    "INDIA-PDF": dict(say="PDF from India", file="india.pdf", currency="INR", country="india"),
    "BANK-PDF": dict(say="PDF of a bank account", file="bank.pdf", currency="USD", country="united-states"),
    "EUROPE-PDF": dict(say="PDF from Germany", file="europe-statement.pdf", currency="EUR", country="germany"),
    "BANK-EXCEL": dict(say="Excel", file="bank.xlsx", currency="USD", country="united-states")})
def statement(t, me, file, currency, country):
    with t.step("Open “Bring in a statement”"):
        t.budget(me, currency=currency, country=country)
        me.go("Accounts")
        me.show()
        me.tap("Bring in a statement")
        me.sees("Choose files")
    with t.step("Choose the file, and the app reads it"):
        me.g.set_input_files("input[type=file]", FIXTURES / file)
        me.g.wait_for_timeout(1500)
        if me.g.locator("main select:visible").count():
            me.g.locator("main select:visible").first.select_option(label="Everyday checking")
        me.g.get_by_role("button", name=re.compile(r"^Add (all )?\d+")).filter(visible=True).last.wait_for(timeout=10000)
    with t.step("Bring the purchases in"):
        me.g.get_by_role("button", name=re.compile(r"^Add (all )?\d+")).filter(visible=True).last.click()
        me.g.wait_for_timeout(2500)
        n = len(me.data()["transactions"])
        assert n > 1, n
    with t.step("The same file again adds nothing twice"):
        me.jump("home")
        me.jump("import")
        me.g.set_input_files("input[type=file]", FIXTURES / file)
        me.g.wait_for_timeout(2500)
        assert len(me.data()["transactions"]) == n
    with t.step("Take the whole import back"):
        me.jump("home")
        me.jump("import")
        me.tap("Take it back" if me.has("Take it back") else "Undo")
        me.g.wait_for_timeout(1500)
        assert not [x for x in me.data()["transactions"] if not x["deletedAt"]]


ADD = re.compile(r"^Add (all )?\d+")


@flow("FILE-MONTHS", "Files", "A file of several months, for a new account", each={
    "HDFC": dict(say="HDFC", file="hdfc", n=96, balance=366985.48, country="india"),
    "ICICI": dict(say="ICICI", file="icici", n=42, balance=207513.32, country="india"),
    "SBI": dict(say="SBI", file="sbi", n=66, balance=401310.15, country="india"),
    "CHASE": dict(say="Chase", file="chase", n=84, balance=6378.26, country="united-states"),
    "BOFA": dict(say="Bank of America", file="of-america", n=60, balance=3308.88, country="united-states"),
    "WELLS": dict(say="Wells Fargo", file="wells-fargo", n=66, balance=4021.83, country="united-states"),
    "DEUTSCHE": dict(say="Deutsche Bank", file="deutsche", n=51, balance=6275.11, country="germany"),
    "SPARKASSE": dict(say="Sparkasse", file="sparkasse", n=48, balance=5511, country="germany"),
    "ING": dict(say="ING", file="ing", n=54, balance=3285.06, country="germany")})
def months(t, me, file, n, balance, country):
    with t.step("Choose the file: the app says whose account it is and offers to add it"):
        t.budget(me, currency=dict(india="INR", germany="EUR").get(country, "USD"), country=country)
        me.jump("import")
        me.g.set_input_files("input[type=file]", FIXTURES / f"bank-{file}.pdf")
        me.sees("Not one of your accounts yet?", f"This statement has {n} transactions")
        me.shot(f"months-{file}")
    with t.step("One tap registers the account"):
        me.tap("Add this account")
        me.g.get_by_role("button", name=f"Add all {n} transactions").wait_for(timeout=15000)
        me.sees("The balance matches")
        assert me.g.get_by_role("checkbox", name=re.compile("^Bring in ")).first.is_checked()
    with t.step("One more adds every transaction"):
        me.g.get_by_role("button", name=f"Add all {n} transactions").click()
        me.sees(f"Added {n} transactions to")
        d = me.data()
        assert len(d["transactions"]) == n, len(d["transactions"])
        a = [x for x in d["accounts"] if x["last4"]][-1]
        assert abs(a["currentBalance"] - balance) < 0.01, a["currentBalance"]


@flow("FILE-SEVERAL", "Files", "Several statements at once, of two accounts")
def several(t, me):
    with t.step("Choose three files, one of them twice"):
        t.budget(me)
        me.jump("import")
        me.g.set_input_files("input[type=file]", [FIXTURES / f"bank-{n}.pdf" for n in ("chase", "wells-fargo", "chase")])
        me.g.get_by_role("button", name="Add this account").nth(2).wait_for(timeout=15000)
    with t.step("An account added for one file is found for its other file too"):
        me.g.get_by_role("button", name="Add this account").first.click()
        me.g.wait_for_timeout(1500)
        assert me.g.get_by_role("button", name="Add this account").count() == 1
        me.g.get_by_role("button", name="Add this account").first.click()
        me.sees("3 statements, 234 transactions")
        me.shot("several")
    with t.step("One button adds them all, and what stands in two files is added once"):
        # On a slow phone the page is behind with what was added a moment ago.
        slow = me.g.context.new_cdp_session(me.g)
        slow.send("Emulation.setCPUThrottlingRate", {"rate": 20})
        me.tap("Add all 234 transactions")
        me.g.get_by_text("already here").first.wait_for(timeout=60000)
        me.g.get_by_text("Adding statement").wait_for(state="hidden", timeout=60000)
        slow.send("Emulation.setCPUThrottlingRate", {"rate": 1})
        assert len(me.data()["transactions"]) == 84 + 66, len(me.data()["transactions"])
        me.sees("already here")
    with t.step("A file without balances to check isn't part of that button"):
        me.jump("home")
        me.jump("import")
        plain = t.out / f"plain-{t.screen}.csv"
        plain.write_text("Date,Description,Amount\n2026-09-02,Made-up Kiosk,-4.50\n2026-09-03,Made-up Bakery,-6.25\n")
        me.g.set_input_files("input[type=file]", [str(plain), str(plain)])
        me.g.wait_for_timeout(1500)
        for i in range(2):
            me.g.locator("main select:visible").nth(i).select_option(label="Everyday checking")
        me.g.get_by_role("button", name="Add all 2 transactions").nth(1).wait_for()
        me.sees("No opening and closing balance")
        assert "2 statements" not in me.text()


@flow("FILE-BAD", "Files", "Files the app can't read", each={
    "LOCKED": dict(say="a PDF with a password", file="locked.pdf", words="password"),
    "PICTURE": dict(say="a scanned PDF", file="picture.pdf", words="picture")})
def bad_file(t, me, file, words):
    with t.step("Choose the file"):
        t.budget(me)
        me.jump("import")
        me.g.set_input_files("input[type=file]", FIXTURES / file)
        me.g.wait_for_timeout(2500)
    with t.step("The app says what is wrong with it"):
        assert words in me.text().lower(), me.g.locator("main").inner_text()[-300:]
    with t.step("Nothing is added"):
        assert not me.data()["transactions"]


@flow("FILE-OUT", "Files", "Download purchases and reports")
def downloads(t, me):
    def get(page, kind, end):
        me.jump(page)
        me.tap("Download")
        p = me.download(lambda: me.tap(kind))
        assert p.suffix == end, p.name
        if me.dialog().count():
            me.close()
        return p

    with t.step("Purchases as an Excel file"):
        t.budget(me, shops=[("Harbor Market", 2450, "Groceries"), ("Maple Diner", 4000, "Restaurants")])
        assert get("transactions", "Excel", ".xlsx").read_bytes()[:2] == b"PK"
    with t.step("Purchases as a PDF"):
        assert get("transactions", "PDF", ".pdf").read_bytes()[:4] == b"%PDF"
    with t.step("Purchases as a plain table, with both of them in it"):
        s = get("transactions", "CSV", ".csv").read_text(encoding="utf-8-sig")
        assert "Harbor Market" in s and "24.5" in s, s[:200]
    with t.step("The report as an Excel file"):
        get("reports", "Excel", ".xlsx")
    with t.step("The report as a PDF"):
        get("reports", "PDF", ".pdf")


@flow("FILE-BACKUP", "Files", "Make a backup and put it back")
def backup(t, me):
    with t.step("Download a backup"):
        t.budget(me, shops=[("Harbor Market", 2450, "Groceries")])
        me.go("Settings")
        me.tap("Backup and restore")
        file = me.download(lambda: me.tap("Download a backup"))
    with t.step("It holds the purchase and the account"):
        s = file.read_text()
        json.loads(s)
        assert "Harbor Market" in s and "Everyday checking" in s
    with t.step("Restore it in a new, empty budget"):
        t.post("/local/reset")
        me.again()
        t.budget(me, account=False)
        me.jump("settings", section="backup")
        me.g.set_input_files("input[type=file]", file)
        me.g.wait_for_timeout(1500)
        for x in ("Restore", "Add"):
            if not me.data()["transactions"] and me.g.get_by_role("button", name=x).filter(visible=True).count():
                me.g.get_by_role("button", name=x).filter(visible=True).last.click()
                me.g.wait_for_timeout(2500)
    with t.step("The purchase is back"):
        assert [x["merchant"] for x in me.data()["transactions"]] == ["Harbor Market"]
