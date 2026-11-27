"""Generate crisp solid-color app icons (no gradients) for Windows (.ico), macOS (.icns), and Linux/Tauri (.png)."""
from __future__ import annotations

import platform
import shutil
import subprocess
from pathlib import Path

from PIL import Image, ImageDraw


def draw_icon(size: int) -> Image.Image:
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    inset = int(round(size * 0.08))
    radius = int(round((size - inset * 2) * 0.225))
    rect = [inset, inset, size - inset, size - inset]

    # Solid dark charcoal squircle
    draw.rounded_rectangle(rect, radius=radius, fill=(28, 31, 38, 255), outline=(255, 255, 255, 34), width=max(1, size // 96))

    cx = size / 2.0
    cy = size / 2.0

    # Concentric solid Apple Blue rings
    for factor, alpha in [(0.31, 52), (0.20, 88)]:
        r = (size - inset * 2) * factor
        draw.ellipse(
            [cx - r, cy - r, cx + r, cy + r],
            outline=(10, 122, 255, alpha),
            width=max(1, int(round(size * 0.014))),
        )

    # Solid white outer pin ring + solid Apple Blue center dot
    outer_r = (size - inset * 2) * 0.12
    draw.ellipse([cx - outer_r, cy - outer_r, cx + outer_r, cy + outer_r], fill=(255, 255, 255, 255))

    inner_r = (size - inset * 2) * 0.078
    draw.ellipse([cx - inner_r, cy - inner_r, cx + inner_r, cy + inner_r], fill=(10, 122, 255, 255))

    return img


def main() -> None:
    root = Path(__file__).resolve().parents[1]
    icons_dir = root / "src-tauri" / "icons"
    icons_dir.mkdir(parents=True, exist_ok=True)

    draw_icon(32).save(icons_dir / "32x32.png")
    draw_icon(128).save(icons_dir / "128x128.png")
    draw_icon(256).save(icons_dir / "128x128@2x.png")
    base_512 = draw_icon(512)
    base_512.save(icons_dir / "icon.png")

    # Multi-size Windows .ico
    base_256 = draw_icon(256)
    base_256.save(
        icons_dir / "icon.ico",
        format="ICO",
        sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)],
    )

    # macOS .icns when iconutil is available, else Pillow fallback
    if platform.system() == "Darwin" and shutil.which("iconutil"):
        iconset = icons_dir / "AppIcon.iconset"
        iconset.mkdir(exist_ok=True)
        specs = [
            ("icon_16x16.png", 16),
            ("icon_16x16@2x.png", 32),
            ("icon_32x32.png", 32),
            ("icon_32x32@2x.png", 64),
            ("icon_128x128.png", 128),
            ("icon_128x128@2x.png", 256),
            ("icon_256x256.png", 256),
            ("icon_256x256@2x.png", 512),
            ("icon_512x512.png", 512),
            ("icon_512x512@2x.png", 1024),
        ]
        for fname, px in specs:
            draw_icon(px).save(iconset / fname)
        subprocess.run(["iconutil", "-c", "icns", str(iconset), "-o", str(icons_dir / "icon.icns")], check=True)
        shutil.rmtree(iconset, ignore_errors=True)
    else:
        base_512.save(icons_dir / "icon.icns", format="ICNS")

    print(f"[OK] Icons generated in {icons_dir}")


if __name__ == "__main__":
    main()
