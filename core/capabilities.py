# -*- coding: utf-8 -*-
"""积木能力目录：把后端 JSON 接口和电脑命令整理成前端可生成的块描述。

前端只读取这个目录来生成「新积木」；旧的积木定义仍保留，用于打开旧工程。
目录里不含二进制上传/下载接口（它们不适合用同步 JSON 块调用）。
"""

GROUPS = [
    {"id": "pc.start", "name": "电脑·启动", "colour": "#FF5D8F"},
    {"id": "pc.mouse", "name": "电脑·鼠标", "colour": "#FF5D8F"},
    {"id": "pc.key", "name": "电脑·键盘", "colour": "#FF5D8F"},
    {"id": "pc.window", "name": "电脑·窗口", "colour": "#FF5D8F"},
    {"id": "pc.screen", "name": "电脑·屏幕", "colour": "#FF5D8F"},
    {"id": "pc.file", "name": "电脑·文件", "colour": "#FF5D8F"},
    {"id": "pc.system", "name": "电脑·系统", "colour": "#FF5D8F"},
    {"id": "pc.net", "name": "电脑·网络", "colour": "#FF5D8F"},
    {"id": "app.core", "name": "应用·基础", "colour": "#7C8CFF"},
    {"id": "app.notes", "name": "应用·笔记", "colour": "#7C8CFF"},
    {"id": "app.calendar", "name": "应用·日历", "colour": "#7C8CFF"},
    {"id": "app.projects", "name": "应用·工程", "colour": "#7C8CFF"},
    {"id": "app.plugins", "name": "应用·插件", "colour": "#7C5CFF"},
    {"id": "app.jobs", "name": "应用·任务", "colour": "#7C8CFF"},
    {"id": "app.autoclick", "name": "应用·连点", "colour": "#7C8CFF"},
    {"id": "app.media", "name": "应用·媒体", "colour": "#7C8CFF"},
    {"id": "app.files", "name": "应用·文件浏览", "colour": "#7C8CFF"},
    {"id": "app.events", "name": "应用·触发器", "colour": "#FF8A3D"},
]


def A(name, label, typ="text", default="", where=None, options=None):
    d = {"name": name, "label": label, "type": typ, "default": default}
    if where:
        d["where"] = where
    if options:
        d["options"] = options
    return d


def C(cid, group, title, kind, args=None, result="none", danger=False,
      desc="", cmd=None, method=None, path=None, result_key="text",
      raw_body=False, fixed_body=None):
    d = {
        "id": cid, "group": group, "title": title, "kind": kind,
        "args": args or [], "result": result, "danger": bool(danger), "desc": desc,
    }
    if cmd:
        d["cmd"] = cmd
    if method:
        d["method"] = method
    if path:
        d["path"] = path
    if result_key != "text":
        d["resultKey"] = result_key
    if raw_body:
        d["rawBody"] = True
    if fixed_body:
        d["fixedBody"] = fixed_body
    return d


CAPS = [
    # ------------------------------------------------------------ 电脑·启动
    C("pc.open", "pc.start", "打开", "sys", [A("target", "目标", "text", r"C:\Windows")],
      danger=True, cmd="open", desc="用默认程序打开文件、文件夹或网址"),
    C("pc.launch", "pc.start", "启动程序", "sys", [
        A("target", "程序", "text", "notepad"),
        A("args", "参数", "text", ""),
        A("cwd", "工作目录（可空）", "text", ""),
    ], danger=True, cmd="launch", desc="像运行对话框一样启动程序"),

    # ------------------------------------------------------------ 电脑·鼠标
    C("pc.mouse_move", "pc.mouse", "鼠标移动到", "sys", [
        A("x", "x", "number", 100), A("y", "y", "number", 100),
    ], danger=True, cmd="mouse_move", desc="坐标从屏幕左上角算起"),
    C("pc.mouse_click", "pc.mouse", "鼠标点击", "sys", [
        A("mode", "方式", "select", "left", options=[
            ["左键单击", "left"], ["右键单击", "right"], ["中键单击", "middle"], ["左键双击", "double"]]),
    ], danger=True, cmd="mouse_click", desc="在鼠标当前位置点击"),
    C("pc.mouse_drag", "pc.mouse", "鼠标拖拽到", "sys", [
        A("x", "x", "number", 300), A("y", "y", "number", 300),
        A("button", "按键", "select", "left", options=[["左键", "left"], ["右键", "right"]]),
    ], danger=True, cmd="mouse_drag", desc="按住鼠标拖到目标坐标再松开"),
    C("pc.mouse_down", "pc.mouse", "按下鼠标", "sys", [
        A("button", "按键", "select", "left", options=[["左键", "left"], ["右键", "right"], ["中键", "middle"]]),
    ], danger=True, cmd="mouse_down"),
    C("pc.mouse_up", "pc.mouse", "松开鼠标", "sys", [
        A("button", "按键", "select", "left", options=[["左键", "left"], ["右键", "right"], ["中键", "middle"]]),
    ], danger=True, cmd="mouse_up"),
    C("pc.mouse_scroll", "pc.mouse", "鼠标滚轮", "sys", [
        A("amount", "格数", "number", 3),
    ], danger=True, cmd="mouse_scroll", desc="正数向上，负数向下"),

    # ------------------------------------------------------------ 电脑·键盘
    C("pc.key", "pc.key", "按键", "sys", [A("combo", "组合键", "text", "enter")],
      danger=True, cmd="key", desc="例如 ctrl+c、alt+tab、f8、enter"),
    C("pc.type", "pc.key", "输入文字", "sys", [A("text", "文字", "text", "Hello")],
      danger=True, cmd="type", desc="支持中文"),
    C("pc.key_down", "pc.key", "按下按键", "sys", [A("key", "按键", "text", "shift")],
      danger=True, cmd="key_down"),
    C("pc.key_up", "pc.key", "松开按键", "sys", [A("key", "按键", "text", "shift")],
      danger=True, cmd="key_up"),

    # ------------------------------------------------------------ 电脑·窗口
    C("pc.win_active", "pc.window", "当前窗口标题", "sys", [], result="text", cmd="win_active"),
    C("pc.win_list", "pc.window", "窗口列表", "sys", [], result="text", cmd="win_list",
      desc="每行一个可见窗口标题"),
    C("pc.win_do", "pc.window", "窗口操作", "sys", [
        A("match", "标题包含", "text", "记事本"),
        A("action", "动作", "select", "activate", options=[
            ["激活", "activate"], ["最小化", "min"], ["最大化", "max"], ["关闭", "close"]]),
    ], danger=True, cmd="win_do"),
    C("pc.win_geom", "pc.window", "窗口位置大小", "sys", [
        A("match", "标题包含", "text", ""),
    ], result="text", cmd="win_geom"),
    C("pc.win_move", "pc.window", "移动窗口", "sys", [
        A("match", "标题包含", "text", ""),
        A("x", "x", "number", 100), A("y", "y", "number", 100),
        A("w", "宽", "number", 0), A("h", "高", "number", 0),
    ], danger=True, cmd="win_move", desc="宽高为 0 表示不改变"),
    C("pc.win_top", "pc.window", "窗口置顶", "sys", [
        A("match", "标题包含", "text", "记事本"),
        A("on", "置顶", "bool", True),
    ], danger=True, cmd="win_top"),
    C("pc.win_click", "pc.window", "点击窗口", "sys", [
        A("match", "标题包含", "text", ""),
        A("x", "x", "number", 10), A("y", "y", "number", 10),
        A("button", "鼠标键", "select", "left", options=[
            ["左键", "left"], ["右键", "right"], ["中键", "middle"], ["双击", "double"]]),
        A("activate", "先激活窗口", "bool", True),
    ], danger=True, cmd="win_click"),
    C("pc.win_wait", "pc.window", "等窗口", "sys", [
        A("match", "标题包含", "text", "记事本"),
        A("mode", "模式", "select", "appear", options=[["出现", "appear"], ["消失", "gone"]]),
        A("timeout", "最多等秒", "number", 10),
    ], result="bool", result_key="found", cmd="win_wait"),
    C("pc.win_shot", "pc.window", "窗口截图", "sys", [
        A("match", "标题包含", "text", ""),
        A("path", "保存到", "text", r"%USERPROFILE%\Pictures\win.png"),
    ], danger=True, cmd="win_shot"),

    # ------------------------------------------------------------ 电脑·屏幕
    C("pc.screen_size", "pc.screen", "屏幕尺寸", "sys", [], result="json", cmd="screen_size"),
    C("pc.cursor", "pc.screen", "鼠标位置", "sys", [], result="json", cmd="cursor_pos"),
    C("pc.screenshot", "pc.screen", "屏幕截图", "sys", [
        A("path", "保存到", "text", r"%USERPROFILE%\Pictures\shot.png"),
    ], danger=True, cmd="screenshot"),
    C("pc.pixel", "pc.screen", "屏幕颜色", "sys", [
        A("x", "x", "number", 0), A("y", "y", "number", 0),
    ], result="text", cmd="pixel"),
    C("pc.find_color", "pc.screen", "区域找颜色", "sys", [
        A("x", "x", "number", 0), A("y", "y", "number", 0),
        A("w", "宽", "number", 200), A("h", "高", "number", 200),
        A("color", "颜色", "text", "#FFFFFF"), A("tolerance", "容差", "number", 8),
    ], danger=True, result="text", cmd="find_color"),
    C("pc.display", "pc.screen", "显示器信息", "sys", [], result="text", cmd="display_info"),

    # ------------------------------------------------------------ 电脑·文件
    C("pc.file_read", "pc.file", "读取文件", "sys", [A("path", "路径", "text", r"C:\Windows\win.ini")],
      danger=True, result="text", cmd="file_read"),
    C("pc.file_write", "pc.file", "写入文件", "sys", [
        A("path", "路径", "text", r"%USERPROFILE%\Desktop\note.txt"),
        A("text", "内容", "text", "Hello"),
        A("mode", "方式", "select", "w", options=[["覆盖", "w"], ["追加", "a"]]),
    ], danger=True, cmd="file_write"),
    C("pc.file_list", "pc.file", "列出文件夹", "sys", [A("path", "路径", "text", r"%USERPROFILE%\Desktop")],
      result="text", cmd="file_list"),
    C("pc.file_exists", "pc.file", "文件存在", "sys", [A("path", "路径", "text", r"C:\Windows")],
      result="bool", result_key="exists", cmd="file_exists"),
    C("pc.folder_create", "pc.file", "新建文件夹", "sys", [A("path", "路径", "text", r"%USERPROFILE%\Desktop\新建文件夹")],
      danger=True, cmd="folder_create"),
    C("pc.recycle", "pc.file", "移到回收站", "sys", [A("path", "路径", "text", r"%USERPROFILE%\Desktop\old.txt")],
      danger=True, cmd="recycle"),
    C("pc.file_copy", "pc.file", "复制文件", "sys", [
        A("src", "来源", "text", r"%USERPROFILE%\Desktop\a.txt"),
        A("dst", "目标", "text", r"%USERPROFILE%\Desktop\b.txt"),
        A("overwrite", "覆盖已有", "bool", False),
    ], danger=True, cmd="file_copy"),
    C("pc.file_move", "pc.file", "移动文件", "sys", [
        A("src", "来源", "text", r"%USERPROFILE%\Desktop\a.txt"),
        A("dst", "目标", "text", r"%USERPROFILE%\Desktop\b.txt"),
        A("overwrite", "覆盖已有", "bool", False),
    ], danger=True, cmd="file_move"),
    C("pc.file_find", "pc.file", "查找文件", "sys", [
        A("path", "目录", "text", r"%USERPROFILE%\Desktop"),
        A("pattern", "名字含", "text", ".txt"),
    ], result="text", cmd="file_find"),
    C("pc.file_info", "pc.file", "文件信息", "sys", [A("path", "路径", "text", r"C:\Windows\win.ini")],
      result="text", cmd="file_info"),
    C("pc.zip_make", "pc.file", "压缩", "sys", [
        A("src", "来源", "text", r"%USERPROFILE%\Desktop"),
        A("dst", "压缩包", "text", r"%USERPROFILE%\Desktop\打包.zip"),
    ], danger=True, cmd="zip_make"),
    C("pc.zip_extract", "pc.file", "解压", "sys", [
        A("src", "压缩包", "text", r"%USERPROFILE%\Desktop\打包.zip"),
        A("dst", "解压到", "text", r"%USERPROFILE%\Desktop"),
    ], danger=True, cmd="zip_extract"),
    C("pc.download", "pc.file", "下载", "sys", [
        A("url", "网址", "text", "https://example.com"),
        A("path", "保存到", "text", r"%USERPROFILE%\Downloads\a.bin"),
        A("overwrite", "覆盖已有", "bool", False),
    ], danger=True, cmd="download"),

    # ------------------------------------------------------------ 电脑·系统
    C("pc.sysinfo", "pc.system", "系统信息", "sys", [
        A("what", "项目", "select", "user", options=[
            ["用户名", "user"], ["计算机名", "host"], ["系统版本", "os"],
            ["CPU 核数", "cpu"], ["内存", "mem"], ["磁盘剩余", "disk"],
            ["开机时长", "uptime"], ["本机 IP", "ip"]]),
    ], result="text", cmd="sysinfo"),
    C("pc.battery", "pc.system", "电池", "sys", [], result="text", cmd="battery"),
    C("pc.special_dir", "pc.system", "系统文件夹", "sys", [
        A("name", "文件夹", "select", "desktop", options=[
            ["桌面", "desktop"], ["文档", "documents"], ["下载", "downloads"],
            ["图片", "pictures"], ["音乐", "music"], ["视频", "videos"],
            ["程序数据", "appdata"], ["临时目录", "temp"]]),
    ], result="text", result_key="path", cmd="special_dir"),
    C("pc.beep", "pc.system", "响一声", "sys", [
        A("freq", "赫兹", "number", 800), A("ms", "毫秒", "number", 200),
    ], cmd="beep"),
    C("pc.speak", "pc.system", "朗读", "sys", [A("text", "文字", "text", "你好")],
      cmd="speak"),
    C("pc.lock", "pc.system", "锁定屏幕", "sys", [], danger=True, cmd="lock"),
    C("pc.volume", "pc.system", "音量", "sys", [
        A("action", "动作", "select", "up", options=[["调大", "up"], ["调小", "down"], ["静音", "mute"]]),
        A("times", "按几次", "number", 1),
    ], danger=True, cmd="volume"),
    C("pc.clip_set", "pc.system", "复制到剪贴板", "sys", [A("text", "文字", "text", "Hello")],
      danger=True, cmd="clip_set"),
    C("pc.clip_get", "pc.system", "读取剪贴板", "sys", [], result="text", cmd="clip_get"),
    C("pc.proc_list", "pc.system", "进程列表", "sys", [A("filter", "筛选", "text", "")],
      result="text", cmd="proc_list"),
    C("pc.proc_kill", "pc.system", "结束进程", "sys", [A("name", "进程名", "text", "notepad.exe")],
      danger=True, cmd="proc_kill"),
    C("pc.run_cmd", "pc.system", "运行命令", "sys", [
        A("cmd", "命令", "text", "echo hello"),
        A("timeout", "最多等秒", "number", 15),
    ], danger=True, result="text", cmd="run_cmd"),
    C("pc.perf", "pc.system", "CPU 和内存", "sys", [], result="text", cmd="perf"),
    C("pc.play_sound", "pc.system", "播放声音", "sys", [A("path", "wav 路径", "text", r"%USERPROFILE%\Music\a.wav")],
      danger=True, cmd="play_sound"),
    C("pc.msgbox", "pc.system", "弹窗", "sys", [
        A("text", "内容", "text", "你好"),
        A("title", "标题", "text", "日常工坊"),
        A("kind", "样式", "select", "info", options=[
            ["提示", "info"], ["警告", "warn"], ["错误", "error"], ["是/否", "yesno"]]),
    ], danger=True, cmd="msgbox"),
    C("pc.wifi", "pc.system", "当前 Wi-Fi", "sys", [], result="text", cmd="wifi_ssid"),

    # ------------------------------------------------------------ 电脑·网络
    C("pc.http_get", "pc.net", "读取网址", "sys", [A("url", "网址", "text", "https://example.com")],
      danger=True, result="text", cmd="http_get"),
    C("pc.http_post", "pc.net", "POST 请求", "sys", [
        A("url", "网址", "text", "https://example.com"),
        A("body", "内容", "text", "{}"),
        A("content_type", "内容类型", "text", "application/json; charset=utf-8"),
    ], danger=True, result="text", cmd="http_post"),
    C("pc.port", "pc.net", "端口通吗", "sys", [
        A("host", "主机", "text", "127.0.0.1"), A("port", "端口", "number", 80),
    ], danger=True, result="bool", result_key="open", cmd="port_test"),

    # ------------------------------------------------------------ 应用·基础
    C("app.version", "app.core", "DailyKit 版本", "api", method="GET", path="/api/version", result="json"),
    C("app.health", "app.core", "服务健康", "api", method="GET", path="/api/health", result="json"),
    C("app.state", "app.core", "读取全部状态", "api", method="GET", path="/api/state", result="json",
      desc="包含 UI、路径、笔记、常用链和最近记录"),
    C("app.apps", "app.core", "发现本机程序", "api", method="GET", path="/api/apps", result="json"),
    C("app.open_main", "app.core", "再开一个主窗口", "api", method="POST", path="/api/open-main", result="json"),
    C("app.ui_save", "app.core", "保存界面设置", "api", method="POST", path="/api/ui",
      raw_body=True, args=[A("data", "设置 JSON", "json", "{}", where="body")], result="json"),
    C("app.paths_save", "app.core", "保存路径设置", "api", method="POST", path="/api/paths",
      raw_body=True, args=[A("data", "路径 JSON", "json", "{}", where="body")], result="json"),
    C("app.autostart_get", "app.core", "读取开机启动", "api", method="GET", path="/api/autostart", result="json"),
    C("app.autostart_set", "app.core", "设置开机启动", "api", method="POST", path="/api/autostart",
      args=[A("on", "开启", "bool", True, where="body")], result="json", danger=True),
    C("app.open", "app.core", "打开本地路径", "api", method="POST", path="/api/open",
      args=[A("path", "路径", "text", r"C:\Windows", where="body")], result="json", danger=True),
    C("app.reveal", "app.core", "在资源管理器显示", "api", method="POST", path="/api/reveal",
      args=[A("path", "路径", "text", r"C:\Windows", where="body")], result="json", danger=True),

    # ------------------------------------------------------------ 应用·笔记
    C("app.notes_save", "app.notes", "保存笔记", "api", method="POST", path="/api/notes",
      args=[A("text", "正文", "text", "", where="body")], result="json", danger=True),
    C("app.chains_save", "app.notes", "保存常用链", "api", method="POST", path="/api/chains",
      args=[A("chains", "链 JSON", "json", "[]", where="body")], result="json", danger=True),

    # ------------------------------------------------------------ 应用·日历
    C("app.calendar_get", "app.calendar", "读取月历", "api", method="GET", path="/api/calendar",
      args=[A("year", "年", "number", 2026, where="query"), A("month", "月", "number", 1, where="query")],
      result="json"),
    C("app.calendar_day_get", "app.calendar", "读取某天", "api", method="GET", path="/api/calendar/day",
      args=[A("date", "日期", "text", "2026-01-01", where="query")], result="json"),
    C("app.calendar_day_set", "app.calendar", "写入某天", "api", method="POST", path="/api/calendar/day",
      args=[
          A("date", "日期", "text", "2026-01-01", where="body"),
          A("note", "备注", "text", "", where="body"),
          A("diary", "日记", "text", "", where="body"),
          A("remind", "提醒", "text", "", where="body"),
          A("mood", "心情", "text", "", where="body"),
      ], result="json", danger=True,
      desc="会覆盖这天的备注 / 日记 / 提醒 / 心情；只改部分字段请用通用接口"),
    C("app.calendar_recur_get", "app.calendar", "读取重复日程", "api", method="GET", path="/api/calendar/recur",
      args=[A("year", "年", "number", 2026, where="query")], result="json"),
    C("app.calendar_recur_save", "app.calendar", "保存重复日程", "api", method="POST", path="/api/calendar/recur",
      raw_body=True, args=[A("data", "日程 JSON", "json", "{}", where="body")], result="json"),
    C("app.calendar_recur_delete", "app.calendar", "删除重复日程", "api", method="POST",
      path="/api/calendar/recur/delete",
      args=[A("id", "日程 ID", "text", "", where="body")], result="json", danger=True),
    C("app.tiers_get", "app.calendar", "读取贴纸", "api", method="GET", path="/api/tiers", result="json"),
    C("app.tiers_save", "app.calendar", "保存贴纸", "api", method="POST", path="/api/tiers",
      args=[A("tiers", "贴纸 JSON", "json", "[]", where="body")], result="json", danger=True),
    C("app.tiers_import", "app.calendar", "导入贴纸图片", "api", method="POST", path="/api/tiers/import",
      args=[A("path", "图片路径", "text", "", where="body")], result="json"),
    C("app.assets_import", "app.calendar", "导入素材", "api", method="POST", path="/api/assets/import",
      args=[
          A("path", "文件路径", "text", "", where="body"),
          A("kind", "类型", "text", "tier", where="body"),
      ], result="json"),

    # ------------------------------------------------------------ 应用·工程
    C("app.projects_list", "app.projects", "工程列表", "api", method="GET", path="/api/projects",
      args=[A("kind", "类型", "text", "", where="query")], result="json"),
    C("app.project_get", "app.projects", "读取工程", "api", method="GET", path="/api/project",
      args=[A("id", "工程 ID", "text", "", where="query")], result="json"),
    C("app.projects_save", "app.projects", "保存工程", "api", method="POST", path="/api/projects",
      args=[
          A("id", "ID（可空）", "text", "", where="body"),
          A("name", "名称", "text", "新工程", where="body"),
          A("kind", "类型", "text", "blocks", where="body"),
          A("data", "数据 JSON", "json", "{}", where="body"),
          A("summary", "摘要", "text", "", where="body"),
          A("group", "分组", "text", "", where="body"),
      ], result="json"),
    C("app.projects_delete", "app.projects", "删除工程", "api", method="POST", path="/api/projects/delete",
      args=[A("id", "工程 ID", "text", "", where="body")], result="json", danger=True),
    C("app.projects_delete_many", "app.projects", "批量删除工程", "api", method="POST", path="/api/projects/delete",
      args=[A("ids", "ID 列表 JSON", "json", "[]", where="body")], result="json", danger=True),
    C("app.projects_group", "app.projects", "设置工程分组", "api", method="POST", path="/api/projects/group",
      args=[
          A("ids", "ID 列表 JSON", "json", "[]", where="body"),
          A("group", "分组", "text", "", where="body"),
      ], result="json"),

    # ------------------------------------------------------------ 应用·插件
    C("app.plugins_list", "app.plugins", "插件列表", "api", method="GET", path="/api/plugins", result="json"),
    C("app.plugins_enable", "app.plugins", "启用/停用插件", "api", method="POST", path="/api/plugins/enable",
      args=[
          A("id", "插件 ID", "text", "", where="body"),
          A("on", "启用", "bool", True, where="body"),
      ], result="json", danger=True),
    C("app.plugins_remove", "app.plugins", "卸载插件", "api", method="POST", path="/api/plugins/remove",
      args=[A("id", "插件 ID", "text", "", where="body")], result="json", danger=True),
    C("app.plugins_reload", "app.plugins", "重新加载插件", "api", method="POST", path="/api/plugins/reload",
      result="json", danger=True),
    C("app.plugins_sample", "app.plugins", "安装示例插件", "api", method="POST", path="/api/plugins/sample", result="json"),
    C("app.plugins_blocks_get", "app.plugins", "读取积木插件", "api", method="GET", path="/api/plugins/blocks/get",
      args=[A("id", "插件 ID", "text", "", where="query")], result="json"),
    C("app.plugins_blocks_data_get", "app.plugins", "读取插件数据", "api", method="GET", path="/api/plugins/blocks/data",
      args=[A("id", "插件 ID", "text", "", where="query")], result="json"),
    C("app.plugins_blocks_data_save", "app.plugins", "保存插件数据", "api", method="POST",
      path="/api/plugins/blocks/data",
      args=[
          A("id", "插件 ID", "text", "", where="body"),
          A("data", "数据 JSON", "json", "{}", where="body"),
      ], result="json", danger=True),
    C("app.plugins_blocks_save", "app.plugins", "保存积木插件", "api", method="POST", path="/api/plugins/blocks/save",
      raw_body=True, args=[A("data", "插件 JSON", "json", "{}", where="body")], result="json", danger=True),

    # ------------------------------------------------------------ 应用·任务
    C("app.jobs_list", "app.jobs", "任务列表", "api", method="GET", path="/api/jobs", result="json"),
    C("app.jobs_create", "app.jobs", "创建任务", "api", method="POST", path="/api/jobs",
      args=[
          A("type", "任务类型", "text", "", where="body"),
          A("params", "参数 JSON", "json", "{}", where="body"),
          A("title", "标题", "text", "", where="body"),
      ], result="json"),
    C("app.jobs_cancel", "app.jobs", "取消任务", "api", method="POST", path="/api/cancel",
      args=[A("id", "任务 ID", "text", "", where="body")], result="json"),

    # ------------------------------------------------------------ 应用·连点
    C("app.autoclick_status", "app.autoclick", "连点状态", "api", method="GET", path="/api/autoclick", result="json"),
    C("app.autoclick_start", "app.autoclick", "开始连点", "api", method="POST", path="/api/autoclick",
      fixed_body={"action": "start"},
      args=[
          A("interval", "间隔毫秒", "number", 100, where="body"),
          A("button", "鼠标键", "select", "left", where="body", options=[
              ["左键", "left"], ["右键", "right"], ["中键", "middle"]]),
          A("count", "次数（0 无限）", "number", 0, where="body"),
      ], result="json", danger=True),
    C("app.autoclick_stop", "app.autoclick", "停止连点", "api", method="POST", path="/api/autoclick",
      fixed_body={"action": "stop"}, result="json"),
    C("app.autoclick_hotkey", "app.autoclick", "设置连点热键", "api", method="POST", path="/api/autoclick",
      fixed_body={"action": "hotkey"},
      args=[A("key", "热键", "text", "F8", where="body")], result="json", danger=True),

    # ------------------------------------------------------------ 应用·媒体
    C("app.probe", "app.media", "读取媒体信息", "api", method="GET", path="/api/probe",
      args=[A("path", "媒体路径", "text", "", where="query")], result="json"),

    # ------------------------------------------------------------ 应用·文件浏览
    C("app.fs_list", "app.files", "浏览文件夹", "api", method="GET", path="/api/fs/list",
      args=[
          A("path", "路径（空=程序目录）", "text", "", where="query"),
          A("filter", "筛选", "select", "all", where="query", options=[
              ["全部", "all"], ["视频", "video"], ["图片", "image"], ["字体", "font"]]),
      ], result="json"),
    C("app.fs_stat", "app.files", "路径信息", "api", method="GET", path="/api/fs/stat",
      args=[A("path", "路径", "text", "", where="query")], result="json"),
    C("app.fs_drives", "app.files", "磁盘列表", "api", method="GET", path="/api/fs/drives", result="json"),

    # ------------------------------------------------------------ 应用·触发器
    C("app.watch_poll", "app.events", "轮询触发器", "api", method="POST", path="/api/blocks/watch",
      fixed_body={"action": "poll"}, result="json"),
    C("app.watch_off", "app.events", "停用触发器", "api", method="POST", path="/api/blocks/watch",
      fixed_body={"action": "off"}, result="json"),
    C("app.watch_arm", "app.events", "启用触发器", "api", method="POST", path="/api/blocks/watch",
      fixed_body={"action": "arm"},
      args=[A("triggers", "触发器 JSON", "json", "[]", where="body")], result="json"),
]


def catalog():
    """返回前端所需的完整能力目录。"""
    return {"version": 1, "groups": GROUPS, "caps": CAPS}
