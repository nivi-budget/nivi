"""Reports, and what opens when a chart is touched."""
import re

from kit import flow

SHOPS = [("Harbor Market", 2450, "Groceries"), ("Maple Diner", 4000, "Restaurants"), ("Harbor Foods pay", -268000, "Paychecks")]


@flow("REP-ALL", "Reports", "Look at all five reports")
def reports(t, me):
    with t.step("Open Reports: spending by group"):
        t.budget(me, shops=SHOPS)
        me.go("Reports")
        me.sees("Food", "$65")
    with t.step("Open a group to see its categories"):
        me.g.get_by_role("button", name="Food").filter(visible=True).first.click()
        me.g.wait_for_timeout(500)
        me.sees("Groceries", "Restaurants")
    with t.step("Cash flow shows money in and money out"):
        me.go("Reports")
        me.tab("Cash flow")
        me.sees("$2,680")
    with t.step("Trends shows the last months"):
        me.tab("Trends")
        me.sees("Restaurants", "$40")
    with t.step("Year shows the table of the year"):
        me.tab("Year")
        me.sees("Food")
    with t.step("A house can be added from the net worth report"):
        me.tab("Net worth")
        me.show()
        me.tap("Add", exact=True)
        me.tap("Add something you own")
        assert me.dialog().locator("input:visible").count() > 1
        me.g.keyboard.press("Escape")
    with t.step("Net worth shows its total"):
        me.tab("Net worth")
        me.show()
        me.sees("$4,200")


@flow("REP-YEARS", "Reports", "Net worth by account and year")
def worth(t, me):
    with t.step("Three years of balances of two accounts"):
        t.budget(me)
        y = int(me.data()["today"][:4])
        a = me.data()["accounts"][0]["accountId"]
        me.call("createManualAccount", name="Rainy day savings", kind="bank", country="", currency="USD", cents=900000, asOf=f"{y - 1}-12-31", showInBudget=False)
        b = next(x["accountId"] for x in me.data()["accounts"] if x["name"] == "Rainy day savings")
        me.call("updateAccountBalance", accountId=a, cents=300000, asOf=f"{y - 2}-12-31")
        me.call("updateAccountBalance", accountId=a, cents=350000, asOf=f"{y - 1}-12-31")
        me.call("updateAccountBalance", accountId=b, cents=990000, asOf=f"{y}-11-30")
        me.again()
        me.jump("reports", tab="networth")
        me.tab("Net worth")
        me.show()
    with t.step("Accounts down the side, years across, with the change in money and percent"):
        me.sees("Net worth by year, each account", "Everyday checking", "Rainy day savings")
        table = me.g.get_by_role("table", name="Net worth by account and year")
        heads = table.locator("thead th").all_inner_texts()
        assert heads[1:] == [str(y - 2), str(y - 1), f"{y} so far"], heads
        row = table.locator("tr", has_text="Rainy day savings").inner_text()
        assert "$9,900" in row and "+$900 (+10.0%)" in row and "—" in row, row
        assert "+$500 (+16.7%)" in table.locator("tr", has_text="Everyday checking").inner_text()
        table.locator("tr").last.scroll_into_view_if_needed()
        me.g.wait_for_timeout(400)
        me.shot("worth-years")
    with t.step("The newest year is in sight on a phone too"):
        x = table.locator("thead th").last.bounding_box()
        assert x["x"] + x["width"] <= me.g.viewport_size["width"], x
    with t.step("A group folds to one line, and stays so"):
        table.get_by_role("button", name="Cash").click()
        assert not table.get_by_text("Rainy day savings").count()
        me.again()
        me.jump("reports")
        me.tab("Net worth")
        me.show()
        table = me.g.get_by_role("table", name="Net worth by account and year")
        table.wait_for()
        assert not table.get_by_text("Rainy day savings").count()


@flow("REP-TRENDS", "Reports", "Trends: touch the chart, choose categories and shops")
def trends(t, me):
    with t.step("Open Trends"):
        t.budget(me, shops=SHOPS)
        me.go("Reports")
        me.tab("Trends")
    with t.step("Touch this month's column, and its amounts pop up"):
        me.g.locator("main svg:visible").last.scroll_into_view_if_needed()
        box = me.g.locator("main svg:visible").last.bounding_box()
        me.g.mouse.move(box["x"] + box["width"] - 10, box["y"] + box["height"] / 2)
        me.g.mouse.click(box["x"] + box["width"] - 10, box["y"] + box["height"] / 2)
        me.g.wait_for_timeout(400)
        me.sees(re.compile(r"so far[\s\S]{0,40}Restaurants"))
    with t.step("Choose the last 3 months, then 12"):
        for x in ("3M", "12M"):
            me.g.get_by_role("button", name=x).or_(me.g.get_by_role("radio", name=x)).or_(me.g.get_by_role("tab", name=x)).filter(visible=True).first.click()
            me.g.wait_for_timeout(400)
    with t.step("Look at shops instead of categories"):
        me.g.get_by_role("button", name="Shops").or_(me.g.get_by_role("radio", name="Shops")).or_(me.g.get_by_role("tab", name="Shops")).filter(visible=True).first.click()
        me.g.wait_for_timeout(500)
        me.sees("Maple Diner")
    with t.step("Leave Trends and come back: the choice is kept"):
        me.go("Home")
        me.go("Reports")
        me.tab("Trends")
        me.sees("Maple Diner")
