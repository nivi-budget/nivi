"""What the UI tests are written with. How to write one: docs/TESTING.md."""
import ast, inspect, json, re, time, urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
FIXTURES = HERE.parent.parent / "app/client/src/fixtures"
SCREENS = {"wide": (1280, 900), "phone": (400, 844)}
# The words a person must never see.
BAD = ("NaN", "undefined", "Infinity", "[object", "Invalid Date", "null null")
# Muse runs the app in a frame without lasting storage, so the flows do too.
NO_STORAGE = "Object.defineProperty(window,'localStorage',{get(){throw new DOMException('no','SecurityError')}})"
CALL = """([a,b])=>fetch('./actions',{method:'POST',headers:{'content-type':'application/json'},
  body:JSON.stringify({action:a,args:b})}).then(r=>r.json())"""

# Fields and buttons that stick out of the open form, or are too narrow to use.
SQUEEZED = """()=>[...document.querySelectorAll('dialog[open]')].flatMap(d=>{const b=d.getBoundingClientRect();return [...d.querySelectorAll('button,select,input:not([type=checkbox]):not([type=radio])')]
.filter(e=>{if(!e.checkVisibility()||e.closest('.sr-only'))return false;const r=e.getBoundingClientRect();return r.width>1&&(r.right>b.right+1||r.left<b.left-1||r.width<20)}).map(e=>(e.getAttribute('aria-label')||e.innerText||e.tagName).slice(0,40))})"""

FLOWS = []


def flow(id, area, title, each=None, bank=False, trouble="", zone="America/Los_Angeles", lang="en-US", screens=("wide", "phone")):
    """Marks a function as a flow. `each` gives variants: {"INR": {...arguments}}."""

    def add(f):
        for name, args in (each or {"": {}}).items():
            FLOWS.append(dict(id=f"{id}-{name}" if name else id, area=area, title=f"{title}: {args.get('say', name)}" if name else title,
                              run=f, args={k: v for k, v in args.items() if k not in ("say", "zone", "lang")}, bank=bank, trouble=trouble,
                              zone=args.get("zone", zone), lang=args.get("lang", lang), screens=screens, steps=steps_of(f)))
        return f

    return add


def steps_of(f):
    """The steps as they are written, so that the list is whole even when a flow stops early."""
    tree = ast.parse(inspect.getsource(f).strip())
    found = [i.context_expr for n in ast.walk(tree) if isinstance(n, ast.With) for i in n.items]
    calls = [c for c in found if isinstance(c, ast.Call) and getattr(c.func, "attr", "") == "step"]
    return [c.args[0].value for c in sorted(calls, key=lambda c: c.lineno)]


class Stopped(Exception):
    pass


class Step:
    def __init__(self, t, text):
        self.t, self.text = t, text

    def __enter__(self):
        self.t.at += 1
        self.t.said = ""
        self.start = time.time()
        assert self.t.steps[self.t.at - 1] == self.text, f"steps run in the order they are written: {self.text}"

    def __exit__(self, kind, e, tb):
        t, n = self.t, self.t.at
        ok = kind is None
        why = "" if ok else str(e).split("Call log")[0].strip().replace("\n", " ")[:300] or kind.__name__
        for p in t.pages:
            p.g.wait_for_timeout(120)
        t.pages[-1].shot(f"{t.id}.{n:02}")
        t.row(f"{t.id}.{n:02}", self.text, ok, why, time.time() - self.start)
        wrong = [w for p in t.pages for w in p.wrong()]
        t.row(f"{t.id}.{n:02}s", f"after “{self.text}”: no error, nothing cut off, no broken words", not wrong, "; ".join(wrong)[:300], 0)
        if not ok:
            raise Stopped from None
        return True


class Person:
    """A person with the app open: `me` in every flow, `partner` in some."""

    def __init__(self, t, port):
        self.t, self.port, self.errors = t, port, []
        self.w, self.h = SCREENS[t.screen]
        self.c = t.browser.new_context(viewport={"width": self.w, "height": self.h}, timezone_id=t.zone, locale=t.lang,
                                       accept_downloads=True, has_touch=t.screen == "phone")
        self.c.add_init_script(NO_STORAGE)
        if t.now:
            self.c.clock.install(time=t.now)
        self.open()

    def open(self):
        self.g = self.c.new_page()
        self.g.set_default_timeout(5000)
        self.g.on("pageerror", lambda e: self.errors.append("error: " + str(e)[:150]))
        self.g.goto(f"http://localhost:{self.port}")
        self.g.wait_for_selector("h1", timeout=20000)
        self.g.wait_for_timeout(300)

    def again(self):
        """Closes the app and opens it, as Muse does after a change made in the chat."""
        self.g.wait_for_timeout(500)
        self.g.close()
        self.open()

    @property
    def phone(self):
        return self.t.screen == "phone"

    # -- looking ------------------------------------------------------------
    def text(self):
        return self.g.inner_text("body")

    def title(self):
        return self.g.locator("h1").filter(visible=True).first.inner_text()

    def sees(self, *words, within=4):
        for w in words:
            end = time.time() + within
            while not (re.search(w, self.text()) if isinstance(w, re.Pattern) else w in self.text()):
                assert time.time() < end, f"not on the screen: {getattr(w, 'pattern', w)}"
                self.g.wait_for_timeout(100)

    def sees_not(self, *words):
        for w in words:
            assert not (re.search(w, self.text()) if isinstance(w, re.Pattern) else w in self.text()), f"should not be on the screen: {getattr(w, 'pattern', w)}"

    def wrong(self):
        out, self.errors = self.errors, []
        t = self.text()
        out += [f"shows “{b}”" for b in BAD if b in t]
        wide = self.g.evaluate("document.documentElement.scrollWidth")
        if wide > self.w + 1:
            out.append(f"{wide - self.w} pixels too wide")
        out += [f"cut off or squeezed: {x}" for x in self.g.evaluate(SQUEEZED)]
        return out

    # -- touching -----------------------------------------------------------
    def button(self, name, i=0, exact=False):
        """By the words it starts with, or by exactly these words."""
        if isinstance(name, str) and not exact:
            name = re.compile("^" + re.escape(name) + r"(?!\w)")
        return self.g.get_by_role("button", name=name, **({"exact": True} if exact else {})).filter(visible=True).nth(i)

    def tap(self, *names, i=0, exact=False):
        for n in names:
            self.button(n, i, exact).click()
            self.g.wait_for_timeout(250)

    def has(self, name, exact=False):
        self.g.wait_for_timeout(150)
        return self.button(name, 0, exact).count() > 0

    def field(self, label, i=0):
        return self.g.get_by_label(label).filter(visible=True).nth(i)

    def pick(self, label, name, typed=None):
        """Choose from a searchable list: open it, type a few letters, take the one with this name."""
        change = self.button("Change " + label.lower(), exact=True)
        (change if change.count() else self.g.get_by_role("button", name=re.compile("^" + re.escape(label) + ":")).filter(visible=True).first).click()
        self.g.get_by_role("combobox", name=re.compile("^Search")).fill(typed or name)
        self.g.locator("[role=listbox]").get_by_role("option", name=re.compile(re.escape(name) + r"(?!\w)")).first.click()
        self.g.wait_for_timeout(250)

    def dialog(self):
        return self.g.locator("dialog[open]").last

    def close(self):
        self.dialog().get_by_role("button", name="Close", exact=True).click()
        self.g.wait_for_timeout(250)

    def tab(self, name):
        name = re.compile(f"^{re.escape(name)}$", re.I)
        self.g.get_by_role("tab", name=name).or_(self.g.get_by_role("radio", name=name)).or_(self.g.get_by_role("button", name=name)).filter(visible=True).first.click()
        self.g.wait_for_timeout(500)

    def go(self, name):
        """Opens a page the way a person does: the menu of this screen size."""
        first = re.compile(f"^{re.escape(name)}\\b")
        main = self.g.get_by_role("navigation").get_by_role("button", name=first).filter(visible=True)
        if self.phone and main.count() == 0:
            self.g.get_by_role("button", name=re.compile("^More")).filter(visible=True).first.click()
            self.g.wait_for_timeout(300)
            self.dialog().get_by_role("button", name=first).first.click()
        else:
            (main.first if main.count() else self.button(first)).click()
        self.g.wait_for_timeout(600)

    def show(self):
        """Accounts and the net worth report hide amounts until somebody asks (U58)."""
        eye = self.g.get_by_role("button", name="Show amounts").filter(visible=True)
        if eye.count():
            eye.first.click()
            self.g.wait_for_timeout(200)

    def jump(self, page, **more):
        """Straight to a page, where how to get there is not the question."""
        self.g.evaluate("(r)=>{history.pushState({route:r,depth:1},'');dispatchEvent(new PopStateEvent('popstate',{state:{route:r}}))}", {"page": page, **more})
        self.g.wait_for_timeout(600)

    def filters(self):
        """On a phone the filters of Transactions lie behind one button."""
        if self.phone and not self.has("All months"):
            self.tap("Filters")

    def download(self, do):
        with self.g.expect_download(timeout=10000) as d:
            do()
        path = self.t.out / f"{self.t.id}-{d.value.suggested_filename}"
        d.value.save_as(path)
        assert path.stat().st_size > 100, "the file is empty"
        return path

    # -- the facts behind the screen ------------------------------------------
    def call(self, action, **args):
        r = self.g.evaluate(CALL, [action, args])
        assert r["ok"], r.get("error")
        return r["result"]

    def data(self):
        return self.call("getData")

    def category(self, name):
        return next(c for c in self.data()["categories"] if c["name"] == name)

    def saved(self):
        """Every change has reached the sheet."""
        for _ in range(20):
            s = self.data()["sync"]
            if s["pending"] + s["failed"] == 0:
                return
            self.call("drainWrites")
            self.g.wait_for_timeout(150)
        raise AssertionError(f"not saved: {[i['error'] or i['label'] for i in s['items']]}")

    def shot(self, name):
        try:
            self.g.screenshot(path=self.t.out / f"{name}-{self.t.screen}.png")
        except Exception:
            pass


class Run:
    """One flow on one screen size."""

    def __init__(self, f, screen, browser, port, out):
        self.f, self.id, self.steps, self.screen = f, f["id"], f["steps"], screen
        self.browser, self.port, self.out, self.zone, self.lang = browser, port, out, f["zone"], f["lang"]
        self.at, self.rows, self.pages, self.now = 0, [], [], ""

    def row(self, id, what, ok, why, took):
        self.rows.append(dict(id=id, area=self.f["area"], flow=self.f["title"], check=what, screen=self.screen, look="light", household="new",
                              result="pass" if ok else "FAIL", why=why, seconds=round(took, 1)))

    def step(self, text):
        return Step(self, text)

    def post(self, path, **body):
        urllib.request.urlopen(urllib.request.Request(f"http://localhost:{self.port}{path}", json.dumps(body).encode(), {"content-type": "application/json"})).read()

    def clock(self, to):
        """Moves the clock of the app and of the browser, to try a new year on any day. The app is opened again."""
        self.now = to
        self.post("/local/clock", to=to)
        for p in self.pages:
            p.c.clock.install(time=to)
            p.again()

    def play(self):
        self.post("/local/clock", to="")
        self.post("/local/reset", bank=self.f["bank"], trouble=self.f["trouble"])
        try:
            self.me = Person(self, self.port)
            self.pages = [self.me]
            self.f["run"](self, self.me, **self.f["args"])
        except Stopped:
            pass
        except Exception as e:  # outside a step: the flow itself is wrong
            self.row(f"{self.id}.{self.at + 1:02}", "the flow runs", False, str(e)[:300], 0)
        have = {r["id"] for r in self.rows}
        for n, text in enumerate(self.steps, 1):
            for id, what in ((f"{self.id}.{n:02}", text), (f"{self.id}.{n:02}s", f"after “{text}”: no error, nothing cut off, no broken words")):
                if id not in have:
                    self.row(id, what, False, "not reached", 0)
        for p in self.pages:
            p.c.close()
        return self.rows

    def partner(self):
        p = Person(self, self.port + 1)
        self.pages.append(p)
        return p

    def sheet_link(self, i=0):
        s = json.load(urllib.request.urlopen(f"http://localhost:{self.port}/local/sheets"))
        return f"https://docs.google.com/spreadsheets/d/{s[i]['id']}/edit"

    # -- a budget to start from, where the setup is not the question ----------
    def budget(self, me, account=True, shops=(), skip=True, **settings):
        me.call("createWorkbook", name="Made-up budget")
        for k, v in {"country": "united-states", "currency": "USD", **settings}.items():
            me.call("saveSetting", key=k, value=v)
        if account:
            me.call("createManualAccount", name="Everyday checking", kind="bank", country="United States", currency=settings.get("currency", "USD"),
                    cents=420000, asOf=me.data()["today"][:8] + "01", showInBudget=True)
            a = me.data()["accounts"][0]["accountId"]
            for shop, cents, cat in shops:
                me.call("addTransaction", date=me.data()["today"], merchant=shop, amountCents=abs(cents), direction="spent" if cents > 0 else "received",
                        accountId=a, **({"categoryId": me.category(cat)["categoryId"]} if cat else {}))
        me.again()
        if skip and me.has("Skip and open the app"):
            me.tap("Skip and open the app")
