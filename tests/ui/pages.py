"""Every page, on both screen sizes, light and dark, for different households."""
import re

from kit import BAD, NO_STORAGE, SCREENS

HOUSEHOLDS = {"US": "the made-up household in the United States", "IN": "the made-up household in India", "NEW": "a new budget with nothing in it"}
SETTINGS = ("categories", "rules", "connections", "backup", "activity", "about", "muse", "invite", "refer")
REPORTS = ("Spending", "Cash flow", "Trends", "Year", "Net worth")

# Every text against the first solid color behind it (WCAG: 4.5, large text 3).
CONTRAST = r"""()=>{const lum=c=>{const a=c.map(v=>{v/=255;return v<=.03928?v/12.92:((v+.055)/1.055)**2.4});return .2126*a[0]+.7152*a[1]+.0722*a[2]};
const P=s=>{const m=(s||'').match(/[\d.]+/g);return m&&s.startsWith('rgb')?m.map(Number):null};const out=[];
const w=document.createTreeWalker(document.querySelector('main')||document.body,NodeFilter.SHOW_TEXT);
while(w.nextNode()){const n=w.currentNode,e=n.parentElement,t=n.textContent.trim();if(!t||!/[\p{L}\d]/u.test(t)||!e||e.closest('svg,[aria-hidden=true],option,[disabled]')||!e.checkVisibility({opacityProperty:true}))continue;
const r=e.getBoundingClientRect();if(r.width<2||r.height<2)continue;const s=getComputedStyle(e);const f=P(s.color);if(!f)continue;let o=1,b=null;
for(let x=e;x;x=x.parentElement){const c=getComputedStyle(x);o*=+c.opacity;if(c.backgroundImage!=='none'){b=0;break}const g=P(c.backgroundColor);if(g&&(g.length<4||g[3]===1)){b=g;break}if(g&&g[3]>0){b=0;break}}
if(!b||o<1)continue;const a=f.length>3?f[3]:1;const m=f.slice(0,3).map((v,i)=>v*a+b[i]*(1-a));const x=lum(m),y=lum(b.slice(0,3));const k=(Math.max(x,y)+.05)/(Math.min(x,y)+.05);
const big=parseFloat(s.fontSize)>=24||(parseFloat(s.fontSize)>=18.6&&+s.fontWeight>=700);if(k<(big?3:4.5)-.05)out.push(t.slice(0,30)+' '+k.toFixed(1))}
return [...new Set(out)]}"""
NAMES = """()=>[...document.querySelectorAll('button,a[href],input,select,textarea,[role=button],[role=tab],[role=switch]')].filter(e=>e.checkVisibility()&&e.type!=='hidden'&&
!((e.getAttribute('aria-label')||e.getAttribute('aria-labelledby')||e.title||e.placeholder||e.innerText||e.querySelector?.('svg[aria-label],img[alt]')||[...(e.labels||[])].map(l=>l.innerText||l.getAttribute('aria-label')).join('')||'')+'').trim()).map(e=>e.outerHTML.slice(0,90))"""
# WCAG 2.5.8: 24 by 24 pixels, or as much room around it.
SMALL = """()=>{const all=[...document.querySelectorAll('button,a[href],select,[role=tab],[role=switch],input:not([type=hidden])')].filter(e=>e.checkVisibility()&&!e.closest('svg')).map(e=>{const l=e.closest('label')||(e.labels||[])[0]||e;
const a=e.getBoundingClientRect(),b=l.getBoundingClientRect();const r=b.width*b.height>a.width*a.height?b:a;return{e,r,tiny:a.width<2||a.height<2,x:r.left+r.width/2,y:r.top+r.height/2,small:r.width<23.5||r.height<23.5}}).filter(t=>!t.tiny);
const gap=(t,o)=>o.small?Math.hypot(t.x-o.x,t.y-o.y)<24:Math.hypot(Math.max(o.r.left-t.x,0,t.x-o.r.right),Math.max(o.r.top-t.y,0,t.y-o.r.bottom))<12;
return all.filter(t=>t.small&&all.some(o=>o!==t&&!o.e.contains(t.e)&&!t.e.contains(o.e)&&gap(t,o))).map(t=>(t.e.getAttribute('aria-label')||t.e.innerText||t.e.tagName).slice(0,40)+' '+Math.round(t.r.width)+'×'+Math.round(t.r.height))}"""
CUT = """(w)=>[...document.querySelectorAll('main button,main h1,main h2,main input,main select')].filter(e=>{if(!e.checkVisibility())return false;const r=e.getBoundingClientRect();if(r.width<2||(r.right<=w+1&&r.left>=-1))return false;
for(let x=e.parentElement;x&&x!==document.body;x=x.parentElement){const s=getComputedStyle(x);if(/(auto|scroll)/.test(s.overflowX)&&x.scrollWidth>x.clientWidth)return false}return true}).map(e=>(e.getAttribute('aria-label')||e.innerText||e.tagName).slice(0,40))"""


def routes(data):
    d = lambda k: data.get(k) or []
    y = int(data["today"][:4])
    out = [(p, {"page": p}, None) for p in ("home", "budget", "transactions", "accounts", "goals", "review", "bills", "income", "annual", "close-month", "checkin",
                                            "owed", "sheet", "import", "how-goals-work", "country-setup", "settings")]
    out += [(f"settings: {s}", {"page": "settings", "section": s}, None) for s in SETTINGS]
    out += [(f"reports: {r}", {"page": "reports"}, r) for r in REPORTS]
    out += [("planner: spending", {"page": "planner", "tab": "budget", "year": y}, None), ("planner: income", {"page": "planner", "tab": "income", "year": y}, None)]
    live = [x for x in d("transactions") if not x.get("deletedAt")]
    if d("categories"):
        c = next((x for x in d("categories") if x["name"] == "Groceries"), d("categories")[0])
        out.append(("a category", {"page": "category", "id": c["categoryId"]}, None))
    if live:
        out += [("a purchase", {"page": "transaction", "id": live[0]["txnId"]}, None), ("a shop", {"page": "merchant", "name": live[0]["merchant"]}, None)]
    if d("goals"):
        out.append(("a goal", {"page": "goal", "id": d("goals")[0]["goalId"]}, None))
    if d("accounts"):
        out.append(("an account", {"page": "account", "id": d("accounts")[0]["accountId"]}, None))
    return out


JUMP = "(r)=>{history.pushState({route:r,depth:1},'');dispatchEvent(new PopStateEvent('popstate',{state:{route:r}}))}"


def open_house(house, browser, demo, port, w, h):
    """The app of one household at one size: the page, its errors, and its data."""
    c = browser.new_context(viewport={"width": w, "height": h}, timezone_id="Asia/Kolkata" if house == "IN" else "America/Los_Angeles")
    c.add_init_script(NO_STORAGE)
    g = c.new_page()
    errors = []
    g.on("pageerror", lambda e: errors.append(str(e)[:150]))
    call = lambda a, x=None: g.evaluate("""([a,b])=>fetch('./actions',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:a,args:b})}).then(r=>r.json())""", [a, x or {}])
    if house == "NEW":
        import json, urllib.request
        urllib.request.urlopen(urllib.request.Request(f"http://localhost:{port}/local/reset", json.dumps({}).encode(), {"content-type": "application/json"})).read()
    g.goto(f"http://localhost:{port if house == 'NEW' else demo}")
    g.wait_for_selector("h1", timeout=20000)
    if house == "NEW":
        for a, x in (("createWorkbook", {"name": "Made-up budget"}), ("saveSetting", {"key": "country", "value": "united-states"}), ("saveSetting", {"key": "currency", "value": "USD"})):
            assert call(a, x)["ok"]
        g.reload()
        g.get_by_role("button", name="Skip and open the app").click()
        g.wait_for_timeout(500)
    if house == "IN":
        g.get_by_role("button", name="Example: living in India").filter(visible=True).click()
        g.get_by_text("Ravi's household").wait_for()
        g.get_by_text("₹").filter(visible=True).first.wait_for()  # its data, not only its name
    return g, errors, call("getData", {"household": "india"} if house == "IN" else {})["result"]


def show(g, route, tab, wait=True):
    """Goes to a page, and to its tab, as the menu does."""
    g.evaluate(JUMP, route)
    g.wait_for_timeout(350 if wait else 60)
    if tab:
        g.get_by_role("tab", name=tab, exact=True).or_(g.get_by_role("radio", name=tab, exact=True)).filter(visible=True).first.click()
        g.wait_for_timeout(300)


def check(house, screen, look, browser, demo, port, out):
    w, h = SCREENS[screen]
    g, errors, data = open_house(house, browser, demo, port, w, h)
    rows = []
    if look == "dark":
        g.evaluate(JUMP, {"page": "settings"})
        g.get_by_role("button", name="Dark").or_(g.get_by_role("radio", name="Dark")).filter(visible=True).first.click()
        g.wait_for_timeout(300)
    for name, r, tab in routes(data):
        show(g, r, tab)
        g.wait_for_timeout(150)
        text = g.inner_text("body")
        n = [0]

        def say(what, bad):
            n[0] += 1
            rows.append(dict(id=f"PAGE-{house}-{re.sub('[^a-z]+', '-', name.lower())}.{n[0]}", area="Pages", flow=f"{name}, {HOUSEHOLDS[house]}", check=what, screen=screen, look=look,
                             household=house, result="FAIL" if bad else "pass", why="; ".join(map(str, bad))[:300] if isinstance(bad, list) else str(bad or ""), seconds=0))

        title = g.locator("h1").filter(visible=True)
        say("opens with its title and without an error", errors[:] or ([] if title.count() and title.first.inner_text().strip() else ["no title"]))
        errors.clear()
        say("no broken words or numbers", [x for x in BAD if x in text])
        over = g.evaluate("document.documentElement.scrollWidth") - w
        say("fits the width of the screen, nothing cut off", ([f"{over} pixels too wide"] if over > 1 else []) + g.evaluate(CUT, w))
        say("text is readable against its background", g.evaluate(CONTRAST))
        say("every button and field has a name", g.evaluate(NAMES))
        say("buttons are big enough to touch", g.evaluate(SMALL))
        g.screenshot(path=out / f"page-{house}-{screen}-{look}-{re.sub('[^a-z]+', '-', name.lower())}.png")
        say("scrolls to its end", g.evaluate("""async()=>{const s=[document.scrollingElement,...document.querySelectorAll('main,main *')].filter(e=>e&&e.scrollHeight>e.clientHeight+4&&/(auto|scroll)/.test(getComputedStyle(e).overflowY)||e===document.scrollingElement);
          const e=s.sort((a,b)=>b.scrollHeight-b.clientHeight-(a.scrollHeight-a.clientHeight))[0];const m=e.scrollHeight-e.clientHeight;e.scrollTop=m;await new Promise(r=>setTimeout(r,60));const ok=Math.abs(e.scrollTop-m)<4;e.scrollTop=0;return ok?[]:['stops at '+e.scrollTop+' of '+m]}"""))
    g.context.close()
    return rows
