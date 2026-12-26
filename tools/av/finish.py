"""Generate two seamless neutral finish maps. No external artwork is sampled."""

import math
from pathlib import Path
from struct import pack
from zlib import crc32, compress


def chunk(kind, data):
  return pack('>I', len(data)) + kind + data + pack('>I', crc32(kind + data))


def tile(path, data):
  size = len(data)
  scan = b''.join(b'\0' + bytes(row) for row in data)
  header = pack('>2I5B', size, size, 8, 2, 0, 0, 0)
  path.write_bytes(
    b'\x89PNG\r\n\x1a\n'
    + chunk(b'IHDR', header)
    + chunk(b'IDAT', compress(scan, 9))
    + chunk(b'IEND', b'')
  )


def finish(folder):
  import numpy as np

  folder.mkdir(exist_ok=True, parents=True)
  size = 1024
  rng = np.random.default_rng(6145)
  grain = rng.normal(size=(size, size))
  u = np.arange(size) * (math.tau / size)
  brushing = (np.sin(79 * u) + np.cos(261 * u))[:, None]
  luma = np.clip(211 + 2.5 * brushing + grain * 5, 0, 255).astype(np.uint8)
  # The second texture uses the glTF G channel for linear roughness.
  value = np.clip(158 + 16 * grain + 9 * brushing, 96, 220).astype(np.uint8)
  tile(folder / 'grain.png', np.stack([luma, luma, luma], axis=-1))
  tile(
    folder / 'finish.png', np.stack([np.full_like(value, 255), value, np.zeros_like(value)], axis=-1)
  )


if __name__ == '__main__':
  import sys

  finish(Path(sys.argv[1]))
