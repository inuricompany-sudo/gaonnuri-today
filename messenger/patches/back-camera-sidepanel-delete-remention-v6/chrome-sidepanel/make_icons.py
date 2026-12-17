#!/usr/bin/env python3
"""메신저 공용 아이콘을 받아 확장 아이콘 4종을 만든다 (zip에는 이미 포함)."""
import io, pathlib, urllib.request
from PIL import Image
url = "https://inuricompany-sudo.github.io/gaonnuri-today/messenger/icon-512.png"
im = Image.open(io.BytesIO(urllib.request.urlopen(url, timeout=30).read())).convert("RGBA")
out = pathlib.Path(__file__).parent / "icons"
out.mkdir(exist_ok=True)
for n in (16, 32, 48, 128):
    im.resize((n, n), Image.LANCZOS).save(out / f"icon-{n}.png")
print("icons done")
