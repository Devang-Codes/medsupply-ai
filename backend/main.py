import os, json, math, sqlite3, random, datetime as dt, urllib.request
from contextlib import asynccontextmanager
from pathlib import Path
import numpy as np
from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

ROOT = Path(__file__).resolve().parent
DB = ROOT / "medsupply.db"
FRONT = ROOT.parent / "frontend"
MAX_KM = 55

FACS = [("A", "City General Hospital", 0, 0), ("B", "North District Clinic", -6, 22),
        ("C", "Rural Health Center", -38, -30), ("D", "Metro Medical Hub", 21, -9)]
MEDS = [("X", "Amoxicillin 500 mg (Medicine X)", 5, "Sunrise Pharma"),
        ("Y", "Paracetamol 650 mg (Medicine Y)", 3, "Konkan Generics"),
        ("Z", "ORS sachets (Medicine Z)", 4, "Sunrise Pharma"),
        ("INS", "Insulin glargine pen", 7, "Meridian Biologics"),
        ("MET", "Metformin 500 mg", 4, "Konkan Generics"),
        ("SAL", "Salbutamol inhaler", 6, "AirCare Distributors"),
        ("CEF", "Ceftriaxone 1 g injection", 5, "Meridian Biologics"),
        ("ATO", "Atorvastatin 20 mg", 4, "Konkan Generics")]
# (stock, average daily use) for facilities A, B, C, D
SPEC = {"X": [(5, 1.4), (100, 2.0), (20, 1.4), (60, 3.0)],
        "Y": [(80, 2.5), (10, 1.6), (15, 2.3), (70, 2.8)],
        "Z": [(20, 2.5), (15, 1.5), (120, 3.0), (45, 2.0)],
        "INS": [(49, 2.0), (117, 2.3), (9, 2.0), (40, 2.2)],
        "MET": [(150, 5.0), (60, 4.0), (90, 4.5), (30, 5.5)],
        "SAL": [(22, 1.0), (30, 1.2), (18, 0.9), (90, 1.0)],
        "CEF": [(20, 3.4), (25, 2.5), (12, 2.0), (30, 3.5)],
        "ATO": [(120, 3.0), (80, 2.0), (45, 2.2), (100, 3.5)]}


def db():
    c = sqlite3.connect(DB)
    c.row_factory = sqlite3.Row
    return c


def meta(c, k): return c.execute("select v from meta where k=?", (k,)).fetchone()[0]
def setmeta(c, k, v): c.execute("insert or replace into meta values(?,?)", (k, str(v)))


def clock(c):
    day = int(meta(c, "day")); base = dt.date.fromisoformat(meta(c, "base"))
    return day, base, base + dt.timedelta(days=day)


def seed():
    if DB.exists(): DB.unlink()
    c = db(); rng = np.random.default_rng(42); rnd = random.Random(7)
    c.executescript("""create table facility(id,name,x,y); create table medicine(id,name,lead,supplier);
    create table batch(id integer primary key,fac,med,qty real,expiry text);
    create table usage(fac,med,day integer,qty real); create table base(fac,med,adc real);
    create table po(id integer primary key,fac,med,qty real,due integer,raised integer,status text);
    create table log(id integer primary key,day integer,text text); create table meta(k primary key,v);""")
    today = dt.date.today()
    setmeta(c, "base", today.isoformat()); setmeta(c, "day", 0); setmeta(c, "surge", "")
    c.executemany("insert into facility values(?,?,?,?)", FACS)
    c.executemany("insert into medicine values(?,?,?,?)", MEDS)
    for mid, *_ in MEDS:
        for fi, (fid, *_) in enumerate(FACS):
            stock, adc = SPEC[mid][fi]
            c.execute("insert into base values(?,?,?)", (fid, mid, adc))
            s = adc * rng.normal(1, .12, 30).clip(.6, 1.4)
            s *= adc / s[-7:].mean()
            c.executemany("insert into usage values(?,?,?,?)", [(fid, mid, i - 29, round(float(v), 2)) for i, v in enumerate(s)])
            if (mid, fid) == ("X", "B"): bs = [(stock, 18)]
            elif (mid, fid) == ("SAL", "D"): bs = [(60, 25), (30, 210)]
            elif stock < 25: bs = [(stock, rnd.randint(150, 300))]
            else:
                near = round(stock * .35)
                bs = [(near, rnd.randint(40, 90)), (stock - near, rnd.randint(150, 330))]
            for q, d in bs:
                c.execute("insert into batch(fac,med,qty,expiry) values(?,?,?,?)", (fid, mid, q, (today + dt.timedelta(days=d)).isoformat()))
    c.commit(); c.close()


def take(c, fac, med, qty, today, min_left=None):
    out = []
    for b in c.execute("select * from batch where fac=? and med=? and qty>0 order by expiry", (fac, med)).fetchall():
        if qty <= 0: break
        if min_left is not None and (dt.date.fromisoformat(b["expiry"]) - today).days <= min_left: continue
        t = min(b["qty"], qty)
        c.execute("update batch set qty=qty-? where id=?", (t, b["id"]))
        out.append((t, b["expiry"])); qty -= t
    return out


def log(c, text):
    c.execute("insert into log(day,text) values(?,?)", (int(meta(c, "day")), text))


def build():
    c = db(); day, base, today = clock(c); surge = meta(c, "surge")
    facs = {r["id"]: dict(r) for r in c.execute("select * from facility")}
    meds = {r["id"]: dict(r) for r in c.execute("select * from medicine")}
    use, bat, po = {}, {}, {}
    for r in c.execute("select fac,med,qty from usage where day<=? order by day", (day,)):
        use.setdefault((r["fac"], r["med"]), []).append(r["qty"])
    for r in c.execute("select * from batch where qty>0.001 order by expiry"):
        bat.setdefault((r["fac"], r["med"]), []).append(dict(r))
    for r in c.execute("select * from po where status='open'"):
        po.setdefault((r["fac"], r["med"]), []).append(dict(r))
    rows = []
    for f in facs.values():
        for m in meds.values():
            k = (f["id"], m["id"]); y = np.array(use[k][-30:]); bl = bat.get(k, [])
            stock = float(sum(b["qty"] for b in bl))
            ma7 = float(y[-7:].mean()); x = np.arange(len(y)); slope, ic = np.polyfit(x, y, 1)
            trend = float(np.mean(slope * np.arange(len(y), len(y) + 7) + ic))
            adc = max(.1, .5 * ma7 + .5 * max(trend, 0)); sd = float(y.std())
            dts = stock / adc; safety = 1.65 * sd * math.sqrt(m["lead"]); rop = adc * m["lead"] + safety
            cum = waste = 0
            for b in bl:
                dl = (dt.date.fromisoformat(b["expiry"]) - today).days
                used = min(b["qty"], max(0, adc * dl - cum))
                b["days_left"] = dl; b["waste"] = round(b["qty"] - used, 1); b["used"] = round(used, 1)
                cum += used; waste += b["waste"]
            rows.append(dict(fac=f["id"], fac_name=f["name"], med=m["id"], med_name=m["name"], stock=round(stock, 1),
                             adc=round(adc, 2), ma7=round(ma7, 2), slope=round(float(slope), 3), dts=round(dts, 1),
                             risk="critical" if dts <= 4 else "warning" if dts <= 7 else "healthy",
                             p7=round(max(0, stock - adc * 7), 1), p14=round(max(0, stock - adc * 14), 1),
                             lead=m["lead"], supplier=m["supplier"], safety=round(safety, 1), rop=round(rop, 1),
                             waste=round(waste, 1), batches=bl, hist=[round(v, 1) for v in y[-14:]],
                             onorder=sum(p["qty"] for p in po.get(k, []))))
    R = {(r["fac"], r["med"]): r for r in rows}

    def km(a, b): return math.hypot(facs[a]["x"] - facs[b]["x"], facs[a]["y"] - facs[b]["y"])

    committed, inbound, proposals = {}, {}, []
    for d in sorted([r for r in rows if r["dts"] <= 7], key=lambda r: r["dts"]):
        need = math.ceil(d["adc"] * 14 - d["stock"] - d["onorder"])
        if need <= 0: continue
        donors = []
        for s in facs.values():
            if s["id"] == d["fac"]: continue
            sr = R[(s["id"], d["med"])]; dist = km(s["id"], d["fac"])
            if dist > MAX_KM or not (sr["dts"] > 14 or sr["waste"] > 0): continue
            eta = dist / 35 + 1.0
            ok = [b for b in sr["batches"] if b["days_left"] > eta / 24 + 5]
            give = min(sum(b["qty"] for b in ok) - committed.get((s["id"], d["med"]), 0),
                       max(sr["stock"] - math.ceil(sr["adc"] * 10), sr["waste"]),
                       sr["stock"] - math.ceil(sr["adc"] * 4))
            if give >= 1 and ok: donors.append((0 if sr["waste"] > 0 else 1, dist, sr, give, eta, ok))
        donors.sort(key=lambda t: (t[0], t[1])); got = 0
        for _, dist, sr, give, eta, ok in donors:
            if need - got <= 0: break
            q = int(min(need - got, give))
            if q < 1: continue
            got += q; committed[(sr["fac"], d["med"])] = committed.get((sr["fac"], d["med"]), 0) + q
            inbound[(d["fac"], d["med"])] = got
            rescue = sr["waste"] > 0
            why = (f"{d['fac_name']} will run out of {d['med_name']} in {d['dts']:.1f} days. {sr['fac_name']} holds {sr['stock']:.0f} units, "
                   f"{sr['dts']:.0f} days of its own cover" + (f", and {sr['waste']:.0f} of those units are on course to expire unused" if rescue else "") +
                   f". The route is {dist:.0f} km (about {eta:.1f} h) and the batch has {ok[0]['days_left']} days of shelf life left.")
            proposals.append(dict(med=d["med"], med_name=d["med_name"], src=sr["fac"], src_name=sr["fac_name"], dst=d["fac"],
                                  dst_name=d["fac_name"], qty=q, km=round(dist), eta_h=round(eta, 1), expiry=ok[0]["expiry"],
                                  days_left=ok[0]["days_left"], kind="Expiry rescue" if rescue else "Stockout cover", reason=why,
                                  cover_before=d["dts"], cover_after=round((d["stock"] + got) / d["adc"], 1)))
    procurement = []
    for r in rows:
        k = (r["fac"], r["med"]); position = r["stock"] + inbound.get(k, 0) + r["onorder"]
        if (position < r["rop"] or (r["dts"] <= 7 and position < r["adc"] * 14)) and not r["onorder"]:
            qty = math.ceil((r["adc"] * (r["lead"] + 14) + r["safety"] - position) / 10) * 10
            procurement.append(dict(fac=r["fac"], fac_name=r["fac_name"], med=r["med"], med_name=r["med_name"], supplier=r["supplier"],
                                    lead=r["lead"], position=round(position, 1), rop=r["rop"], qty=qty, dts=r["dts"], adc=r["adc"],
                                    late=r["dts"] < r["lead"], via_transfer=inbound.get(k, 0)))
    procurement.sort(key=lambda p: p["dts"])
    orders = [dict(r) | dict(fac_name=facs[r["fac"]]["name"], med_name=meds[r["med"]]["name"], due_date=(base + dt.timedelta(days=r["due"])).isoformat())
              for r in c.execute("select * from po where status='open' order by due")]
    expiry = []
    for r in rows:
        for b in r["batches"]:
            if b["waste"] >= 1 and b["days_left"] <= 90:
                p = next((p for p in proposals if p["src"] == r["fac"] and p["med"] == r["med"]), None)
                act = (f"Transfer {p['qty']} units to {p['dst_name']}" if p else "Issue this batch first; no facility in range needs it, so ask the supplier about a return")
                expiry.append(dict(fac_name=r["fac_name"], med_name=r["med_name"], qty=b["qty"], expiry=b["expiry"], days_left=b["days_left"],
                                   used=b["used"], waste=b["waste"], action=act))
    expiry.sort(key=lambda e: e["days_left"])
    crit = sum(r["risk"] == "critical" for r in rows); warn = sum(r["risk"] == "warning" for r in rows)
    covered = sum(1 for r in rows if r["dts"] <= 7 and inbound.get((r["fac"], r["med"]), 0) >= math.ceil(r["adc"] * 14 - r["stock"]))
    wl = sum(e["waste"] for e in expiry)
    headline = (f"{crit + warn} stock lines will run out within a week" if crit + warn else "No stock lines are at risk this week")
    detail = (f"{crit} critical, {warn} warning. {len(proposals)} transfers would fully cover {covered} of them, "
              f"{len(procurement)} lines still need a purchase order." + (f" {wl:.0f} units in {len(expiry)} batches are on course to expire unused." if expiry else ""))
    kpis = dict(medicines=len(meds), lines=len(rows), at_risk=crit + warn, critical=crit, expiring=sum(1 for r in rows for b in r["batches"] if b["days_left"] < 30),
                transfers=len(proposals), wastage=round(wl))
    logs = [dict(r) for r in c.execute("select * from log order by id desc limit 8")]
    for l in logs: l["date"] = (base + dt.timedelta(days=l["day"])).isoformat()
    c.close()
    return dict(day=day, date=today.isoformat(), surge=surge, surge_name=meds[surge]["name"] if surge else "", kpis=kpis, headline=headline,
                detail=detail, facilities=list(facs.values()), rows=rows, proposals=proposals, procurement=procurement, orders=orders,
                expiry=expiry, log=logs, ai=provider())


def provider():
    if os.getenv("UNSLOTH_MODEL"): return "Unsloth local model (" + os.environ["UNSLOTH_MODEL"] + ")"
    if os.getenv("OPENAI_API_KEY"): return "OpenAI"
    if os.getenv("GEMINI_API_KEY"): return "Gemini"
    return "built-in rules engine, fully offline"


def refine(text):
    p = "Rewrite this pharmacy supply alert for a hospital pharmacist in at most 3 short sentences. Keep every number exact and add no facts.\n\n" + text
    try:
        if os.getenv("UNSLOTH_MODEL"):
            base = os.getenv("UNSLOTH_BASE_URL", "http://127.0.0.1:8888/v1").rstrip("/")
            hd = {"Content-Type": "application/json"}
            if os.getenv("UNSLOTH_API_KEY"): hd["Authorization"] = "Bearer " + os.environ["UNSLOTH_API_KEY"]
            rq = urllib.request.Request(base + "/chat/completions", json.dumps({"model": os.environ["UNSLOTH_MODEL"], "messages": [{"role": "user", "content": p}], "max_tokens": 220}).encode(), hd)
            return json.load(urllib.request.urlopen(rq, timeout=45))["choices"][0]["message"]["content"], "Unsloth (local)"
        if os.getenv("OPENAI_API_KEY"):
            rq = urllib.request.Request("https://api.openai.com/v1/chat/completions", json.dumps({"model": "gpt-4o-mini", "messages": [{"role": "user", "content": p}]}).encode(),
                                        {"Content-Type": "application/json", "Authorization": "Bearer " + os.environ["OPENAI_API_KEY"]})
            return json.load(urllib.request.urlopen(rq, timeout=8))["choices"][0]["message"]["content"], "OpenAI"
        if os.getenv("GEMINI_API_KEY"):
            rq = urllib.request.Request("https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=" + os.environ["GEMINI_API_KEY"],
                                        json.dumps({"contents": [{"parts": [{"text": p}]}]}).encode(), {"Content-Type": "application/json"})
            return json.load(urllib.request.urlopen(rq, timeout=8))["candidates"][0]["content"]["parts"][0]["text"], "Gemini"
    except Exception:
        pass
    return None, None


@asynccontextmanager
async def lifespan(app):
    if not DB.exists(): seed()
    yield

app = FastAPI(title="MedSupply", lifespan=lifespan)


class Transfer(BaseModel): med: str; src: str; dst: str
class PO(BaseModel): fac: str; med: str; qty: int
class Surge(BaseModel): med: str


@app.get("/api/state")
def state(): return build()


@app.get("/api/why")
def why(fac: str, med: str):
    S = build(); r = next((x for x in S["rows"] if x["fac"] == fac and x["med"] == med), None)
    if not r: raise HTTPException(404, "Unknown stock line")
    out = dt.date.fromisoformat(S["date"]) + dt.timedelta(days=math.floor(r["dts"]))
    others = [x for x in S["rows"] if x["med"] == med and x["fac"] != fac]
    props = [p for p in S["proposals"] if p["dst"] == fac and p["med"] == med]
    pr = next((p for p in S["procurement"] if p["fac"] == fac and p["med"] == med), None)
    pts = [f"Use over the last 7 days averages {r['ma7']} units a day and the 30-day trend is {r['slope']:+.2f} units a day, so planning use is {r['adc']} a day.",
           f"{r['stock']:.0f} units on hand last {r['dts']} days, which puts the stock-out around {out.strftime('%d %b')}."]
    pts.append(f"The supplier ({r['supplier']}) needs {r['lead']} days. " + (f"An order placed today would arrive {r['lead'] - r['dts']:.1f} days after the stock-out, so ordering alone cannot prevent it."
               if r["dts"] < r["lead"] else f"An order placed within {math.floor(r['dts'] - r['lead'])} days still arrives in time."))
    pts.append("Other facilities holding it: " + ", ".join(f"{x['fac_name']} {x['dts']:.0f} days" for x in others) + ".")
    if r["risk"] == "healthy":
        head = "No action needed. Cover is above a week."; act = "Keep monitoring; nothing to approve."
    else:
        head = f"{r['fac_name']} is {r['risk']}: {r['dts']} days of {r['med_name']} left."
        act = " ".join(p["reason"] + f" Moving {p['qty']} units lifts cover from {p['cover_before']} to {p['cover_after']} days." for p in props) or "No facility in range has spare stock."
        if pr: act += f" Raise a purchase order for {pr['qty']} units from {pr['supplier']} to rebuild the buffer."
    text = head + " " + " ".join(pts) + " " + act
    new, who = refine(text)
    return dict(headline=head, points=pts, action=act, refined=new, source=who or "Rules engine", proposals=props)


@app.post("/api/transfers/approve")
def approve(t: Transfer):
    p = next((p for p in build()["proposals"] if (p["med"], p["src"], p["dst"]) == (t.med, t.src, t.dst)), None)
    if not p: raise HTTPException(409, "This proposal is no longer valid. Stock changed since it was generated.")
    c = db(); _, _, today = clock(c)
    taken = take(c, t.src, t.med, p["qty"], today, min_left=p["eta_h"] / 24 + 5)
    if sum(q for q, _ in taken) < p["qty"]:
        c.rollback(); raise HTTPException(409, "Source stock is no longer sufficient.")
    for q, exp in taken: c.execute("insert into batch(fac,med,qty,expiry) values(?,?,?,?)", (t.dst, t.med, q, exp))
    log(c, f"Transfer approved: {p['qty']} units of {p['med_name']} from {p['src_name']} to {p['dst_name']}")
    c.commit(); c.close()
    return dict(ok=True, message=f"{p['qty']} units of {p['med_name']} moved to {p['dst_name']}.")


@app.post("/api/po")
def raise_po(o: PO):
    c = db(); day, _, _ = clock(c)
    lead = c.execute("select lead from medicine where id=?", (o.med,)).fetchone()["lead"]
    c.execute("insert into po(fac,med,qty,due,raised,status) values(?,?,?,?,?,'open')", (o.fac, o.med, o.qty, day + lead, day))
    log(c, f"Purchase order raised: {o.qty} units of {o.med} for facility {o.fac}, due in {lead} days")
    c.commit(); c.close()
    return dict(ok=True, message=f"Purchase order raised. Delivery expected in {lead} days.")


@app.post("/api/advance")
def advance():
    c = db(); day, base, _ = clock(c); day += 1; setmeta(c, "day", day); today = base + dt.timedelta(days=day)
    rng = np.random.default_rng(1000 + day); surge = meta(c, "surge")
    for r in c.execute("select * from base").fetchall():
        v = round(float(max(0, rng.normal(r["adc"] * (1.6 if r["med"] == surge else 1), r["adc"] * .12))), 2)
        c.execute("insert into usage values(?,?,?,?)", (r["fac"], r["med"], day, v)); take(c, r["fac"], r["med"], v, today)
    for b in c.execute("select * from batch where qty>0.001 and expiry<?", (today.isoformat(),)).fetchall():
        log(c, f"Expired and discarded: {b['qty']:.0f} units of {b['med']} at facility {b['fac']}"); c.execute("update batch set qty=0 where id=?", (b["id"],))
    for p in c.execute("select * from po where status='open' and due<=?", (day,)).fetchall():
        c.execute("insert into batch(fac,med,qty,expiry) values(?,?,?,?)", (p["fac"], p["med"], p["qty"], (today + dt.timedelta(days=365)).isoformat()))
        c.execute("update po set status='received' where id=?", (p["id"],)); log(c, f"Purchase order received: {p['qty']:.0f} units of {p['med']} at facility {p['fac']}")
    c.commit(); c.close()
    return dict(ok=True, message="Advanced one day. Consumption, deliveries and expiries applied.")


@app.post("/api/surge")
def surge(s: Surge):
    c = db(); day, _, _ = clock(c)
    if meta(c, "surge") == s.med:
        setmeta(c, "surge", ""); msg = "Surge switched off. Future use returns to normal."
    else:
        setmeta(c, "surge", s.med)
        c.execute("update usage set qty=round(qty*1.6,2) where med=? and day>?", (s.med, day - 3))
        log(c, f"Demand surge applied to {s.med}: +60% use across the network"); msg = "Demand for this medicine is up 60% across the network, starting with the last 3 days."
    c.commit(); c.close()
    return dict(ok=True, message=msg)


@app.post("/api/reset")
def reset():
    seed(); return dict(ok=True, message="Data reset to the starting scenario.")


@app.get("/")
def index(): return FileResponse(FRONT / "index.html")


if (FRONT / "assets").exists():
    app.mount("/assets", StaticFiles(directory=FRONT / "assets"), name="assets")
