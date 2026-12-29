"""Compare authored content across platforms with different PNG compressors."""
import io
import json
import struct
import sys
from pathlib import Path

from PIL import Image


def pixels(data):
    with Image.open(io.BytesIO(data)) as image:
        return image.size, image.convert("RGBA").tobytes()


def content(path):
    data = path.read_bytes()
    if path.suffix == ".png":
        return pixels(data)
    if path.suffix != ".glb":
        return data
    magic, version, length, size, kind = struct.unpack_from("<5I", data)
    if (magic, version, length, kind) != (0x46546C67, 2, len(data), 0x4E4F534A):
        raise ValueError(f"Invalid GLB header in {path}")
    doc = json.loads(data[20:20 + size])
    blob = data[28 + size:]
    if struct.unpack_from("<II", data, 20 + size) != (len(blob), 0x004E4942):
        raise ValueError(f"Invalid binary chunk in {path}")
    images = {i["bufferView"] for i in doc.get("images", [])}
    # PNG byte counts change the total buffer length and offsets of later images.
    if len(doc["buffers"]) != 1 or doc["buffers"][0].pop("byteLength") not in range(len(blob)-3, len(blob)+1):
        raise ValueError(f"Invalid buffer in {path}")
    parts = []
    for i, view in enumerate(doc["bufferViews"]):
        start, size = view["byteOffset"], view["byteLength"]
        part = blob[start:start + size]
        if len(part) != size:
            raise ValueError(f"Truncated buffer view in {path}")
        if i in images:
            del view["byteOffset"], view["byteLength"]
            parts.append(pixels(part))
        else:
            parts.append(part)
    return doc, parts


if __name__ == "__main__":
    for name in sys.argv[3:]:
        if content(Path(sys.argv[1]) / name) != content(Path(sys.argv[2]) / name):
            sys.exit(f"{name} differs after rebuild")
