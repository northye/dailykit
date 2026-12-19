# -*- coding: utf-8 -*-
"""阴阳合历：公历 <-> 农历、节气、节日、生肖。

数据来自 lunar-javascript 1.7.7（覆盖 1901-2100 农历年，1900-2100 节气）。
"""
import datetime
import json
import os

_HERE = os.path.dirname(os.path.abspath(__file__))
_DATA = None

MONTH_CN = ["正", "二", "三", "四", "五", "六", "七", "八", "九", "十", "冬", "腊"]
_NUM = "一二三四五六七八九十"
JIEQI = ["小寒", "大寒", "立春", "雨水", "惊蛰", "春分", "清明", "谷雨", "立夏", "小满", "芒种", "夏至",
         "小暑", "大暑", "立秋", "处暑", "白露", "秋分", "寒露", "霜降", "立冬", "小雪", "大雪", "冬至"]
WEEK_CN = ["一", "二", "三", "四", "五", "六", "日"]
ZODIAC = ["鼠", "牛", "虎", "兔", "龙", "蛇", "马", "羊", "猴", "鸡", "狗", "猪"]
GAN = "甲乙丙丁戊己庚辛壬癸"
ZHI = "子丑寅卯辰巳午未申酉戌亥"

SOLAR_FEST = {
    (1, 1): "元旦", (2, 14): "情人节", (3, 8): "妇女节", (3, 12): "植树节", (4, 1): "愚人节",
    (5, 1): "劳动节", (5, 4): "青年节", (6, 1): "儿童节", (7, 1): "建党节", (8, 1): "建军节",
    (9, 10): "教师节", (10, 1): "国庆节", (12, 24): "平安夜", (12, 25): "圣诞节",
}
LUNAR_FEST = {
    (1, 1): "春节", (1, 15): "元宵节", (2, 2): "龙抬头", (5, 5): "端午节",
    (7, 7): "七夕", (7, 15): "中元节", (8, 15): "中秋节", (9, 9): "重阳节",
    (12, 8): "腊八节", (12, 23): "小年",
}


def _load():
    global _DATA
    if _DATA is None:
        with open(os.path.join(_HERE, "lunar.json"), "r", encoding="utf-8") as f:
            raw = json.load(f)
        _DATA = {
            "years": {int(r["y"]): r for r in raw["years"]},
            "jieqi": {int(k): v for k, v in raw["jieqi"].items()},
        }
    return _DATA


def _new_year(ly):
    d = _load()["years"].get(ly)
    if not d:
        return None
    y, m, dd = [int(x) for x in d["ny"].split("-")]
    return datetime.date(y, m, dd)


def day_name(day):
    if day == 10:
        return "初十"
    if day < 10:
        return "初" + _NUM[day - 1]
    if day == 20:
        return "二十"
    if day < 20:
        return "十" + _NUM[day - 11]
    if day == 30:
        return "三十"
    return "廿" + _NUM[day - 21]


def month_name(month, leap=False):
    return ("闰" if leap else "") + MONTH_CN[month - 1] + "月"


def lunar_of(d):
    """公历 date -> 农历信息 dict。"""
    y = d.year
    ly = y
    start = _new_year(ly)
    if start is None or d < start:
        ly = y - 1
        start = _new_year(ly)
    if start is None or d < start:
        ly = y - 2
        start = _new_year(ly)
    rec = _load()["years"].get(ly)
    if not rec or not start:
        return {"ok": False}
    leap = int(rec["leap"])
    lens = rec["len"]
    order = []
    for m in range(1, 13):
        order.append((m, False))
        if leap == m:
            order.append((m, True))
    offset = (d - start).days
    idx = 0
    while idx < len(lens) and offset >= lens[idx]:
        offset -= lens[idx]
        idx += 1
    if idx >= len(order):
        idx = len(order) - 1
        offset = lens[idx] - 1
    month, is_leap = order[idx]
    mname = month_name(month, is_leap)
    return {
        "ok": True,
        "lyear": ly,
        "lmonth": month,
        "lday": offset + 1,
        "leap": is_leap,
        "monthName": mname,
        "dayName": day_name(offset + 1),
        "text": mname + day_name(offset + 1),
        "zodiac": ZODIAC[(ly - 4) % 12],
        "ganzhi": GAN[(ly - 4) % 10] + ZHI[(ly - 4) % 12],
    }


def jieqi_of(d):
    arr = _load()["jieqi"].get(d.year)
    if not arr:
        return ""
    i0 = (d.month - 1) * 2
    if arr[i0] == d.day:
        return JIEQI[i0]
    if arr[i0 + 1] == d.day:
        return JIEQI[i0 + 1]
    return ""


def festivals_of(d, lunar=None):
    """返回当天的节日列表。"""
    out = []
    lunar = lunar or lunar_of(d)
    if (d.month, d.day) in SOLAR_FEST:
        out.append(SOLAR_FEST[(d.month, d.day)])
    if lunar.get("ok") and not lunar.get("leap"):
        key = (lunar["lmonth"], lunar["lday"])
        if key in LUNAR_FEST:
            out.append(LUNAR_FEST[key])
        # 除夕：腊月最后一天
        if lunar["lmonth"] == 12:
            rec = _load()["years"].get(lunar["lyear"])
            if rec and lunar["lday"] == rec["len"][-1]:
                out.append("除夕")
    jq = jieqi_of(d)
    if jq in ("清明", "冬至"):
        out.append(jq)
    wd = d.isoweekday()
    if d.month == 5 and wd == 7 and 8 <= d.day <= 14:
        out.append("母亲节")
    if d.month == 6 and wd == 7 and 15 <= d.day <= 21:
        out.append("父亲节")
    if d.month == 11 and wd == 4 and 22 <= d.day <= 28:
        out.append("感恩节")
    return out


def label_for(d):
    """格子里显示的小字：优先节日，其次节气，其次农历日。"""
    lunar = lunar_of(d)
    fest = festivals_of(d, lunar)
    jq = jieqi_of(d)
    if fest:
        return fest[0]
    if jq:
        return jq
    if lunar.get("ok"):
        if lunar["lday"] == 1:
            return lunar["monthName"]
        return lunar["dayName"]
    return ""


def day_info(d):
    lunar = lunar_of(d)
    jq = jieqi_of(d)
    fest = festivals_of(d, lunar)
    return {
        "date": d.isoformat(),
        "year": d.year,
        "month": d.month,
        "day": d.day,
        "week": d.isoweekday(),
        "weekName": "星期" + WEEK_CN[d.isoweekday() - 1],
        "lunar": lunar,
        "lunarText": (lunar.get("monthName", "") + lunar.get("dayName", "")) if lunar.get("ok") else "",
        "jieqi": jq,
        "festivals": fest,
        "label": label_for(d),
        "isToday": d == datetime.date.today(),
    }


def month_grid(year, month, start_weekday=0):
    """返回 6x7 的日期信息（周日开头）。"""
    first = datetime.date(year, month, 1)
    # start_weekday=0 表示周日开头；isoweekday: 周一=1..周日=7
    lead = (first.isoweekday()) % 7
    start = first - datetime.timedelta(days=lead)
    cells = []
    for i in range(42):
        d = start + datetime.timedelta(days=i)
        info = day_info(d)
        info["inMonth"] = (d.month == month and d.year == year)
        cells.append(info)
    return cells


def year_title(year, month):
    first = datetime.date(year, month, 15)
    lunar = lunar_of(first)
    if not lunar.get("ok"):
        return ""
    return "%s%s年" % (lunar["ganzhi"], lunar["zodiac"])
