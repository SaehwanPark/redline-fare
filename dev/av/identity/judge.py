"""Seal the pixels, get anonymous responses from a separate process, then open the ledger."""

from base64 import b64encode
from io import BytesIO
from pathlib import Path
import gzip
import json
from secrets import SystemRandom
import subprocess
import sys
from tempfile import TemporaryDirectory

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
BLIND = HERE.parent / 'blind'
sys.path.insert(0, str(BLIND))
from protocol import digest, require, seal, inspect, freeze, score, canonical

RNG = SystemRandom()


def encode(p):
  buf = BytesIO()
  Image.fromarray(p).save(buf, format='PNG')
  return buf.getvalue()


def plates(src, label, cases):
  samples = []
  cut = {}
  for case in cases:
    tag = case['tag']
    photo = Image.open(src / (tag + '-image.png')).convert('L')
    mask = np.asarray(Image.open(src / (tag + '-mask.png')).convert('RGB'))
    road = tag.startswith(('day', 'night'))
    if road:
      require(
        case['status']['brake']
        and case['status']['grounded'] == 4
        and case['status']['speed'] > 20
        and not case['status']['inside'],
        'not driving',
      )
      fg = mask[:, :, 2] > 128
    else:
      fg = mask[:, :, 0] < 190
    grey = np.minimum(np.asarray(photo), 254)
    target = np.where(fg, grey, 255).astype('uint8')

    def append(channel, condition, flat, visible=None):
      image = encode(flat if visible is None else visible)
      samples.append((channel, label, condition, 'png', image))
      cut[digest(image)] = encode(flat)

    append('visual', tag, target, grey if road else None)
    if tag.startswith('side'):
      # No edge connected to the rear cluster is visible. Cover both
      # ends symmetrically to avoid a cue about the direction of travel.
      y, x = np.where(fg)
      mid = (int(x.min()) + int(x.max())) / 2
      border = (x.max() - x.min()) * 0.389
      covered = target.copy()
      covered[fg & (np.abs(np.arange(fg.shape[1]) - mid) > border)] = 117
      append('covered', tag, covered)
      append('silhouette', tag, np.where(fg, 7, 255).astype('uint8'))
  return samples, cut


def method(spacing):
  detector = (HERE / 'search.py').read_bytes() + (HERE / 'lenses.py').read_bytes()
  references = (BLIND / 'standards.json').read_bytes() + (HERE / 'shapes.json').read_bytes()
  if spacing:
    detector += (HERE / 'perspective.py').read_bytes() + b'spacing'
    references += (HERE / 'center.json').read_bytes()
  return dict(algorithm=digest(detector), standard=digest(references))


def decide(images, spacing=False):
  sizes = json.loads((BLIND / 'standards.json').read_bytes())
  shapes = json.loads((HERE / 'shapes.json').read_bytes())
  require(shapes.keys() == sizes.keys() and len(sizes) == 18, 'standards')
  ids = list(shapes)
  RNG.shuffle(ids)
  refs = [sizes[i] + shapes[i] for i in ids]
  program = [str(HERE / 'search.py')]
  if spacing:
    aux = json.loads((HERE / 'center.json').read_bytes())
    require(aux.keys() == shapes.keys(), 'incomplete lighting profiles')
    refs = [r + [aux[key]] for r, key in zip(refs, ids)]
    program = [str(HERE / 'perspective.py'), 'spacing']
  source = list(images)
  RNG.shuffle(source)

  def run(pairs, names):
    with TemporaryDirectory() as blank:
      data = json.dumps([pairs, [b64encode(images[f]).decode('ascii') for f in names]])
      result = subprocess.check_output([sys.executable, '-I', *program], input=data.encode(), cwd=blank)
      answers = json.loads(result)
      require(len(answers) == len(names), 'missing answer')
      return dict(zip(names, answers))

  forward = run(refs, source)
  backward = run(refs[::-1], source[::-1])
  detail = {}
  for file, a in forward.items():
    first = a['index']
    second = backward[file]['index']
    code = ids[first] if first is not None else '?'
    require(code == (ids[::-1][second] if second is not None else '?'), 'order effect')
    detail[file] = dict(
      choice=code,
      features=a['features'],
      ranking=[[round(loss, 5), ids[i], metrics] for loss, i, metrics in a['rank']],
    )
  return detail


def verify(root):
  report = json.loads((root / 'verdict.json').read_bytes())
  receipt, lock = report['receipt'], report['lock']
  table = inspect(root, receipt)
  require(table['key'] == json.loads((BLIND / 'key.json').read_bytes()), 'aliases')
  register = table['register']
  omitted = json.loads((root / 'private/exclusions.json').read_bytes())
  require(not set(omitted).intersection(v['sha256'] for v in register.values()), 'reused view')
  require(len(register) == 14 and report['seconds'] == 3, 'sample count')
  spacing = report.get('spacing', False)
  require(type(spacing) is bool, 'method flag')
  for name, d in method(spacing).items():
    require(report[name] == d, 'different ' + name)
  ghosts = []
  for file, entry in register.items():
    full = (root / 'questions' / file).read_bytes()
    obj = Image.open(BytesIO(full))
    require(obj.mode == 'L' and not obj.info and obj.size in ((1200, 600), (1440, 900)), 'not grayscale')
    masked = root / 'private' / Path(file).name
    if obj.width == 1440:
      grey = np.asarray(obj)
      cut = np.asarray(Image.open(masked))
      require((np.where(cut == 255, 255, grey) == cut).all(), 'changed vehicle pixels')
      ghosts.append(str(masked.name))
  require(len(ghosts) == 4, 'chase count')
  images = {
    f: (root / 'private' / Path(f).name).read_bytes()
    if Path(f).name in ghosts
    else (root / 'questions' / f).read_bytes()
    for f in register
  }
  results = decide(images, spacing)
  old = json.loads(gzip.decompress((root / 'ratings.json.gz').read_bytes()))
  require(results == old, 'changed ranking or order')
  answers = json.loads((root / 'private/locked.json').read_bytes())['answers']
  require(answers == {f: dict(choice=x['choice'], free=None) for f, x in results.items()}, 'ballot')
  totals, free = score(root, receipt, lock)
  require(not free and totals == report['result'], 'incorrect summary')
  report_rows(totals, register, results, report['development'])
  return totals


def report_rows(totals, register, results, dev):
  counts = {}
  for f, r in sorted(register.items(), key=lambda i: (Path(i[0]).parent.name, i[1]['case'])):
    answer = results[f]
    name = Path(f).parent.name
    unit = r['case'][:-1] if name == 'visual' else name
    matches = answer['choice'] == r['spec']
    counts[unit] = counts.get(unit, 0) + int(matches)
    print(
      name[0], r['case'], answer['choice'], [(code, round(d, 2)) for d, code, _ in answer['ranking'][:2]]
    )
  count = sum(counts[k] for k in ('front', 'back', 'side', 'day', 'night'))
  chase = counts['day'] + counts['night']
  print(count, '/10', chase, '/4', counts)
  if dev:
    return
  require(
    count >= 8
    and chase >= 3
    and all(counts[k] > 0 for k in ('front', 'back', 'side'))
    and counts['covered'] == 2,
    'visual gate failed',
  )


def main(folder):
  src = folder / 'capture'
  root = folder / 'blind'
  tape = json.loads(gzip.decompress((src / 'cases.json.gz').read_bytes()))
  key = json.loads((BLIND / 'key.json').read_bytes())
  samples, cut = plates(src, tape['id'], tape['cases'])
  # A new random token does not make a repeated view independent.
  excluded = set()
  for earlier in sys.argv[2:]:
    if earlier == '--spacing':
      continue
    old = json.loads((Path(earlier) / 'private/register.json').read_bytes())
    excluded.update(item['sha256'] for item in old['register'].values())
  require(not excluded.intersection(cut), 'reused view from earlier set')
  receipt = seal(root, key, samples)
  (root / 'private/exclusions.json').write_bytes(canonical(sorted(excluded)))
  register = inspect(root, receipt)['register']
  images = {file: cut[entry['sha256']] for file, entry in register.items()}
  for f, image in images.items():
    if digest(image) != register[f]['sha256']:
      (root / 'private' / Path(f).name).write_bytes(image)
  spacing = '--spacing' in sys.argv
  result = decide(images, spacing)
  lock = freeze(
    root, receipt, {f: dict(choice=answer['choice'], free=None) for f, answer in result.items()}
  )
  totals, free = score(root, receipt, lock)
  require(not free, 'no free answer model')
  verdict = dict(
    result=totals,
    receipt=receipt,
    lock=lock,
    development=tape['dev'],
    seconds=3,
    spacing=spacing,
    **method(spacing),
  )
  (root / 'ratings.json.gz').write_bytes(gzip.compress(canonical(result), mtime=0))
  (root / 'verdict.json').write_bytes(canonical(verdict))
  (root / 'private/cases.json.gz').write_bytes((src / 'cases.json.gz').read_bytes())
  verify(root)


if __name__ == '__main__':
  if '--verify' in sys.argv:
    verify(Path(sys.argv[1]))
  else:
    main(Path(sys.argv[1]))
