# -*- coding: utf-8 -*-
"""配置持久化：设置、启动链、便签、最近记录。"""
import copy
import json
import os
import threading
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "data")
CONFIG = os.path.join(DATA, "config.json")

HOME = os.path.expanduser("~")
VIDEOS = os.path.join(HOME, "Videos")
DEFAULT_OUT = os.path.join(VIDEOS if os.path.isdir(VIDEOS) else HOME, "DailyKit")


def _defaults():
    return {
        "ui": {
            "theme": "midnight",
            "accent": "#7c8cff",
            "radius": 16,
            "density": "normal",
            "fontScale": 1.0,
            "nav": "side",
            "glass": True,
            "aurora": True,
            "motion": True,
            "bgImage": "",
            "customCss": "",
            "wallpaperDim": 0.55,
        },
        "paths": {
            "outDir": DEFAULT_OUT,
            "lastVideoDir": "",
            "lastInsertDir": "",
            "lastImgDir": "",
        },
        "chains": [],
        "notes": "",
        "recent": {"videos": []},
        "meta": {"version": 1, "createdAt": time.time()},
    }


_lock = threading.RLock()
_cache = None


def _merge(base, over):
    if isinstance(base, dict) and isinstance(over, dict):
        out = copy.deepcopy(base)
        for k, v in over.items():
            out[k] = _merge(base[k], v) if k in base else v
        return out
    return over


def _ensure():
    if not os.path.isdir(DATA):
        os.makedirs(DATA, exist_ok=True)


def load():
    global _cache
    with _lock:
        _ensure()
        if _cache is not None:
            return _cache
        cfg = _defaults()
        if os.path.exists(CONFIG):
            try:
                with open(CONFIG, "r", encoding="utf-8") as f:
                    disk = json.load(f)
                cfg = _merge(cfg, disk)
            except Exception:
                pass
        _cache = cfg
        return cfg


def save(cfg=None):
    global _cache
    with _lock:
        if cfg is not None:
            _cache = cfg
        _ensure()
        data = json.dumps(_cache, ensure_ascii=False, indent=2)
        tmp = CONFIG + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            f.write(data)
        os.replace(tmp, CONFIG)
        return _cache


def patch(top, values):
    """浅合并某个顶层键。"""
    with _lock:
        cfg = load()
        cur = cfg.get(top)
        if isinstance(cur, dict) and isinstance(values, dict):
            cur.update(values)
        else:
            cfg[top] = values
        save()
        return cfg


def default_out_dir():
    cfg = load()
    d = (cfg.get("paths") or {}).get("outDir") or DEFAULT_OUT
    try:
        os.makedirs(d, exist_ok=True)
    except OSError:
        d = DEFAULT_OUT
        try:
            os.makedirs(d, exist_ok=True)
        except OSError:
            d = HOME
    return d


def add_recent_video(path):
    with _lock:
        cfg = load()
        lst = cfg.setdefault("recent", {}).setdefault("videos", [])
        lst = [x for x in lst if x.get("path") != path]
        lst.insert(0, {"path": path, "at": time.time()})
        cfg["recent"]["videos"] = lst[:12]
        save()
