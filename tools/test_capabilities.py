# -*- coding: utf-8 -*-
"""能力目录自检：python tools/test_capabilities.py"""
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

from core import capabilities, desktop  # noqa: E402


def main():
    cat = capabilities.catalog()
    groups = cat["groups"]
    caps = cat["caps"]
    group_ids = [g["id"] for g in groups]
    assert len(group_ids) == len(set(group_ids)), "重复的组 ID"
    ids = [c["id"] for c in caps]
    assert len(ids) == len(set(ids)), "重复的能力 ID"
    types = ["dkx_" + "".join(ch if (ch.isalnum() or ch == "_") else "_" for ch in c["id"])
             for c in caps]
    assert len(types) == len(set(types)), "积木类型重名"
    for c in caps:
        assert c["group"] in group_ids, "未知组: %s" % c["id"]
        assert c["kind"] in ("api", "sys"), "未知类型: %s" % c["id"]
        assert c["result"] in ("none", "text", "json", "bool"), "未知结果: %s" % c["id"]
        names = [a["name"] for a in c["args"]]
        assert len(names) == len(set(names)), "参数重名: %s" % c["id"]
        assert all(n.replace("_", "").isalnum() for n in names), "参数名不安全: %s" % c["id"]
        if c["kind"] == "sys":
            assert c.get("cmd"), "电脑能力缺少 cmd: %s" % c["id"]
        else:
            assert c.get("method") in ("GET", "POST"), "接口方法不合法: %s" % c["id"]
            assert str(c.get("path") or "").startswith("/api/"), "接口路径不合法: %s" % c["id"]
    sys_caps = [c for c in caps if c["kind"] == "sys"]
    missing = sorted(set(desktop._HANDLERS) - set(c["cmd"] for c in sys_caps))
    extra = sorted(set(c["cmd"] for c in sys_caps) - set(desktop._HANDLERS))
    assert not missing, "电脑命令未覆盖: %s" % missing
    assert not extra, "电脑命令不存在: %s" % extra
    # 二进制上传 / 下载、通用入口和自用扩展不做同步积木
    src = open(os.path.join(ROOT, "app.py"), encoding="utf-8").read()
    routes = set(re.findall(r'path == "(/api/[^"]+)"', src))
    cap_paths = set(c.get("path") for c in caps if c["kind"] == "api")
    skip = {
        "/api/backup/export", "/api/backup/import", "/api/blocks/catalog",
        "/api/blocks/sys", "/api/media", "/api/plugins/install", "/api/thumb",
        "/api/upload", "/api/updates/scan", "/api/updates/inbox",
    }
    route_missing = sorted(routes - cap_paths - skip)
    assert not route_missing, "接口未封装: %s" % route_missing
    json.dumps(cat, ensure_ascii=False)
    print("CAPS_OK groups=%d caps=%d sys=%d routes=%d" % (len(groups), len(caps), len(sys_caps), len(routes)))


if __name__ == "__main__":
    main()
