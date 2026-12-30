#!/usr/bin/env python3
"""Makes made-up bank statements over several months, for the import tests:
python3 tools/local/make_statements.py (needs reportlab).

Only the ORDER AND NAMES OF THE COLUMNS follow what each bank prints. People, shops,
numbers and amounts are invented, no bank's look or logo is copied, and every page says
that it is a test file. Never put a real statement here, nor one found on the web."""
import datetime, pathlib, random
from reportlab.pdfgen import canvas

here = pathlib.Path(__file__).parents[2] / "app/client/src/fixtures"
D = datetime.date
MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]
DE = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"]


def us(c, sign=""):
    return f"{sign}{abs(c) // 100:,}.{abs(c) % 100:02d}"


def eu(c):
    return us(c).replace(",", "x").replace(".", ",").replace("x", ".")


def inr(c):
    whole, tail = str(abs(c) // 100), ""
    if len(whole) > 3:
        whole, tail = whole[:-3], "," + whole[-3:]
        parts = []
        while whole:
            parts.insert(0, whole[-2:]); whole = whole[:-2]
        whole = ",".join(parts)
    return f"{whole}{tail}.{abs(c) % 100:02d}"


class Page:
    """Writes lines from the top and starts a page when one is full."""

    def __init__(self, name, head, foot=60):
        self.c = canvas.Canvas(str(here / name), pagesize=(612, 792), invariant=1)
        self.head, self.foot, self.y, self.n = head, foot, 0, 0

    def new(self, first=True):
        if self.n: self.c.showPage()
        self.n += 1; self.y = 760
        self.c.setFont("Helvetica", 7); self.c.drawString(50, 775, "MADE-UP TEST FILE - NOT A BANK DOCUMENT")
        self.head(self, first)

    def line(self, cells, xs, right=(), step=13, size=8):
        if self.y < self.foot: self.new(False)
        self.c.setFont("Helvetica", size)
        for i, t in enumerate(cells):
            if t: (self.c.drawRightString if i in right else self.c.drawString)(xs[i], self.y, t)
        self.y -= step

    def save(self):
        self.c.showPage(); self.c.save()


def wrap(t, n):
    """The text on two lines, cut between words where there is one."""
    if len(t) <= n: return t, ""
    at = t.rfind(" ", 0, n + 1)
    return (t[:at], t[at + 1:]) if at > n // 2 else (t[:n], t[n:])


def months(y, m, n):
    out = []
    for _ in range(n):
        end = D(y + m // 12, m % 12 + 1, 1) - datetime.timedelta(1)
        out.append((D(y, m, 1), end)); y, m = (y + 1, 1) if m == 12 else (y, m + 1)
    return out


def rows(seed, spans, income, rent, shops, n):
    """Invented rows in order: (date, text, cents), money in is positive."""
    r, out = random.Random(seed), []
    for a, b in spans:
        got = [(a, *rent), (min(a + datetime.timedelta(24), b), *income)]
        for _ in range(n):
            text, lo, hi = r.choice(shops)
            got.append((a + datetime.timedelta(r.randrange((b - a).days + 1)), text, -r.randrange(lo, hi)))
        out.append(sorted(got, key=lambda x: x[0]))
    return out


IN = [("UPI-TEA STALL-teastall@example-500100200300-PAYMENT FROM PHONE", 2000, 30000), ("UPI-GREEN BASKET-greenbasket@example-500100200301-VEGETABLES", 20000, 180000),
      ("POS 400000XXXXXX0000 CORNER MEDICALS PUNE", 10000, 90000), ("BILLPAY DR-CITY POWER", 90000, 240000), ("ATW-400000XXXXXX0000-S1AN0001-PUNE", 200000, 1000000)]
US = [("Card Purchase 0000 Harbor Market Oakland CA", 900, 14000), ("Cedar Books Springfield IL", 800, 4500), ("Noodle House 0412 Springfield IL", 1100, 6400),
      ("City Power Bill Payment Web ID: 0000", 6000, 14000), ("Bus Pass Springfield IL", 250, 3000)]
EU = [("Kartenzahlung Gruener Markt Musterstadt", 700, 9500), ("SEPA-Lastschrift Stadtwerke Musterstadt", 4000, 12000), ("Kartenzahlung Buchladen am Eck", 800, 4500),
      ("SEPA-Lastschrift Muster Mobilfunk GmbH", 1500, 4000)]


def hdfc():
    """Date, Narration, Chq./Ref.No., Value Dt, Withdrawal Amt., Deposit Amt., Closing Balance; a summary at the end."""
    spans = months(2026, 6, 6); bal = first = 14521050
    xs, right = [40, 95, 300, 360, 455, 520, 585], {4, 5, 6}
    def head(p, _):
        p.line(["HDFC Bank column layout", "", "", "Account No : XXXXXXXXXX4417"], [40, 0, 0, 360])
        p.line(["Asha Example", "", "", "Statement From : 01/06/2026 To : 30/11/2026"], [40, 0, 0, 330], step=20)
        p.line(["Date", "Narration", "Chq./Ref.No.", "Value Dt", "Withdrawal Amt.", "Deposit Amt.", "Closing Balance"], xs, right)
    p = Page("bank-hdfc.pdf", head); p.new(); k = 0; out = inn = 0
    for m in rows(1, spans, ("NEFT CR-EXMP0000001-MADE-UP SOFTWARE PVT LTD-SALARY", 11250000), ("ACH D- MADE-UP HOME LOANS-EMI", -4250050), IN, 14):
        for d, t, c in m:
            bal += c; k += 1; out += c < 0; inn += c > 0
            p.line([f"{d:%d/%m/%y}", wrap(t, 38)[0], f"{k:012d}", f"{d:%d/%m/%y}", inr(c) if c < 0 else "", inr(c) if c > 0 else "", inr(bal)], xs, right, step=10)
            p.line(["", wrap(t, 38)[1]], xs)
    p.y -= 10; p.line(["STATEMENT SUMMARY :-"], [40])
    x2 = [40, 160, 230, 330, 430, 540]
    p.line(["Opening Balance", "Dr Count", "Cr Count", "Debits", "Credits", "Closing Bal"], x2); 
    allr = [c for m in rows(1, spans, ("", 11250000), ("", -4250050), IN, 14) for _, _, c in m]
    p.line([inr(first), str(out), str(inn), inr(sum(c for c in allr if c < 0)), inr(sum(c for c in allr if c > 0)), inr(bal)], x2)
    p.save()


def icici():
    """S No., Value Date, Transaction Date, Cheque Number, Transaction Remarks, Withdrawal, Deposit and Balance (INR)."""
    spans = months(2026, 9, 3); bal = 11875000
    xs, right = [40, 75, 135, 200, 255, 455, 520, 585], {5, 6, 7}
    def head(p, _):
        p.line(["ICICI Bank column layout - Detailed Statement"], [40])
        p.line(["Account Number", "XXXXXXXX2088 ( INR ) - Ravi Example"], [40, 160])
        p.line(["Transaction Date from", "01/09/2026 to 30/11/2026"], [40, 160], step=20)
        p.line(["S No.", "Value Date", "Transaction", "Cheque", "Transaction Remarks", "Withdrawal", "Deposit", "Balance"], xs, right, step=9)
        p.line(["", "", "Date", "Number", "", "Amount (INR )", "Amount (INR )", "(INR )"], xs, right)
    p = Page("bank-icici.pdf", head); p.new(); k = 0
    for m in rows(2, spans, ("NEFT-EXMP1-MADE-UP DESIGN LLP-SALARY", 8200000), ("BIL/INFT/HOUSE RENT/EXAMPLE", -2800000), IN, 12):
        for d, t, c in m:
            bal += c; k += 1
            p.line([str(k), f"{d:%d/%m/%Y}", f"{d:%d/%m/%Y}", "-", wrap(t, 30)[0], inr(c) if c < 0 else "0.0", inr(c) if c > 0 else "0.0", inr(bal)], xs, right, step=10)
            p.line(["", "", "", "", wrap(t, 30)[1]], xs)
    p.save()


def sbi():
    """Txn Date, Value Date, Description, Ref No./Cheque No., Debit, Credit, Balance; the dates break over two lines."""
    spans = months(2026, 4, 6); bal = 26230500
    xs, right = [40, 90, 145, 330, 455, 520, 585], {4, 5, 6}
    def head(p, first):
        if first:
            p.line(["State Bank of India column layout"], [40])
            for a, b in (("Account Number", ": 0000XXXXX7730"), ("Account Description", ": SAVINGS ACCOUNT"), ("Balance as on 1 Apr 2026", ": 2,62,305.00")): p.line([a, b], [40, 180])
            p.line(["Account Statement from 1 Apr 2026 to 30 Sep 2026"], [40], step=20)
        p.line(["Txn Date", "Value", "Description", "Ref No./Cheque", "Debit", "Credit", "Balance"], xs, right, step=9)
        p.line(["", "Date", "", "No.", "", "", ""], xs, right)
    p = Page("bank-sbi.pdf", head); p.new()
    for m in rows(3, spans, ("BY TRANSFER-NEFT*EXMP*MADE-UP SCHOOL TRUST SALARY--", 6400000), ("TO TRANSFER-INB House rent--", -1900000), IN, 9):
        for d, t, c in m:
            bal += c; day = f"{d.day} {MON[d.month - 1]}"
            p.line([day, day, wrap(t, 32)[0], "TRANSFER TO" if c < 0 else "TRANSFER FROM", inr(c) if c < 0 else "", inr(c) if c > 0 else "", inr(bal)], xs, right, step=10)
            p.line([str(d.year), str(d.year), wrap(t, 32)[1], "000000", "", "", ""], xs, right, step=14)
    p.save()


def chase():
    """One statement a month: a summary, then DATE, DESCRIPTION, AMOUNT, BALANCE. No year in the rows."""
    spans = months(2026, 10, 3); bal = 325040; span = [None]
    xs, right = [40, 90, 500, 580], {2, 3}
    def head(p, _):
        a, b = span[0]
        p.line(["", "", f"{LONG[a.month - 1]} {a.day:02d}, {a.year} through {LONG[b.month - 1]} {b.day:02d}, {b.year}"], [40, 90, 580], {2})
        p.line(["JPMorgan Chase Bank column layout", "", "Account Number: 0000005521"], [40, 90, 580], {2}, step=20)
    p = Page("bank-chase.pdf", head)
    for s, m in zip(spans, rows(4, spans, ("Paper Company Payroll PPD ID: 0000", 412080), ("Oak Street Rent Web ID: 0000", -185000), US, 26)):
        span[0] = s; p.new(); inn = sum(c for *_, c in m if c > 0); out = sum(c for *_, c in m if c < 0)
        p.line(["CHECKING SUMMARY"], [40]); p.line(["", "AMOUNT"], [40, 300], {1})
        for a, b in (("Beginning Balance", "$" + us(bal)), ("Deposits and Additions", us(inn)), ("ATM & Debit Card Withdrawals", us(out, "-")), ("Ending Balance", "$" + us(bal + inn + out))): p.line([a, b], [40, 300], {1})
        p.y -= 10; p.line(["TRANSACTION DETAIL"], [40]); p.line(["DATE", "DESCRIPTION", "AMOUNT", "BALANCE"], xs, right)
        p.line(["", "Beginning Balance", "", "$" + us(bal)], xs, right)
        for d, t, c in m:
            bal += c; p.line([f"{d:%m/%d}", t, us(c, "-" if c < 0 else ""), us(bal)], xs, right)
        p.line(["", "Ending Balance", "", "$" + us(bal)], xs, right)
    p.save()


def boa():
    """One statement a month: deposits and withdrawals apart, each with Date, Description, Amount; no running balance."""
    spans = months(2026, 9, 3); bal = 148210; span = [None]
    xs, right = [40, 100, 580], {2}
    def head(p, _):
        a, b = span[0]
        p.line(["Bank of America column layout"], [40])
        p.line([f"for {LONG[a.month - 1]} {a.day}, {a.year} to {LONG[b.month - 1]} {b.day}, {b.year}", "", "Account number: 0000 " + "0000 3364"], [40, 100, 580], {2}, step=20)
    p = Page("bank-of-america.pdf", head)
    for s, m in zip(spans, rows(5, spans, ("PAPER COMPANY DES:PAYROLL ID:0000 INDN:EXAMPLE", 298000), ("OAK STREET RENT DES:RENT ID:0000", -142500), US, 18)):
        span[0] = s; p.new(); a, b = s
        inn = [x for x in m if x[2] > 0]; out = [x for x in m if x[2] < 0]; i, o = sum(x[2] for x in inn), sum(x[2] for x in out)
        p.line(["Account summary"], [40])
        for k, v in ((f"Beginning balance on {LONG[a.month - 1]} {a.day}, {a.year}", "$" + us(bal)), ("Deposits and other additions", us(i)), ("Withdrawals and other subtractions", us(o, "-")), ("Checks", "-0.00"), ("Service fees", "-0.00"), (f"Ending balance on {LONG[b.month - 1]} {b.day}, {b.year}", "$" + us(bal + i + o))): p.line([k, v], [40, 330], {1})
        bal += i + o
        for title, part, tot in (("Deposits and other additions", inn, us(i)), ("Withdrawals and other subtractions", out, us(o, "-"))):
            p.y -= 8; p.line([title], [40]); p.line(["Date", "Description", "Amount"], xs, right)
            for d, t, c in part: p.line([f"{d:%m/%d/%y}", t, us(c, "-" if c < 0 else "")], xs, right)
            p.line([f"Total {title.lower()}", "", ("-$" + tot[1:]) if tot[0] == "-" else "$" + tot], xs, right)
    p.save()


def wells():
    """One statement a month: Deposits/Additions and Withdrawals/Subtractions; the balance only at the end of a day."""
    spans = months(2026, 11, 3); bal = 90555; span = [None]
    xs, right = [40, 80, 130, 420, 505, 585], {3, 4, 5}
    def head(p, first):
        a, b = span[0]
        p.line([f"{LONG[b.month - 1]} {b.day}, {b.year}  Page {p.n}"], [40])
        if first:
            p.line(["Wells Fargo Everyday Checking column layout"], [40])
            p.line(["Statement period activity summary", "", "", "Account number: 0000009087"], [40, 0, 0, 585], {3})
            p.line([f"Beginning balance on {a.month}/{a.day}", "$" + us(bal)], [40, 330], {1})
            p.line([f"Ending balance on {b.month}/{b.day}", "$" + us(bal + tot[0])], [40, 330], {1}, step=20)
            p.line(["Transaction history"], [40])
        p.line(["", "Check", "", "Deposits/", "Withdrawals/", "Ending daily"], xs, right, step=9)
        p.line(["Date", "Number", "Description", "Additions", "Subtractions", "balance"], xs, right)
    p = Page("bank-wells-fargo.pdf", head); tot = [0]
    for s, m in zip(spans, rows(6, spans, ("Paper Company Payroll 0000 Example", 365500), ("Oak Street Rent Online Transfer", -160000), US, 20)):
        span[0] = s; tot[0] = sum(c for *_, c in m); p.new()
        for i, (d, t, c) in enumerate(m):
            bal += c; last = i + 1 == len(m) or m[i + 1][0] != d
            p.line([f"{d.month}/{d.day}", "", t, us(c) if c > 0 else "", us(c) if c < 0 else "", us(bal) if last else ""], xs, right)
        p.line([f"Ending balance on {s[1].month}/{s[1].day}", "", "", "", "", us(bal)], xs, right)
        p.line(["Totals", "", "", "$" + us(sum(c for *_, c in m if c > 0)), "$" + us(sum(c for *_, c in m if c < 0))], xs, right)
    p.save()


def deutsche():
    """One statement a month: Buchung, Valuta, Vorgang, Soll, Haben. Day and month only; the sign stands apart."""
    spans = months(2026, 11, 3); bal = 184075; span = [None]
    xs, right = [40, 85, 130, 500, 580], {3, 4}
    def head(p, _):
        a, b = span[0]
        p.line(["Deutsche Bank Spaltenlayout"], [40]); p.line([f"Kontoauszug vom {a:%d.%m.%Y} bis {b:%d.%m.%Y}"], [40])
        p.line(["Auszug", "Seite", "IBAN", "Alter Saldo per " + f"{a - datetime.timedelta(1):%d.%m.%Y}"], [40, 85, 130, 580], {3})
        p.line([str(a.month), str(p.n), "DE00 0000 0000 0000 0000 12", "EUR + " + eu(start[0])], [40, 85, 130, 580], {3}, step=20)
        p.line(["Buchung", "Valuta", "Vorgang", "Soll", "Haben"], xs, right)
    p = Page("bank-deutsche.pdf", head); start = [0]
    for s, m in zip(spans, rows(7, spans, ("SEPA-Überweisung von Muster Software GmbH Gehalt", 312045), ("SEPA-Dauerauftrag an Hausverwaltung Muster Miete", -98000), EU, 15)):
        span[0] = s; start[0] = bal; p.new()
        for d, t, c in m:
            bal += c
            p.line([f"{d:%d.%m.}", f"{d:%d.%m.}", wrap(t, 34)[0], "- " + eu(c) if c < 0 else "", "+ " + eu(c) if c > 0 else ""], xs, right, step=10)
            p.line(["", "", wrap(t, 34)[1]], xs)
        p.y -= 6; p.line(["", "", "", "Neuer Saldo", "EUR + " + eu(bal)], xs, right)
    p.save()


def sparkasse():
    """One statement a month: Datum, Erläuterung, Betrag Soll EUR, Betrag Haben EUR, between two "Kontostand am"."""
    spans = months(2026, 9, 3); bal = 221540; span = [None]
    xs, right = [40, 100, 480, 580], {2, 3}
    def head(p, _):
        a, b = span[0]
        p.line(["Sparkasse Musterstadt Spaltenlayout"], [40])
        p.line([f"Kontoauszug {b.month}/{b.year}", "", "", "Girokonto 0000001177, DE00 0000 0000 0000 0011 77"], [40, 0, 0, 580], {3}, step=20)
        p.line(["Datum", "Erläuterung", "Betrag Soll EUR", "Betrag Haben EUR"], xs, right)
    p = Page("bank-sparkasse.pdf", head)
    for s, m in zip(spans, rows(8, spans, ("Lohn, Gehalt, Rente Muster Schule", 264000), ("Dauerauftrag Miete Hausverwaltung Muster", -87000), EU, 14)):
        span[0] = s; p.new(); a, b = s
        p.line([f"Kontostand am {a - datetime.timedelta(1):%d.%m.%Y}, Auszug Nr. {a.month - 1}", "", "", eu(bal)], xs, right)
        for d, t, c in m:
            bal += c
            p.line([f"{d:%d.%m.%Y}", wrap(t, 36)[0], "-" + eu(c) if c < 0 else "", eu(c) if c > 0 else ""], xs, right, step=10)
            p.line(["", wrap(t, 36)[1]], xs)
        p.line([f"Kontostand am {b:%d.%m.%Y} um 18:05 Uhr", "", "", eu(bal)], xs, right)
    p.save()


def ing():
    """One statement a month: Buchung, Buchung / Verwendungszweck, Betrag (EUR); the value date stands under the date."""
    spans = months(2026, 9, 3); bal = 75000; span = [None]
    xs, right = [40, 110, 580], {2}
    def head(p, first):
        a, b = span[0]
        p.line(["ING-DiBa AG Spaltenlayout", "", f"Datum {b:%d.%m.%Y}"], [40, 0, 580], {2})
        if first:
            p.line(["Girokonto Nummer 0000006655", "", "Alter Saldo " + eu(bal) + " Euro"], [40, 0, 580], {2})
            p.line([f"Kontoauszug {DE[a.month - 1]} {a.year}", "", "Neuer Saldo " + eu(bal + tot[0]) + " Euro"], [40, 0, 580], {2}, step=20)
        p.line(["Buchung", "Buchung / Verwendungszweck", "Betrag (EUR)"], xs, right, step=9); p.line(["Valuta"], [40])
    p = Page("bank-ing.pdf", head); tot = [0]
    for s, m in zip(spans, rows(9, spans, ("Gehalt/Rente Muster Verlag GmbH", 241500), ("Dauerauftrag/Terminueberw. Hausverwaltung Muster", -79000), EU, 16)):
        span[0] = s; tot[0] = sum(c for *_, c in m); p.new()
        for d, t, c in m:
            bal += c
            p.line([f"{d:%d.%m.%Y}", t, ("-" if c < 0 else "") + eu(c)], xs, right, step=10)
            p.line([f"{d:%d.%m.%Y}", "Referenz: 0000"], xs, step=14)
        p.y -= 6; p.line(["Neuer Saldo", "", eu(bal)], xs, right)
    p.save()


for make in (hdfc, icici, sbi, chase, boa, wells, deutsche, sparkasse, ing):
    make()
