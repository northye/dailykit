# -*- coding: utf-8 -*-
"""日历（备注/日记）与分级表的数据存取。文件写入使用原子替换。"""
import json
import os
import re
import threading
import time
import uuid

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "data")
CAL_FILE = os.path.join(DATA, "calendar.json")
TIER_FILE = os.path.join(DATA, "tiers.json")
TIER_IMG = os.path.join(DATA, "tiers")

_lock = threading.RLock()

DEFAULT_TIERS = [
    {"id": "ss", "name": "SS", "color": "#ff5d8f"},
    {"id": "s", "name": "S", "color": "#ff8a3d"},
    {"id": "a", "name": "A", "color": "#ffd166"},
    {"id": "b", "name": "B", "color": "#5ee08a"},
    {"id": "c", "name": "C", "color": "#4fc3f7"},
    {"id": "d", "name": "D", "color": "#9aa4b8"},
]
IMG_EXT = {".png", ".jpg", ".jpeg", ".gif", ".webp", ".bmp", ".avif"}


def _ensure():
    os.makedirs(DATA, exist_ok=True)


def _read(path, default):
    try:
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return default


def _write(path, obj):
    _ensure()
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, indent=1)
    os.replace(tmp, path)


# ---------------------------------------------------------------- 日历
def cal_all():
    with _lock:
        db = _read(CAL_FILE, {})
        if not isinstance(db, dict):
            db = {}
        days = db.get("days")
        if not isinstance(days, dict):
            days = {}
        return {"days": days}


def cal_day(date):
    return cal_all()["days"].get(date) or {}


def cal_set(date, fields):
    with _lock:
        db = cal_all()
        cur = dict(db["days"].get(date) or {})
        for k in ("note", "diary", "remind", "mood"):
            if k in fields:
                v = fields[k]
                if k == "remind":
                    cur["remind"] = bool(v)
                elif k == "mood":
                    try:
                        cur["mood"] = max(0, min(10, int(v)))
                    except (TypeError, ValueError):
                        cur.pop("mood", None)
                else:
                    v = (v or "").strip()
                    if v:
                        cur[k] = v
                    else:
                        cur.pop(k, None)
        cur["at"] = time.time()
        if cur.get("note") or cur.get("diary") or cur.get("remind") or cur.get("mood") is not None:
            db["days"][date] = cur
        else:
            db["days"].pop(date, None)
        _write(CAL_FILE, db)
        return db["days"].get(date) or {}


def cal_month(year, month):
    out = {}
    prefix = "%04d-%02d-" % (year, month)
    for k, v in cal_all()["days"].items():
        if k.startswith(prefix) and (v.get("note") or v.get("remind") or v.get("mood") is not None):
            out[k] = {"note": v.get("note", ""), "remind": bool(v.get("remind")),
                      "mood": v.get("mood")}
    return out


# ---------------------------------------------------------------- 分级表
# ---------------------------------------------------------------- 每年固定日期
REPEAT_FILE = os.path.join(DATA, "repeat.json")


def recur_all():
    with _lock:
        db = _read(REPEAT_FILE, {"items": []})
        if not isinstance(db, dict) or not isinstance(db.get("items"), list):
            db = {"items": []}
        return db


def recur_save(item):
    with _lock:
        db = recur_all()
        items = db["items"]
        rid = item.get("id") or ("r" + uuid.uuid4().hex[:8])
        obj = {
            "id": rid,
            "title": str(item.get("title") or "纪念日")[:40],
            "type": "lunar" if item.get("type") == "lunar" else "solar",
            "month": max(1, min(12, int(item.get("month") or 1))),
            "day": max(1, min(31, int(item.get("day") or 1))),
            "leap": bool(item.get("leap")),
            "color": item.get("color") or "#ff5d8f",
            "note": str(item.get("note") or "")[:200],
        }
        cur = None
        for it in items:
            if it.get("id") == rid:
                cur = it
                break
        if cur is None:
            items.append(obj)
        else:
            cur.update(obj)
        db["items"] = items
        _write(REPEAT_FILE, db)
        return obj


def recur_delete(rid):
    with _lock:
        db = recur_all()
        db["items"] = [it for it in db["items"] if it.get("id") != rid]
        _write(REPEAT_FILE, db)
        return True


def _lunar_to_solar(year, month, day, leap=False):
    """农历 -> 公历。找不到（比如该月只有 29 天却写 30）就往前退一天。"""
    import datetime
    from . import lunar as lun

    def scan(m, d, lp):
        try:
            start = lun._new_year(year)
            nxt = lun._new_year(year + 1)
        except Exception:
            return None
        if not start or not nxt:
            return None
        cur = start
        while cur < nxt:
            info = lun.lunar_of(cur)
            if info and info.get("lmonth") == m and info.get("lday") == d and bool(info.get("leap")) == lp:
                return cur
            cur += datetime.timedelta(days=1)
        return None

    got = scan(month, day, leap)
    if got is None and day == 30:
        got = scan(month, 29, leap)
    if got is None and leap:
        got = scan(month, day, False)
    return got


def recur_year(year):
    """给定公历年，算出每个固定日期在这一年的具体日子。"""
    import datetime
    from . import lunar as lun
    out = []
    for it in recur_all()["items"]:
        date = None
        label = ""
        if it.get("type") == "lunar":
            d = _lunar_to_solar(year, it["month"], it["day"], it.get("leap"))
            if d:
                date = d.strftime("%Y-%m-%d")
            label = "农历" + lun.month_name(it["month"], it.get("leap")) + lun.day_name(it["day"])
        else:
            m, dd = it["month"], it["day"]
            try:
                date = datetime.date(int(year), m, dd).strftime("%Y-%m-%d")
            except ValueError:
                try:
                    date = datetime.date(int(year), m, 28).strftime("%Y-%m-%d")
                except ValueError:
                    date = None
            label = "%d 月 %d 日" % (m, dd)
        if date:
            out.append(dict(it, date=date, label=label))
    out.sort(key=lambda x: x["date"])
    return out


def tiers_get():
    with _lock:
        db = _read(TIER_FILE, None)
        if not isinstance(db, dict) or not db.get("tiers"):
            db = {"tiers": [dict(t, items=[]) for t in DEFAULT_TIERS]}
            _write(TIER_FILE, db)
        return db


def tiers_save(tiers):
    with _lock:
        if not tiers:
            return tiers_get()
        clean = []
        for t in tiers or []:
            if not isinstance(t, dict):
                continue
            items = []
            for it in t.get("items") or []:
                if not isinstance(it, dict):
                    continue
                img = it.get("img") or ""
                items.append({
                    "id": it.get("id") or uuid.uuid4().hex[:10],
                    "title": str(it.get("title") or "")[:120],
                    "img": img,
                })
            clean.append({
                "id": t.get("id") or uuid.uuid4().hex[:8],
                "name": str(t.get("name") or "新分级")[:16],
                "color": t.get("color") or "#7c8cff",
                "items": items,
            })
        db = {"tiers": clean, "at": time.time()}
        _write(TIER_FILE, db)
        return db


def import_image(src):
    """把本地图片复制进 data/tiers 并返回新路径。"""
    import shutil
    ext = os.path.splitext(src or "")[1].lower()
    if ext not in IMG_EXT:
        raise ValueError("不支持的图片格式: %s" % (ext or "未知"))
    if not os.path.isfile(src):
        raise ValueError("文件不存在")
    os.makedirs(TIER_IMG, exist_ok=True)
    name = "%s_%s%s" % (time.strftime("%Y%m%d"), uuid.uuid4().hex[:8], ext)
    dest = os.path.join(TIER_IMG, name)
    shutil.copyfile(src, dest)
    return dest


VIDEO_ASSET = {".mp4", ".mkv", ".mov", ".avi", ".webm", ".flv", ".m4v", ".ts", ".wmv"}
AUDIO_ASSET = {".mp3", ".wav", ".m4a", ".aac", ".flac", ".ogg", ".opus"}
FONT_ASSET = {".ttf", ".otf", ".woff", ".woff2"}

ASSET_DIRS = {
    "tier": ("tiers", IMG_EXT),
    "pet": ("assets/pet", IMG_EXT | {".mp4", ".webm"}),
    "cursor": ("assets/cursor", IMG_EXT | {".cur", ".ani", ".svg"}),
    "avatar": ("assets/avatar", IMG_EXT),
    "fx": ("assets/fx", IMG_EXT),
    "bg": ("assets/bg", IMG_EXT | VIDEO_ASSET),
    "audio": ("assets/audio", AUDIO_ASSET),
    "font": ("assets/font", FONT_ASSET),
    "video": ("assets/video", VIDEO_ASSET),
    "drop": ("assets/drop", IMG_EXT | VIDEO_ASSET | AUDIO_ASSET | FONT_ASSET),
}


def asset_target(kind, filename):
    sub, exts = ASSET_DIRS.get(kind, ("assets/drop", IMG_EXT))
    ext = os.path.splitext(filename or "")[1].lower()
    if ext not in exts:
        raise ValueError("不支持的文件类型：%s" % (ext or "未知"))
    folder = os.path.join(DATA, sub.replace("/", os.sep))
    os.makedirs(folder, exist_ok=True)
    name = "%s_%s%s" % (time.strftime("%Y%m%d"), uuid.uuid4().hex[:8], ext)
    return os.path.join(folder, name)


def save_asset(raw, filename, kind="tier"):
    path = asset_target(kind, filename or "image.png")
    with open(path, "wb") as f:
        f.write(raw)
    return path


def import_asset(src, kind="tier"):
    import shutil
    sub, exts = ASSET_DIRS.get(kind, ("assets", IMG_EXT))
    ext = os.path.splitext(src or "")[1].lower()
    if ext not in exts:
        raise ValueError("不支持的格式: %s" % (ext or "未知"))
    if not os.path.isfile(src):
        raise ValueError("文件不存在")
    folder = os.path.join(DATA, sub.replace("/", os.sep))
    os.makedirs(folder, exist_ok=True)
    dest = os.path.join(folder, "%s_%s%s" % (time.strftime("%Y%m%d"), uuid.uuid4().hex[:8], ext))
    shutil.copyfile(src, dest)
    return dest


def save_image(raw, filename):
    return save_asset(raw, filename, "tier")