# -*- coding: utf-8 -*-
"""工程文件：视频时间轴工程、图表草稿等，统一存到 data/projects/*.json。"""
import json
import os
import threading
import time
import uuid

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "data")
PROJ = os.path.join(DATA, "projects")
_lock = threading.RLock()


def _ensure():
    os.makedirs(PROJ, exist_ok=True)


def _path(pid):
    return os.path.join(PROJ, (pid or "").replace("/", "_") + ".json")


def list_projects(kind=None):
    _ensure()
    out = []
    for name in os.listdir(PROJ):
        if not name.endswith(".json"):
            continue
        try:
            with open(os.path.join(PROJ, name), "r", encoding="utf-8") as f:
                doc = json.load(f)
        except Exception:
            continue
        if kind and doc.get("kind") != kind:
            continue
        out.append({
            "id": doc.get("id"), "name": doc.get("name"), "kind": doc.get("kind"),
            "updatedAt": doc.get("updatedAt"), "summary": doc.get("summary", ""),
            "group": doc.get("group", ""),
        })
    out.sort(key=lambda x: x.get("updatedAt") or 0, reverse=True)
    return out


def delete_many(ids):
    n = 0
    with _lock:
        for pid in ids or []:
            try:
                os.remove(_path(pid))
                n += 1
            except OSError:
                pass
    return n


def set_group(ids, group):
    n = 0
    with _lock:
        for pid in ids or []:
            p = _path(pid)
            if not os.path.exists(p):
                continue
            try:
                with open(p, "r", encoding="utf-8") as f:
                    doc = json.load(f)
                doc["group"] = str(group or "")[:40]
                doc["updatedAt"] = time.time()
                with open(p + ".tmp", "w", encoding="utf-8") as f:
                    json.dump(doc, f, ensure_ascii=False)
                os.replace(p + ".tmp", p)
                n += 1
            except Exception:
                pass
    return n


def groups(kind=None):
    out = sorted({p.get("group") for p in list_projects(kind) if p.get("group")})
    return out


def save_project(doc):
    _ensure()
    with _lock:
        pid = doc.get("id") or uuid.uuid4().hex[:10]
        cur = {}
        if os.path.exists(_path(pid)):
            try:
                with open(_path(pid), "r", encoding="utf-8") as f:
                    cur = json.load(f)
            except Exception:
                cur = {}
        cur.update({
            "id": pid,
            "name": (doc.get("name") or "未命名工程")[:60],
            "kind": doc.get("kind") or "video",
            "data": doc.get("data") if doc.get("data") is not None else cur.get("data"),
            "summary": (doc.get("summary") or "")[:200],
            "group": (doc.get("group") if doc.get("group") is not None else cur.get("group", "")),
            "updatedAt": time.time(),
            "createdAt": cur.get("createdAt") or time.time(),
        })
        tmp = _path(pid) + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(cur, f, ensure_ascii=False)
        os.replace(tmp, _path(pid))
        return {"id": pid, "name": cur["name"], "kind": cur["kind"], "updatedAt": cur["updatedAt"]}


def load_project(pid):
    try:
        with open(_path(pid), "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return None


def delete_project(pid):
    try:
        os.remove(_path(pid))
        return True
    except OSError:
        return False
