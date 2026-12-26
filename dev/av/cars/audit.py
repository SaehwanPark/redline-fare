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
    elif stage in ('actuator', 'pivot'):
      labels = ['nose', 'rise', 'return', 'open', 'dawn']
    elif stage == 'seams':
      labels = ['nose', 'stripe', 'side', 'brake', 'back', 'turn']
    elif stage in ('deck', 'tail'):
      labels = ['brake', 'back', 'stripe', 'road', 'stop']
    elif stage in ('skyline', 'hatch'):
      labels = ['front', 'side', 'back', 'brake']
    elif stage == 'coupe':
      labels = ['nose', 'brake', 'side']
    elif stage == 'clearance':
      labels = ['turn', 'stripe', 'wide']
    elif stage == 'sunk':
      labels = ['launch'] if name == 'live' else []
    elif stage in ('correction', 'movement'):
      labels = ['nose', 'back', 'brake']
    for label in labels:
      take(path.parent.relative_to(src) / (label + '.jpg'))
    motion = path.parent / 'motion.json'
    if motion.exists():
      take(motion.relative_to(src))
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
  for group in ('optics', 'support', 'concealed'):
    for f in (src / group).glob('*'):
      if f.name == 'rows.json.gz' or (
        f.suffix == '.jpg' and not f.name.startswith('comparison') and not f.name.endswith('.preview.jpg')
      ):
        take(f.relative_to(src))
  for folder in ('dev', 'trial', 'control', 'updated'):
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


def check_popups(root, selected):
  motion = read(selected / 'motion.json')
  assert motion['sha256'] == read(selected / 'fit.json')['source']
  expected = {'rolled': 50, 'shutter': 8, 'wedged': 30, 'folded': 24}
  for path in root.glob('*/*/motion.json'):
    moving = read(path)['motions']
    assert sorted(moving) == ['Lift_L', 'Lift_R']
    count = 0
    for steps in moving.values():
      assert len(steps) == 33 and steps[0][0] == 0 and steps[-1][0] > 26
      assert all(a[0] < b[0] for a, b in zip(steps, steps[1:]))
      count += sum(len(step[2]) for step in steps)
    assert count == expected.get(path.parent.name, 0), (path, count)
  sample = read(root / 'pivot/arcbox/shots.json.gz')['actuation']
  assert sample[0]['lift'] == sample[-1]['lift'] == 0 and sample[211]['lift'] == sample[511]['lift'] == 1
  assert 0 < sample[26]['lift'] < sample[18]['lift'] < 1
  for name in ['support', 'optics']:
    data = read(root / name / 'rows.json.gz')
    assert len(data) == 6 and all(len(case) == 4 for case in data.values())
    if name == 'support':
      assert all(x['code'] == 'nsx' for x in data['spacing-new'])
      assert all(x['code'] == 'r32' for x in data['spacing-previous'])
      assert not any(x['code'] in ('nsx', 'r32') for x in data['spacing-pilot'])
  assert read(root / 'blind/verdict.json')['spacing'] is True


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
  if car == 'nsx':
    assert abs(fit['size'][2] - contract['height']) < 0.001
    for i, wheel in enumerate(contract['wheels']):
      assert abs(wheel['radius'] - (0.293 if i < 2 else 0.3157)) < 1e-6
    check_popups(root, best[0].parent)
  base = read(root / 'final/live/shots.json.gz')
  assert base['source'] == meta['packed']['sha256']
  for path in root.glob('*/*/shots.json.gz'):
    data = read(path)
    if path.parent.name not in ('coupe', 'skycrest', 'trueno'):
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
          if car == 'nsx':
            angle = 0.47 if key in ('stop', 'hood', 'cockpit', 'steer') else 0
            assert row['lift'] == [angle, angle], (route, key, row['lift'])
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
    if car == 'nsx':
      assert test['again']['lift'] == [0.47, 0.47] and test['next']['lift'] == [None, None]
      loads = read(root / 'load' / (route + '.json'))
      assert loads['backend'] == backend and len(loads['results']) == 11 and len(loads['faults']) == 28
      assert len(loads['lifetime']) >= 2 and all(x == loads['lifetime'][0] for x in loads['lifetime'])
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
  if sys.argv[1] == '--mesh':
    if len(sys.argv) < 3:
      raise ValueError('missing GLB')
    for file in sys.argv[2:]:
      print(file, Model(Path(file), True).report)
    sys.exit(0)
  root = Path(sys.argv[1])
  if '--save' in sys.argv:
    save(root, Path(sys.argv[3]), *sys.argv[4:6])
  check(root)
