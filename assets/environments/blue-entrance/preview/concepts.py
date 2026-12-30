"""Assemble captures/concepts.webp and concepts-grayscale.webp.   python concepts.py"""
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image

sys.dont_write_bytecode = True
from sheets import label, sheet  # noqa: E402

names = {"ribbon": "A. Ribbon arch", "cliff": "B. Split cliff", "roll": "C. Unrolling road"}
with tempfile.TemporaryDirectory() as d:
    subprocess.run(["node", str(Path(__file__).with_name("concepts.mjs")), d], check=True)
    pic = lambda n: Image.open(Path(d) / f"{n}.png").convert("RGB").resize((480, 270), Image.LANCZOS)
    grid = lambda k: [[label(pic(f"{n}-{v}-{k}"), f"{t}, {v}") for v in ("low", "high", "distant")] for n, t in names.items()]
    sheet(grid(0) + [[label(pic(f"move-{i}"), t) for i, t in ((1, "C stretches"), (2, "C flares"), (3, "C open"))]], "concepts.webp")
    sheet(grid(1), "concepts-grayscale.webp")
