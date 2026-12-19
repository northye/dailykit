# -*- coding: utf-8 -*-
"""启动链：按顺序拉起一组程序 / 文件夹 / 网址 / 命令。"""
import os
import subprocess
import time

CREATE_NO_WINDOW = 0x08000000 if os.name == "nt" else 0


def discover_apps():
    dirs = [
        os.path.join(os.environ.get("APPDATA", ""), "Microsoft", "Windows", "Start Menu", "Programs"),
        os.path.join(os.environ.get("PROGRAMDATA", ""), "Microsoft", "Windows", "Start Menu", "Programs"),
        os.path.join(os.environ.get("USERPROFILE", ""), "Desktop"),
        os.path.join(os.environ.get("PUBLIC", ""), "Desktop"),
    ]
    found = []
    for d in dirs:
        if not d or not os.path.isdir(d):
            continue
        try:
            for root, _dirs, files in os.walk(d):
                for f in files:
                    if f.lower().endswith(".lnk"):
                        found.append({"name": os.path.splitext(f)[0], "path": os.path.join(root, f)})
        except OSError:
            continue
    seen, out = set(), []
    for a in found:
        if a["name"] in seen:
            continue
        seen.add(a["name"])
        out.append(a)
    out.sort(key=lambda x: x["name"].lower())
    return out[:800]


def launch_step(step, log):
    t = (step.get("type") or "app").lower()
    target = (step.get("target") or "").strip()
    if not target:
        log("跳过空步骤")
        return
    args = (step.get("args") or "").strip()
    cwd = (step.get("cwd") or "").strip() or None
    if t == "cmd":
        log("执行命令: %s" % target)
        subprocess.Popen(target, shell=True, cwd=cwd, creationflags=CREATE_NO_WINDOW)
        return
    if t == "url":
        os.startfile(target)
        log("打开网址: %s" % target)
        return
    if not os.path.exists(target):
        raise FileNotFoundError("路径不存在: %s" % target)
    if t == "folder":
        os.startfile(target)
        log("打开文件夹: %s" % target)
        return
    if target.lower().endswith(".lnk") or not args:
        os.startfile(target)
        log("启动: %s" % os.path.basename(target))
        return
    cmd = [target] + args.split()
    subprocess.Popen(cmd, cwd=cwd or os.path.dirname(target), creationflags=CREATE_NO_WINDOW)
    log("启动: %s %s" % (os.path.basename(target), args))


def run_chain(chain, log):
    steps = chain.get("steps") or []
    log("开始运行「%s」，共 %d 步" % (chain.get("name") or "未命名", len(steps)))
    for i, step in enumerate(steps, 1):
        try:
            delay = float(step.get("delay") or 0)
        except Exception:
            delay = 0
        if delay > 0:
            log("第 %d 步：等待 %.1fs" % (i, delay))
            end = time.time() + delay
            while time.time() < end:
                time.sleep(0.1)
        try:
            launch_step(step, log)
        except Exception as e:
            log("第 %d 步失败: %s" % (i, e))
    log("「%s」执行完毕" % (chain.get("name") or "未命名"))
