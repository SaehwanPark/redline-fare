"""Archive only our renders, not the external pictures on the comparison boards.
avpython -B dev/av/cars/audit.py docs/data/av/66a [--save artifacts/av/66a r32 vault]
"""

import gzip
from hashlib import sha256
import json
from pathlib import Path
from shutil import copyfile, copytree
import sys

sys.path[:0] = ['tools/av', 'dev/av/identity']
from judge import verify
from glb import Model


def read(file):
  data = file.read_bytes()
  return json.loads(gzip.decompress(data) if file.suffix == '.gz' else data)


def sha(file):
  return sha256(file.read_bytes()).hexdigest()


def save(root, src, car, winner):
  root.mkdir(parents=True, exist_ok=True)

  def take(path):
    target = root / path
    target.parent.mkdir(parents=True, exist_ok=True)
    copyfile(src / path, target)

  if (src / 'preview.json').exists():
    (root / 'menu').mkdir(exist_ok=True)
    copyfile(src / 'preview.json', root / 'menu/comparison.json')
    for name in ('real.png', 'approx.png'):
      copyfile(src / name, root / 'menu' / name)
  # No comparison JPEGs: they contain external reference pictures.
  for path in src.glob('*/*.json'):
    if path.stem in ('comparison', 'comparison-gl', 'reserve', 'correction', 'validation', 'fit', 'slopes'):
      take(path.relative_to(src))
  for path in src.glob('*/*/shots.json.gz'):
    stage, name = path.parent.relative_to(src).parts
    if stage == 'prior':
      continue
    take(path.relative_to(src))
    data = read(path)
    labels = ['side', 'back']
    if stage == 'final':
      labels = (
        list(data['photos'])
        if name == 'live'
        else ['launch', 'driver', 'stop']
        if name.endswith('-gl')
        else ['launch', 'front', 'side', 'brake', 'driver', 'stop']
      )
    elif stage in ('interior', 'visibility'):
      labels = ['driver', 'wide']
    elif stage == 'coupe':
      labels = ['nose', 'brake', 'side']
    elif stage == 'clearance':
      labels = ['turn', 'stripe', 'wide']
    elif stage == 'sunk':
      labels = ['launch'] if name == 'live' else []
    elif stage == 'correction':
      labels = ['nose', 'back', 'brake']
    for label in labels:
      take(path.parent.relative_to(src) / (label + '.jpg'))
    fit = path.parent / 'fit.json'
    if fit.exists():
      take(fit.relative_to(src))
  for name in ('gpu', 'gl'):
    take('wheels/' + name + '.json.gz')
    if (src / ('load/' + name + '.json')).exists():
      take('load/' + name + '.json')
  for f in (src / 'wheels').glob('*.jpg'):
    if not f.name.startswith('comparison') and not f.name.endswith('.preview.jpg'):
      take(f.relative_to(src))
  if (src / 'lamps').exists():
    for pattern in ('dev-*.jpg', 'control-*.jpg'):
      for f in (src / 'lamps').glob(pattern):
        take(f.relative_to(src))
  for folder in ('dev', 'trial', 'control'):
    origin = src / folder / 'blind'
    if origin.exists():
      for f in ('verdict.json', 'private/register.json', 'private/locked.json', 'ratings.json.gz'):
        take(Path(folder) / 'blind' / f)
  copytree(src / 'valid/blind', root / 'blind', dirs_exist_ok=True)
  report = Model(Path('assets/normalized/av/cars') / (car + '.glb'), True).report
  model = read(Path('src/shared/car-models.json'))[car]
  master = Path('assets/source/cars') / car
  stats = dict(
    car=car,
    chosen=winner,
    master=sha(master / (car + '.blend')),
    contract=read(master / 'contract.json'),
    normalized=report,
    packed=model,
    preview=sha(Path('public/circuits/sports.webp')),
  )
  (root / 'model.json').write_text(json.dumps(stats, indent=2) + '\n')
  files = {
    str(p.relative_to(root)): sha(p)
    for p in sorted(root.rglob('*'))
    if p.is_file() and p != root / 'hashes.json'
  }
  (root / 'hashes.json').write_text(json.dumps(files, indent=2) + '\n')


def check(root):
  entries = read(root / 'hashes.json')
  for f, value in entries.items():
    assert sha(root / f) == value, f
  meta = read(root / 'model.json')
  contract = meta['contract']
  car = meta['car']
  master = Path('assets/source/cars') / car
  assert sha(master / (car + '.blend')) == meta['master'] and contract == read(master / 'contract.json')
  best = list(root.glob('*/' + meta['chosen'] + '/fit.json'))
  assert len(best) == 1
  fit = read(best[0])
  assert fit['source'] == meta['master']
  assert abs(fit['seat'] - contract['cameras']['Eye'][0]) < 0.001 and fit['nearest'] > 0.14
  assert len(fit['cases']) == 60 and all(
    abs(v['touch']) < 0.001 and not v['conflicts'] for v in fit['cases']
  )
  assert read(best[0].parent / 'shots.json.gz')['source'] == meta['normalized']['sha256']
  base = read(root / 'final/live/shots.json.gz')
  assert base['source'] == meta['packed']['sha256']
  for path in root.glob('*/*/shots.json.gz'):
    data = read(path)
    if path.parent.name != 'coupe':
      assert data['trace'] == base['trace'] and data['shifts'] == base['shifts'], path
    for image in path.parent.glob('*.jpg'):
      assert sha(image) == data['photos'][image.stem], image
  for route, suffix, backend in [('gpu', '', 'WebGPU'), ('gl', '-gl', 'WebGPU→WebGL2')]:
    for mode in ('live', 'legacy'):
      record = read(root / 'final' / (mode + suffix) / 'shots.json.gz')
      assert record['backend'] == backend and len(record['trace']) == 376
      rows = {row['label']: row for row in record['rows']}
      for key, row in rows.items():
        assert row['body'] == (mode == 'live')
        if row['tick']:
          assert row['grounded'] == 4
        else:
          assert all(abs(w[1] - s['radius']) < 0.001 for w, s in zip(row['wheels'], contract['wheels']))
        if mode == 'live':
          for wheel in row['wheels']:
            assert abs(wheel[4] - wheel[5]) < 1e-6 and abs(wheel[6]) < 0.001
          if row['inside']:
            assert row['modelSeat'] and abs(row['wheelTurn'] - row['expectTurn']) < 1e-7
            assert abs(row['dialSpeed'] - row['speed']) <= 1 and abs(row['seat'] - fit['seat']) < 0.001
      assert not rows['road']['brake'] and rows['stop']['brake'] and not rows['hood']['inside']
    test = read(root / 'wheels' / (route + '.json.gz'))
    assert test['backend'] == backend and test['requests'] == 3
    assert test['trace'] == base['trace'][:364]
    assert not test['fallback']['body'] and not test['drive']['modelSeat']
    assert test['recover']['tick'] == test['drive']['tick'] == 342 and test['recover']['modelSeat']
    assert test['again']['id'] == car and test['next']['id'] == 'fr_coupe'
  contact = read(root / 'wheels/slopes.json')
  current = [x for x in contact if x['mode'] == 'local']
  assert len(current) == 3 and all(r['patches'] == 4 and max(map(abs, r['miss'])) < 0.001 for r in current)
  for path in root.glob('*/*.json'):
    if path.stem in ('comparison', 'comparison-gl', 'reserve', 'correction', 'validation'):
      for row in read(path):
        assert sorted(row['xy']) == [0, 1] and row['xy'][::-1] == row['yx'] and len(set(row['hashes'])) == 2
  blind = root / 'blind'
  assert not read(blind / 'verdict.json')['development']
  src = read(blind / 'private/cases.json.gz')
  assert (
    not src['dev']
    and src['id'] == car
    and src['model']['shell'] == meta['packed']
    and len(src['cases']) == 10
  )
  shown = read(blind / 'show.json')
  assert all(3000 <= time < 3300 for _, time in shown)
  assert sorted(h for h, _ in shown) == sorted(
    x['sha256'] for x in read(blind / 'private/register.json')['register'].values()
  )
  seen = {
    v['sha256'] for f in root.glob('*/blind/private/register.json') for v in read(f)['register'].values()
  }
  assert seen.issubset(read(blind / 'private/exclusions.json'))
  verify(blind)
  print(
    'Verified',
    car,
    len(entries),
    'files, 60 wheel poses, 12 road contacts, both Chrome paths and stored blind ballot.',
  )


if __name__ == '__main__':
  root = Path(sys.argv[1])
  if '--save' in sys.argv:
    save(root, Path(sys.argv[3]), *sys.argv[4:6])
  check(root)
