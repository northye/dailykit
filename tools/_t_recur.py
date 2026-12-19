# -*- coding: utf-8 -*-
import sys, json
sys.path.insert(0, r"C:\Users\Administrator\Documents\deepseek-harness\default-workspace\DailyKit")
from core import daybook
print("solar 03-15 2027:", [x for x in daybook.recur_year.__doc__ and [] ] or "")
e1 = daybook.recur_save({"title": "妈妈生日", "type": "lunar", "month": 8, "day": 15})
e2 = daybook.recur_save({"title": "结婚纪念", "type": "solar", "month": 5, "day": 20})
e3 = daybook.recur_save({"title": "闰月测试", "type": "lunar", "month": 6, "day": 1, "leap": True})
for y in (2026, 2027, 2028):
    rows = daybook.recur_year(y)
    print(y, "->", [(r["title"], r["date"], r["label"]) for r in rows])
