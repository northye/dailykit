# -*- coding: utf-8 -*-
import json, os, time, urllib.request, urllib.parse, sys

BASE = "http://127.0.0.1:8765"
ROOT = r"C:\Users\Administrator\Documents\deepseek-harness\default-workspace\DailyKit"
TMP = os.path.join(ROOT, "data", "test")

def call(path, data=None):
    url = BASE + path
    body = json.dumps(data).encode("utf-8") if data is not None else None
    req = urllib.request.Request(url, data=body, headers={"Content-Type": "application/json"} if body else {})
    with urllib.request.urlopen(req, timeout=180) as r:
        raw = r.read()
        ct = r.headers.get("Content-Type","")
        return json.loads(raw) if "json" in ct else (r.status, len(raw), ct)

ok = True
def check(name, cond, extra=""):
    global ok
    print(("PASS " if cond else "FAIL ") + name + (" :: " + str(extra) if extra else ""))
    if not cond: ok = False

h = call("/api/health")
check("health", h.get("ok") and h.get("ffmpeg"), h.get("ffmpegVersion","")[:60])
st = call("/api/state")
check("state", "ui" in st and "chains" in st)

fs = call("/api/fs/list?path=" + urllib.parse.quote(TMP) + "&filter=video")
names = [f["name"] for f in fs["files"]]
check("fs list video filter", set(names) == {"a.mp4","b.mp4","noaudio.mp4"}, names)

info = call("/api/probe?path=" + urllib.parse.quote(os.path.join(TMP,"a.mp4")))
check("probe a", info["hasAudio"] and info["video"]["width"]==1280 and abs(info["duration"]-6)<0.2, (info["duration"], info["video"]))

try:
    s, n, ct = call("/api/thumb?path=" + urllib.parse.quote(os.path.join(TMP,"a.mp4")) + "&t=1.5&w=320")
    check("thumb", s==200 and n>1000 and "image" in ct, (s,n,ct))
except Exception as e:
    check("thumb", False, e)

def wait_job(jid, timeout=240):
    t0=time.time()
    while time.time()-t0 < timeout:
        js = call("/api/jobs")["jobs"]
        j = [x for x in js if x["id"]==jid][0]
        if j["status"] in ("done","error","cancelled"):
            return j
        time.sleep(0.5)
    return j

def run(kind, params, label):
    j = call("/api/jobs", {"type": kind, "params": params})
    res = wait_job(j["id"])
    check(label, res["status"]=="done", res.get("error","")[:300] or res["outputs"])
    for o in res.get("outputs", []):
        p = call("/api/probe?path=" + urllib.parse.quote(o))
        print("   ->", os.path.basename(o), "%.2fs" % p["duration"], "audio" if p["hasAudio"] else "noaudio", p["video"]["width"] if p["video"] else "-")
    return res

out = os.path.join(ROOT, "data", "test", "out")
os.makedirs(out, exist_ok=True)

r1 = run("volume", {"input": os.path.join(TMP,"a.mp4"), "gainDb": -6, "mode":"gain", "format":"auto", "outDir": out}, "volume gain")
if r1["status"]=="done" and r1["outputs"]:
    p = call("/api/probe?path=" + urllib.parse.quote(r1["outputs"][0]))
    check("volume keeps duration", abs(p["duration"]-6)<0.3, p["duration"])

run("volume", {"input": os.path.join(TMP,"a.mp4"), "mode":"normalize", "outDir": out}, "volume normalize")
run("volume", {"input": os.path.join(TMP,"a.mp4"), "mode":"mute", "outDir": out}, "volume mute")

r4 = run("split", {"input": os.path.join(TMP,"a.mp4"), "time": 2.5, "mode":"fast", "outDir": out}, "split fast")
if r4["status"]=="done":
    ps = [call("/api/probe?path=" + urllib.parse.quote(o))["duration"] for o in r4["outputs"]]
    check("split fast durations", abs(ps[0]-2.5)<0.6 and abs(ps[1]-3.5)<0.9, ps)

r5 = run("split", {"input": os.path.join(TMP,"a.mp4"), "time": 2.5, "mode":"accurate", "outDir": out}, "split accurate")
if r5["status"]=="done":
    ps = [call("/api/probe?path=" + urllib.parse.quote(o))["duration"] for o in r5["outputs"]]
    check("split accurate durations", abs(ps[0]-2.5)<0.2 and abs(ps[1]-3.5)<0.2, ps)

r6 = run("insert", {"input": os.path.join(TMP,"a.mp4"), "insert": os.path.join(TMP,"b.mp4"), "time": 2.0, "outDir": out}, "insert")
if r6["status"]=="done" and r6["outputs"]:
    p = call("/api/probe?path=" + urllib.parse.quote(r6["outputs"][0]))
    check("insert duration ~9s", abs(p["duration"]-9)<0.6, p["duration"])
    check("insert res follows A", p["video"]["width"]==1280, p["video"])

r7 = run("insert", {"input": os.path.join(TMP,"a.mp4"), "insert": os.path.join(TMP,"noaudio.mp4"), "time": 3.0, "outDir": out}, "insert silent clip")
if r7["status"]=="done" and r7["outputs"]:
    p = call("/api/probe?path=" + urllib.parse.quote(r7["outputs"][0]))
    check("insert-with-silence duration", abs(p["duration"]-8)<0.8, p["duration"])
    check("insert-with-silence has audio", p["hasAudio"], p["hasAudio"])

run("insert", {"input": os.path.join(TMP,"a.mp4"), "insert": os.path.join(TMP,"b.mp4"), "time": 0.0, "outDir": out}, "insert at 0")
run("frame", {"input": os.path.join(TMP,"a.mp4"), "time": 3.3, "outDir": out}, "export frame")

j10 = call("/api/jobs", {"type":"volume","params":{"input": os.path.join(TMP,"noaudio.mp4"), "gainDb": 3, "outDir": out}})
r10 = wait_job(j10["id"], 60)
check("no-audio returns error", r10["status"]=="error", (r10.get("error") or "")[:80])

call("/api/ui", {"theme":"paper","accent":"#00c2ff"})
st = call("/api/state")
check("ui persist", st["ui"]["theme"]=="paper" and st["ui"]["accent"]=="#00c2ff")
call("/api/ui", {"theme":"midnight","accent":"#7c8cff"})
call("/api/notes", {"text":"hello"})
check("notes persist", call("/api/state")["notes"]=="hello")
call("/api/chains", {"chains":[{"id":"c1","name":"t","icon":"x","steps":[{"type":"url","target":"https://example.com","delay":0}]}]})
check("chains persist", len(call("/api/state")["chains"])==1)
call("/api/chains", {"chains":[]})

print("RESULT", "ALL OK" if ok else "SOME FAILED")
