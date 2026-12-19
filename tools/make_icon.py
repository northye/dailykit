# -*- coding: utf-8 -*-
"""生成应用图标 app.ico（圆角渐变 + 「日」）。"""
import os
from PIL import Image, ImageDraw, ImageFont

ROOT = r"C:\Users\Administrator\Documents\deepseek-harness\default-workspace\DailyKit"
S = 256
img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
d = ImageDraw.Draw(img)
# 渐变
for y in range(S):
    t = y / (S - 1.0)
    r = int(124 + (176 - 124) * t)
    g = int(140 + (107 - 140) * t)
    b = int(255 + (255 - 255) * t)
    d.line([(0, y), (S, y)], fill=(r, g, b, 255))
# 圆角遮罩
mask = Image.new("L", (S, S), 0)
ImageDraw.Draw(mask).rounded_rectangle([0, 0, S - 1, S - 1], radius=58, fill=255)
img.putalpha(mask)

d = ImageDraw.Draw(img)
font = None
for name in (r"C:\Windows\Fonts\msyhbd.ttc", r"C:\Windows\Fonts\msyh.ttc", r"C:\Windows\Fonts\simhei.ttf"):
    if os.path.exists(name):
        try:
            font = ImageFont.truetype(name, 150)
            break
        except Exception:
            pass
if font is None:
    font = ImageFont.load_default()
text = "日"
bbox = d.textbbox((0, 0), text, font=font)
w = bbox[2] - bbox[0]
h = bbox[3] - bbox[1]
# 阴影
d.text(((S - w) / 2 - bbox[0] + 3, (S - h) / 2 - bbox[1] + 5), text, font=font, fill=(30, 20, 70, 90))
d.text(((S - w) / 2 - bbox[0], (S - h) / 2 - bbox[1] - 4), text, font=font, fill=(255, 255, 255, 255))

out = os.path.join(ROOT, "launcher", "app.ico")
img.save(out, sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
print("icon", out, os.path.getsize(out))
