"""Visualise fitted light envelopes on the development renders only."""

import gzip
import json
import sys
from base64 import b64encode
from io import BytesIO
from pathlib import Path

from PIL import Image, ImageDraw

from judge import plates
from lenses import islands, projection, joined, cores, rail, paired, stripe
from search import features


def compare(source):
  data = json.loads(gzip.decompress((source / 'cases.json.gz').read_bytes()))
  assert data['dev']
  labels = ('day0', 'night0', 'day1', 'night1')
  samples, cut = plates(source, data['id'], data['cases'])
  from hashlib import sha256

  reports = {}
  for method in (joined, islands, projection, cores, rail, paired, stripe):
    report = []
    for _, _, tag, _, photo in samples:
      if tag not in labels:
        continue
      p = cut[sha256(photo).hexdigest()]
      response = features(b64encode(p), method)
      image = Image.open(BytesIO(photo)).convert('RGB')
      matte = Image.open(BytesIO(p)).point(lambda v: 255 if v < 255 else 0)
      x, y, x2, y2 = matte.getbbox()
      w, h = x2 - x, y2 - y
      draw = ImageDraw.Draw(image)
      for t, q, dx, dy in response['lamps']:
        for u in (t, 1 - t):
          draw.rectangle(
            (
              x + (u - dx / 2) * w - 3,
              y + (q * h - dy * w / 2) - 3,
              x + (u + dx / 2) * w + 3,
              y + q * h + dy * w / 2 + 3,
            ),
            outline='#00efde',
            width=2,
          )
      pic = image.crop((x - 102, y - 32, x2 + 102, y2 + 29)).resize((900, 585))
      report.append([tag, response['lamps'], pic])
    reports[method.__name__] = sorted(report)
  return reports


folder = Path(sys.argv[1])
dest = folder / 'lamps'
dest.mkdir(exist_ok=True)
results = {}
for name in ('dev', 'control'):
  for method, rows in compare(folder / name / 'capture').items():
    results[name + '-' + method] = [[tag, lights] for tag, lights, _ in rows]
    board = Image.new('RGB', (1800, 1170))
    for i, (_, _, pic) in enumerate(rows):
      board.paste(pic, (i % 2 * 900, i // 2 * 585))
    board.save(dest / (name + '-' + method + '.jpg'), quality=96)
(dest / 'fit.json').write_text(json.dumps(results, indent=2) + '\n')
