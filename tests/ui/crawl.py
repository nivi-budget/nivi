"""Two walks through every page: at every width a screen can have, and pressing every button."""
import collections, re

from kit import BAD, SQUEEZED
from pages import HOUSEHOLDS, open_house, routes, show

WIDTHS = [(320, 640), (360, 740), (400, 844), (600, 900), (768, 1024), (900, 900), (1024, 768), (1280, 900), (1440, 900), (1920, 1080), (2400, 1200)]
FEW = (320, 400, 768, 900, 1024, 1280, 2400)

# What a person would call crooked: too wide, not in the middle, cut words, words over words, two main buttons in a row.
LAYOUT = r"""()=>{const out=[],W=innerWidth,form=[...document.querySelectorAll('dialog[open]')].pop(),main=form||document.querySelector('main');if(!main)return['no page'];
const vis=e=>e.checkVisibility({opacityProperty:true,visibilityProperty:true});
const over=document.documentElement.scrollWidth-W;if(over>1)out.push('page '+over+' pixels too wide');
const nav=[...document.querySelectorAll('aside,nav')].find(e=>!main.contains(e)&&e.checkVisibility()&&e.getBoundingClientRect().height>innerHeight*.6);
const from=nav?nav.getBoundingClientRect().right:0,kids=[...main.children].filter(e=>e.checkVisibility()&&e.getBoundingClientRect().width>0).map(e=>e.getBoundingClientRect());
if(kids.length&&!form){const a=Math.min(...kids.map(r=>r.left))-from,b=W-Math.max(...kids.map(r=>r.right));if(Math.abs(a-b)>24)out.push('not in the middle: '+Math.round(a)+' left, '+Math.round(b)+' right')}
for(const e of main.querySelectorAll('*')){if(!vis(e)||e.closest('svg')||![...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim()))continue;
 const s=getComputedStyle(e),r=e.getBoundingClientRect(),t=e.textContent.trim().slice(0,40);
 if(e.scrollWidth>e.clientWidth+1&&e.clientWidth>1&&s.display!=='inline'&&s.overflowX!=='visible'&&!/(auto|scroll)/.test(s.overflowX)&&e.clientWidth<e.scrollWidth*(e.closest('[data-secondary]')?0.5:1))out.push('cut: '+t+' ('+e.clientWidth+' of '+e.scrollWidth+')');
 if(r.right>W+1&&r.left<W){let x=e;while(x&&x!==main&&!(/(auto|scroll|hidden)/.test(getComputedStyle(x).overflowX)&&x.scrollWidth>x.clientWidth))x=x.parentElement;if(!x||x===main)out.push('beyond the edge: '+t)}}
const moves=e=>{for(;e&&e!==main;e=e.parentElement)if(/(sticky|fixed|absolute)/.test(getComputedStyle(e).position))return true;return false};
const shown=(r,e)=>{for(let x=e;x&&x!==main;x=x.parentElement){const s=getComputedStyle(x);if(/(auto|scroll|hidden|clip)/.test(s.overflowY+s.overflowX)){const b=x.getBoundingClientRect();if(r.bottom>b.bottom+2||r.top<b.top-2||r.right>b.right+2||r.left<b.left-2)return false}}return true};
const T=[],w=document.createTreeWalker(main,NodeFilter.SHOW_TEXT);while(w.nextNode()){const n=w.currentNode,e=n.parentElement;if(!n.textContent.trim()||!vis(e)||e.closest('.sr-only,[aria-hidden=true],option'))continue;
 const g=document.createRange();g.selectNodeContents(n);for(const r of g.getClientRects())if(r.width>3&&r.height>3&&shown(r,e))T.push([r,n.textContent.trim().slice(0,24),e])}
let k=0;for(let i=0;i<T.length&&k<4;i++)for(let j=i+1;j<Math.min(T.length,i+60)&&k<4;j++){const[a,x,p]=T[i],[b,y,q]=T[j];
 if(Math.min(a.right,b.right)-Math.max(a.left,b.left)>4&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>6&&p!==q&&moves(p)===moves(q)){k++;out.push('one over the other: '+x+' / '+y)}}
for(const e of main.querySelectorAll('th,td,header'))if(vis(e)&&getComputedStyle(e).position==='sticky'){const c=getComputedStyle(e).backgroundColor;if(/\/\s*0?\.\d+\)|rgba\([^)]*,\s*0?(\.\d+)?\)|transparent/.test(c)){out.push('what scrolls under it shows through: '+e.textContent.trim().slice(0,20));break}}
const lines=new Map();for(const b of main.querySelectorAll('button'))if(vis(b)&&b.innerText.trim()&&/(^|\s)bg-primary(\s|$)/.test(b.className)){const y=Math.round(b.getBoundingClientRect().top/12);lines.set(y,[...(lines.get(y)||[]),b.innerText.trim()])}
for(const v of lines.values())if(v.length>1)out.push('two main buttons: '+v.join(' | '));
return [...new Set(out)]}"""

BUTTONS = """()=>[...document.querySelectorAll('main button,main a[href],main [role=button]')].filter(e=>e.checkVisibility()&&!e.disabled)"""
STATE = """()=>location.href+JSON.stringify(history.state?.route||'')+document.body.innerText.replace(/\\s+/g,' ')+document.documentElement.className+(document.activeElement?.tagName||'')+(document.scrollingElement.scrollTop|0)+
document.querySelectorAll('dialog[open]').length+[...document.querySelectorAll('[aria-expanded],[aria-selected],[aria-checked],[aria-pressed],input,select')].map(e=>['aria-expanded','aria-selected','aria-checked','aria-pressed'].map(a=>e.getAttribute(a)||'').join('')+(e.checked||'')+(e.value||'')).join()"""
FORM = """()=>{const d=[...document.querySelectorAll('dialog[open]')].pop(),r=d.getBoundingClientRect(),o=[];if(r.top<-1||r.bottom>innerHeight+1)o.push('form taller than the screen');
if(!d.querySelector('[aria-label=Close]'))o.push('form without Close');if(!d.contains(document.activeElement))o.push('keyboard not in the form');return o}"""


# Presses that rightly change nothing in the made-up household: the five are chosen already.
ALREADY = ("Top 5",)


def slug(name):
    return re.sub("[^a-z]+", "-", name.lower())


def widths(house, quick, browser, demo, port, out):
    """Every page at every width: one check for each page."""
    sizes = [s for s in WIDTHS if not quick or s[0] in FEW]
    g, errors, data = open_house(house, browser, demo, port, 1280, 900)
    rows = []
    for name, r, tab in routes(data):
        bad = collections.defaultdict(list)
        for w, h in sizes:
            g.set_viewport_size({"width": w, "height": h})
            show(g, r, tab)
            for x in g.evaluate(LAYOUT) + errors:
                bad[re.sub(r"\d+", "#", x)].append((w, x))
            if bad and any(w == v[-1][0] for v in bad.values()):
                g.screenshot(path=out / f"width-{house}-{w}-{slug(name)}.png")
            errors.clear()
        why = "; ".join(f"at {','.join(str(w) for w, _ in v)}: {v[0][1]}" for v in bad.values())
        rows.append(dict(id=f"WIDTH-{house}-{slug(name)}.1", area="Every width", flow=f"{name}, {HOUSEHOLDS[house]}",
                         check=f"straight, whole and in the middle from {sizes[0][0]} to {sizes[-1][0]} pixels", screen="all", look="light", household=house,
                         result="FAIL" if why else "pass", why=why[:600], seconds=0))
    g.context.close()
    return rows


def press(house, screen, browser, demo, port, out, part=(0, 1)):
    """Presses every kind of button once, on a page freshly opened, and looks at what it did."""
    w, h = (400, 844) if screen == "phone" else (1280, 900)
    g, errors, data = open_house(house, browser, demo, port, w, h)
    picked = []
    g.on("filechooser", lambda c: picked.append(c))
    g.on("dialog", lambda d: (errors.append("the browser's own question: " + d.message[:80]), d.dismiss()))
    # A link to Google or Reddit opens a tab in front, and a page behind takes no more taps.
    g.on("popup", lambda p: p.close())
    rows = []
    for name, r, tab in routes(data)[part[0]::part[1]]:
        show(g, r, tab)
        labels = g.evaluate(f"()=>({BUTTONS})().map(e=>[(e.getAttribute('aria-label')||e.innerText||'?').trim().replace(/\\s+/g,' ').slice(0,60),"
                            "['aria-selected','aria-checked','aria-pressed'].some(a=>e.getAttribute(a)==='true')||!!e.closest('header')?.querySelector('h1')&&e===e.closest('header').querySelector('button')])")
        done, bad, n = set(), [], 0
        for i, (label, still) in enumerate(labels):
            kind = re.sub(r"(Change|Move|Show the items in|Open|Set|Edit|Cover|Remove) .*", r"\1", re.sub(r"[\d.,$₹%]+", "#", label))
            # Already chosen, back, and another household: nothing to see here.
            if kind in done or label.startswith("Example:"):
                continue
            done.add(kind)
            show(g, {"page": "how-goals-work"} if r["page"] != "how-goals-work" else {"page": "home"}, None, wait=False)  # so that the page opens fresh
            show(g, r, tab)
            errors.clear()
            picked.clear()
            before = g.evaluate(STATE)
            try:
                b = g.evaluate_handle(f"(i)=>({BUTTONS})()[i]", i).as_element()
                if not b:
                    continue
                b.click(timeout=2500)
            except Exception as e:
                bad.append(f"“{label}” can't be pressed: {str(e).split('Call log')[0][:90]}")
                g.keyboard.press("Escape")
                continue
            g.wait_for_timeout(500)
            n += 1
            text = g.inner_text("body")
            is_form = g.locator("dialog[open]").count() > 0  # a menu lies over the page rightly, words in a form don't
            what = errors[:2] + [x for x in BAD if x in text] + g.evaluate(SQUEEZED)[:2] + [x for x in g.evaluate(LAYOUT) if is_form or not x.startswith(("cut", "one over"))][:2]
            if not still and not picked and label not in ALREADY and g.evaluate(STATE) == before:
                what.append("does nothing")
            if g.locator("dialog[open]").count():
                what += g.evaluate(FORM)
                g.keyboard.press("Escape")
                g.wait_for_timeout(250)
                if g.locator("dialog[open]").count():
                    what.append("Escape does not close the form, with nothing typed")
                    g.reload()
                    g.wait_for_selector("h1")
                    g.wait_for_timeout(500)
            if what:
                bad.append(f"“{label}”: {', '.join(map(str, what))}")
        rows.append(dict(id=f"PRESS-{house}-{slug(name)}.1", area="Every button", flow=f"{name}, {HOUSEHOLDS[house]}", check="every button does something, without an error, and its form opens and closes",
                         screen=screen, look="light", household=house, result="FAIL" if bad else "pass", why="; ".join(bad)[:900], seconds=0))
    g.context.close()
    return rows
