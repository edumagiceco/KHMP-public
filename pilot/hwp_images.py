"""Bitmap tables inside HWP reports (정광 20Q1~21Q1 forecast tables are pictures).

Extract the BinData images with pyhwp's `hwp5proc cat`, convert 24/32-bit uncompressed BMP to PNG in pure Python
(no image library in the container), so a model can read the table. The read values are checked by code later.
"""

from __future__ import annotations

import re
import shutil
import struct
import subprocess
import zlib
from pathlib import Path

from .store import PilotError


def _tool() -> str:
    for name in ['hwp5proc']:
        found = shutil.which(name) or (str(Path(__file__).resolve().parent.parent / '.venv/bin' / name))
        if found and Path(found).exists():
            return found
    raise PilotError('HWP 그림 추출에 hwp5proc(pyhwp)가 필요합니다.', 'extractor_missing', 503)


def list_images(path: Path) -> list[str]:
    out = subprocess.run([_tool(), 'ls', str(path)], capture_output=True, text=True, timeout=60, check=True).stdout
    return [
        line.strip()
        for line in out.splitlines()
        if re.match(r'BinData/BIN[0-9A-F]+\.(bmp|png|jpg|jpeg|gif)$', line.strip(), re.I)
    ]


def read_image(path: Path, name: str) -> bytes:
    return subprocess.run([_tool(), 'cat', str(path), name], capture_output=True, timeout=60, check=True).stdout


def bmp_to_png(data: bytes) -> bytes:
    if data[:2] != b'BM':
        raise PilotError('BMP 형식이 아닙니다.', 'image_format')
    offset = struct.unpack_from('<I', data, 10)[0]
    width, height = struct.unpack_from('<ii', data, 18)
    bits, compression = struct.unpack_from('<HI', data, 28)
    if compression not in (0, 3) or bits not in (24, 32):
        raise PilotError(f'지원하지 않는 BMP입니다(bits={bits}, compression={compression}).', 'image_format')
    bottom_up = height > 0
    height = abs(height)
    step = bits // 8
    stride = (width * step + 3) & ~3
    rows = []
    for y in range(height):
        src = height - 1 - y if bottom_up else y
        line = data[offset + src * stride : offset + src * stride + width * step]
        rgb = bytearray()
        for x in range(width):
            b, g, r = line[x * step : x * step + 3]
            rgb += bytes((r, g, b))
        rows.append(b'\x00' + bytes(rgb))

    def chunk(kind: bytes, body: bytes) -> bytes:
        return struct.pack('>I', len(body)) + kind + body + struct.pack('>I', zlib.crc32(kind + body) & 0xFFFFFFFF)

    header = struct.pack('>IIBBBBB', width, height, 8, 2, 0, 0, 0)
    return (
        b'\x89PNG\r\n\x1a\n'
        + chunk(b'IHDR', header)
        + chunk(b'IDAT', zlib.compress(b''.join(rows), 9))
        + chunk(b'IEND', b'')
    )


def images_as_png(path: Path) -> list[tuple[str, bytes]]:
    out = []
    for name in list_images(path):
        data = read_image(path, name)
        if name.lower().endswith('.bmp'):
            data = bmp_to_png(data)
        elif not name.lower().endswith('.png'):
            continue
        out.append((name, data))
    return out
