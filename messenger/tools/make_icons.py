#!/usr/bin/env python3
"""AI 메신저 PWA 아이콘 생성기.

    python3 tools/make_icons.py

- icon.svg            벡터 원본(둥근 사각형 + 말풍선)
- icon-180.png        iOS 홈 화면(apple-touch-icon)
- icon-192.png / icon-512.png  Android 설치 조건(any)
- icon-maskable-512.png        Android 적응형 아이콘(maskable)
"""
import os
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.dirname(HERE)

BG = (59, 30, 30, 255)      # #3b1e1e
FG = (255, 255, 255, 255)   # 말풍선
ACC = (254, 229, 0, 255)    # #fee500 (카카오 노랑)
FONT = "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf"

S = 1024  # 작업 해상도


def bubble_icon(maskable=False):
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if maskable:
        # maskable: 배경 전체 채우고 내용은 중앙 80% 안전 영역에
        d.rectangle([0, 0, S, S], fill=BG)
        pad = int(S * 0.14)
    else:
        pad = 0
        d.rounded_rectangle([0, 0, S - 1, S - 1], radius=int(S * 0.225), fill=BG)

    # 말풍선
    bx0, by0 = pad + int(S * 0.15), pad + int(S * 0.19)
    bx1, by1 = S - pad - int(S * 0.15), S - pad - int(S * 0.35)
    r = int(S * 0.105)
    d.rounded_rectangle([bx0, by0, bx1, by1], radius=r, fill=FG)
    # 꼬리(왼쪽 아래)
    d.polygon([(bx0 + int(S * 0.09), by1 - 3),
               (bx0 + int(S * 0.21), by1 - 3),
               (bx0 + int(S * 0.13), by1 + int(S * 0.11))], fill=FG)

    # 글자 AI
    try:
        f = ImageFont.truetype(FONT, int(S * 0.28))
    except OSError:
        f = ImageFont.load_default()
    text = "AI"
    bb = d.textbbox((0, 0), text, font=f)
    tw, th = bb[2] - bb[0], bb[3] - bb[1]
    cx = (bx0 + bx1) / 2 - tw / 2 - bb[0]
    cy = int(S * 0.395) - th / 2 - bb[1]
    d.text((cx, cy), text, font=f, fill=BG)

    # 노란 점 3개(대화 표시)
    dot_r = int(S * 0.024)
    spacing = int(S * 0.085)
    dcx = (bx0 + bx1) / 2
    dcy = int(S * 0.565)
    for i in (-1, 0, 1):
        x = dcx + i * spacing
        d.ellipse([x - dot_r, dcy - dot_r, x + dot_r, dcy + dot_r], fill=ACC)

    return img


def save(img, size, name):
    im = img.resize((size, size), Image.LANCZOS)
    path = os.path.join(OUT, name)
    im.save(path, "PNG", optimize=True)
    print("wrote", name, os.path.getsize(path), "bytes")


save(bubble_icon(False), 180, "icon-180.png")
save(bubble_icon(False), 192, "icon-192.png")
save(bubble_icon(False), 512, "icon-512.png")
save(bubble_icon(True), 512, "icon-maskable-512.png")

svg = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" role="img" aria-label="가온누리 AI 메신저">
  <rect width="512" height="512" rx="115" fill="#3b1e1e"/>
  <rect x="82" y="102" width="348" height="246" rx="61" fill="#ffffff"/>
  <path d="M148 330 h64 l-44 54 z" fill="#ffffff"/>
  <text x="256" y="248" font-family="Noto Sans KR, Apple SD Gothic Neo, sans-serif" font-size="132" font-weight="700" fill="#3b1e1e" text-anchor="middle">AI</text>
  <g fill="#fee500">
    <circle cx="190" cy="298" r="11"/>
    <circle cx="256" cy="298" r="11"/>
    <circle cx="322" cy="298" r="11"/>
  </g>
</svg>
"""
with open(os.path.join(OUT, "icon.svg"), "w", encoding="utf-8") as f:
    f.write(svg)
print("wrote icon.svg")
