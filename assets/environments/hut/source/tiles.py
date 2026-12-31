"""The paint of the hut: 16 tiles of 64 x 64 texels, 32 texels per metre. It uses the painter of the blue entrance with its own colours."""
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "blue-entrance" / "source"))
import kit  # noqa: E402
import paint  # noqa: E402

NAMES = ("pale", "wood", "beam", "ember", "rust", "amber", "stone", "slate", "grass", "leaf", "cloth", "straw", "white", "under", "road", "line")
RAMPS = {
    "pale": [0xCDBFA8, 0xE2D6BF, 0xF0E7D3, 0xFAF4E6],
    "wood": [0x7E4A2C, 0x9A5E38, 0xB57646, 0xCC8E58],
    "beam": [0x35211F, 0x472C27, 0x5A3830, 0x70493B],
    "ember": [0xC2491B, 0xDD6220, 0xF07C2A, 0xFB9A3E],
    "rust": [0x8E2F1E, 0xAC3E20, 0xC65026, 0xDC6A30],
    "amber": [0xD9771E, 0xEE9328, 0xFAAE3C, 0xFFCB62],
    "stone": [0x6C6A7C, 0x858296, 0x9F9CAC, 0xBBB8C2],
    "slate": [0x45435C, 0x57556F, 0x6B6983, 0x827F98],
    "grass": [0xB4541F, 0xCD6A25, 0xE28430, 0xF2A046],
    "leaf": [0x1D5A34, 0x2A7A3F, 0x3F9B4B, 0x66BC5E],
    "cloth": [0xD8D4DC, 0xE8E5EA, 0xF5F3F6, 0xFFFFFF],
    "straw": [0xB98A3C, 0xD3A54C, 0xE8C066, 0xF7DA8C],
    "under": [0x1E1422, 0x271A2B, 0x322235, 0x3E2B41],
    "road": [0xB4ADA4, 0xCDC6BA, 0xE1DCD0, 0xF0ECE3],
    "line": [0xE3A81E, 0xEFB92C, 0xF8C93C, 0xFFDA5C],
}
GRAIN = ("wood", "beam", "ember", "rust", "amber", "straw")

kit.TILES = NAMES
kit.SHADE = np.array([.34, .27, .44])  # the deepest baked shade is plum, so that the warm colours stay warm


def atlas():
    n, out = kit.TILE, np.zeros((kit.TILE * 4, kit.TILE * 4, 3), int)
    for t, name in enumerate(NAMES):
        seed = 700 + 7 * t
        if name == "white":
            a = np.full((n, n, 3), 255)
        else:
            c, v = RAMPS[name], paint.fbm(n, n, 13, seed)
            if name in GRAIN:  # long fibres along the longest side of a piece
                v = .3 * v + .7 * paint.noise(n, n, 2, seed + 1, 9)
            elif name in ("grass", "leaf"):
                v = .4 * v + .6 * paint.noise(n, n, 3, seed + 3)
            elif name == "cloth":
                y, x = np.mgrid[:n, :n]
                v = .55 * v + .3 * paint.noise(n, n, 2, seed + 1) + .15 * ((y // 3) % 2)
            v = (v - v.min()) / (v.max() - v.min())
            a = paint.ramp(v * .98, c)
            if name in ("stone", "slate", "pale", "road", "grass", "leaf", "ember", "rust", "amber"):
                paint.dots(a, seed, 18, [c[0]], ((0, 0), (1, 0)))
                paint.dots(a, seed + 1, 18, [c[-1]], ((0, 0), (1, 0)))
        out[t // 4 * n:t // 4 * n + n, t % 4 * n:t % 4 * n + n] = a
    return out
