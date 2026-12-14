#!/usr/bin/env python3
"""Draws assets/extension-icon.png (512x512): a sofa in a teal-green gradient on a dark tile.
An original drawing, not the SOFA project's logo. Needs Pillow and numpy."""
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw

SIZE, SCALE = 512, 4
S = SIZE * SCALE


def gradient(top, bottom, diagonal=False):
    y, x = np.mgrid[0:S, 0:S] / (S - 1)
    t = ((x + y) / 2 if diagonal else y)[..., None]
    rgb = np.array(top) * (1 - t) + np.array(bottom) * t
    return Image.fromarray(np.dstack([rgb, np.full((S, S), 255)]).astype("uint8"), "RGBA")


def mask(draw_fn):
    image = Image.new("L", (S, S), 0)
    draw_fn(ImageDraw.Draw(image))
    return image


def box(x0, y0, x1, y1):
    return [int(x0 * SCALE), int(y0 * SCALE), int(x1 * SCALE), int(y1 * SCALE)]


icon = Image.new("RGBA", (S, S), (0, 0, 0, 0))

# Dark tile
tile = mask(lambda d: d.rounded_rectangle(box(0, 0, 512, 512), radius=112 * SCALE, fill=255))
icon.paste(gradient((30, 41, 54), (13, 18, 26)), (0, 0), tile)

# Back rest, slightly darker than the front so the parts read as separate cushions
back = mask(lambda d: d.rounded_rectangle(box(118, 150, 394, 330), radius=44 * SCALE, fill=255))
icon.paste(gradient((22, 160, 150), (16, 120, 118), diagonal=True), (0, 0), back)


def front(d):
    d.rounded_rectangle(box(72, 226, 164, 372), radius=40 * SCALE, fill=255)  # left arm
    d.rounded_rectangle(box(348, 226, 440, 372), radius=40 * SCALE, fill=255)  # right arm
    d.rounded_rectangle(box(120, 268, 392, 372), radius=30 * SCALE, fill=255)  # seat
    d.rounded_rectangle(box(118, 366, 154, 402), radius=10 * SCALE, fill=255)  # legs
    d.rounded_rectangle(box(358, 366, 394, 402), radius=10 * SCALE, fill=255)


icon.paste(gradient((52, 224, 190), (36, 190, 120), diagonal=True), (0, 0), mask(front))

# Gap between seat and back rest
gap = mask(lambda d: d.rounded_rectangle(box(164, 262, 348, 272), radius=5 * SCALE, fill=255))
icon.paste(gradient((16, 110, 108), (16, 110, 108)), (0, 0), gap)

target = Path(__file__).resolve().parent.parent / "assets" / "extension-icon.png"
icon.resize((SIZE, SIZE), Image.LANCZOS).save(target)
print(target)
