"""Compare two search hypotheses using the same three development sets."""

import json
import gzip
from base64 import b64encode
from pathlib import Path
import sys
from PIL import Image, ImageDraw
from perspective import rate


def photos(folder):
  blind = folder / 'blind'
  assert json.loads((blind / 'verdict.json').read_bytes())['development']
  table = json.loads((blind / 'private/register.json').read_bytes())['register']
  for f, item in sorted(table.items(), key=lambda r: r[1]['case']):
    if item['case'].startswith(('night', 'day')):
      cut = blind / 'private' / Path(f).name
      pixels = b64encode(cut.read_bytes())
      matte = Image.open(cut).point(lambda v: 255 if v < 255 else 0)
      image = Image.open(blind / 'questions' / f).convert('RGB')
      yield image, pixels, matte.getbbox(), item['case']


def study(source, model, group):
  base = Path(__file__).resolve().parent
  sizes = json.loads((base.parent / 'blind/standards.json').read_bytes())
  shapes = json.loads((base / 'shapes.json').read_bytes())
  aux = json.loads((base / 'center.json').read_bytes())
  assert sizes.keys() == shapes.keys() == aux.keys()
  ids = sorted(sizes)
  standards = [sizes[i] + shapes[i] + [aux[i]] for i in ids]
  rows = []
  for image, buf, (x, y, x2, y2), tag in photos(source):
    w, h = x2 - x, y2 - y
    answer = rate(buf, standards, model)
    answer['tag'] = tag
    i = answer['index']
    answer['code'] = None if i is None else ids[i]
    f = answer['features']
    canvas = ImageDraw.Draw(image)

    def box(u, v, dx, dy, color):
      canvas.rectangle(
        (
          x + w * (u - dx / 2) - 2,
          y + h * v - w * dy / 2 - 2,
          x + w * (u + dx / 2) + 2,
          y + h * v + w * dy / 2 + 2,
        ),
        outline=color,
        width=2,
      )

    for a, b, c, d in f['lamps']:
      box(a, b, c, d, '#64eede')
      box(1 - a, b, c, d, '#64eede')
    if model == 'project':
      canvas.rectangle((x - 2, y - 2, x2 + 2, y2 + 2), outline='#ffba25', width=2)
    elif f['center']:
      dx, v = f['center']
      box(0.5, v, dx, 0.015, '#ffba25')
      if model == 'spacing' and f['lamps']:
        canvas.line(
          (x + w * 0.5, y + h * v, x + w * 0.5, y + h * f['lamps'][0][1]), fill='#ffba25', width=2
        )
    if model == 'support':
      for u, z in [(f['top'], 0.059), (f['glass'], 0.182)]:
        canvas.line(
          (x + 0.5 * w * (1 - u), y + h * z, x + 0.5 * w * (1 + u), y + h * z), fill='#ffba25', width=2
        )
    pic = image.crop((x - 93, y - 31, x2 + 93, y2 + 29)).resize((800, 530))
    rows.append((tag, answer, pic))
  board = Image.new('RGB', (1600, 1060))
  for i, (_, _, pic) in enumerate(rows):
    board.paste(pic, (i % 2 * 800, i // 2 * 530))
  board.save(dest / (model + '-' + group + '.jpg'), quality=96)
  return [answer for _, answer, _ in rows]


if __name__ == '__main__':
  src = Path(sys.argv[1])
  other = Path(sys.argv[2])
  second = '--support' in sys.argv
  dest = src / ('support' if second else 'optics')
  dest.mkdir(exist_ok=True)
  results = {}
  for mode in ['spacing', 'support'] if second else ['project', 'center']:
    for group, folder in [
      ('new', src / 'updated'),
      ('previous', other / 'dev'),
      ('pilot', other / 'control'),
    ]:
      results[mode + '-' + group] = study(folder, mode, group)
  (dest / 'rows.json.gz').write_bytes(gzip.compress(json.dumps(results).encode(), mtime=0))
