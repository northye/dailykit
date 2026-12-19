# -*- coding: utf-8 -*-
import json, urllib.request
ROOT = r"C:\Users\Administrator\Documents\deepseek-harness\default-workspace\DailyKit"
port = json.loads(open(ROOT + r"\data\server.json", encoding="utf-8").read())["port"]
for body in [
    {"title": "妈妈生日", "type": "lunar", "month": 8, "day": 15, "color": "#ff5d8f"},
    {"title": "结婚纪念日", "type": "solar", "month": 11, "day": 25, "color": "#7c8cff"},
    {"title": "爸爸生日", "type": "solar", "month": 11, "day": 12, "color": "#5ee08a"},
]:
    req = urllib.request.Request("http://127.0.0.1:%d/api/calendar/recur" % port,
                                data=json.dumps(body, ensure_ascii=False).encode("utf-8"),
                                headers={"Content-Type": "application/json"})
    print(urllib.request.urlopen(req, timeout=10).read().decode("utf-8")[:80])
d = json.loads(urllib.request.urlopen("http://127.0.0.1:%d/api/calendar/recur?year=2026" % port, timeout=10).read())
print("count:", len(d["items"]))
