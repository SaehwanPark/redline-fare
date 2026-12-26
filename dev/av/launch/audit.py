"""Verify Phase 65B from the in-tree samples or archive a fresh capture."""
import gzip
import hashlib
import json
import math
import shutil
import sys
from pathlib import Path

archive = Path('docs/data/av/65b')
root = Path(sys.argv[1]) if len(sys.argv) > 1 else archive
keep = set()


def read(path):
  keep.add(path)
  with (gzip.open if path.suffix == '.gz' else open)(path, 'rb') as file:
    return json.load(file)


def check(path, digest):
  assert hashlib.sha256(path.read_bytes()).hexdigest() == digest, path
  keep.add(path)


def comparison(path, lookup, count):
  items = read(path)
  assert len(items) == count
  for item in items:
    assert sorted(item['xy']) == [0, 1] and item['yx'] == item['xy'][::-1]
    assert len(set(item['hashes'])) == len(item['refs']) == 2
    for key in item['hashes']:
      check(lookup[key], key)


def launch():
  stages = dict(design=['arc', 'cut'], redesign=['anchor', 'slide'],
                implementation=['orbit', 'spline'], final=['still', 'actual'])
  tapes = {}
  for stage, variants in stages.items():
    lookup = {}
    for variant in variants:
      folder = root / stage / variant
      for car in ('r32', 'idr'):
        data = read(folder / (car + '.json'))
        tapes[variant, car] = data
        motion = data['motion']
        assert len(motion) == 55 and len(data['rows']) == 7 and data['id'] == car
        changes = list(zip(motion, motion[1:]))
        jump = max(abs(a[5] - b[5]) for a, b in changes)
        turn = max(2 * math.degrees(math.acos(min(1, abs(sum(x*y for x, y in zip(a[6:], b[6:]))))))
                   for a, b in changes)
        assert jump == data['jump']
        if stage == 'design':
          assert jump > 10
        else:
          assert jump < 10 and turn < 2, (variant, jump, turn)
        for row in data['rows']:
          lookup[row['image']] = folder / (row['name'] + '.jpg')
          check(folder / (row['name'] + '.png'), row['mask'])
          if variant == 'actual':
            assert row['gap'] >= 46 and row['min'] > 0 and row['max'] < 1439
            check(lookup[row['image']], row['image'])
    comparison(root / stage / 'comparison.json', lookup, 5)
  for car in ('r32', 'idr'):
    a, b = tapes['spline', car], tapes['actual', car]
    assert max(abs(x-y) for r, s in zip(a['motion'], b['motion']) for x, y in zip(r, s)) < 1e-9
    assert [i['mask'] for i in a['rows']] == [i['mask'] for i in b['rows']]
    assert b['rows'][-1]['mask'] == tapes['still', car]['rows'][-1]['mask']


def controls():
  result = read(root / 'views/controls.json.gz')
  assert [r['suffix'] for r in result] == ['gpu', 'gl']
  assert all(len(r['speeds']) == 30 and len(r['glances']) == 3 for r in result)
  tapes = []
  for backend, title in [('default', 'WebGPU'), ('fallback', 'WebGPU→WebGL2')]:
    folder = root / 'input' / backend
    runs = {}
    for name in ('input', 'reduced', 'os', 'old', 'start', 'city', 'auto'):
      run = runs[name] = read(folder / (name + '.json.gz'))
      for file, digest in run['photos'].items():
        check(folder / file, digest)
      shots = run['shots']
      assert all(r['backend'] == title for r in shots)
      assert shots[0]['active'] == (name in ('input', 'start', 'city', 'auto'))
      if name == 'old':
        assert not shots[-1]['body'] and shots[-1]['fov'] == 71
      if name == 'auto':
        assert next(r['tick'] for r in shots if not r['active']) == 100
        assert shots[-1]['fov'] == 57
      if name == 'city':
        assert shots[-2]['active'] and not shots[-1]['active']
      if name == 'start':
        assert any(r['rear'] and r['fov'] == 62 for r in shots)
        assert any(r['mode'] == 'hood' for r in shots)
        assert any(r['mode'] == 'cockpit' and not r['body'] for r in shots)
        assert shots[-1]['tick'] == 0 and not shots[-1]['active']
    assert json.loads(runs['reduced']['view'])['reduceMotion']
    rows = runs['input']['rows']
    assert len(rows) == 64 and rows == runs['os']['rows'] == runs['reduced']['rows']
    assert rows[0][0] == 1 and rows[0][7] == 0.16 and not any(r[10] for r in rows)
    tapes.append(rows)
  assert tapes[0] == tapes[1]


def onset(rows, part, threshold=3):
  def valid(r, m):
    if part == 'bar':
      return m['bar'] >= 8
    if part == 'night':
      return r['lit'] and min(m['left'], m['right']) >= 2
    return m['left'] + m['right'] >= threshold
  times = []
  for side in ['far', 'near']:
    ticks = {r['tick'] for r in rows if valid(r, r[side])}
    times.append((min(ticks), min(t for t in ticks if t+2 in ticks and t+4 in ticks)))
  return list(zip(*times))


def sight():
  expected = {'summit': (842, 794), 'night': (150, 150), 'gp': (2, 2), 'city': (2, 2)}
  frames = {}
  for stage in ['assessment', 'height', 'gate', 'gate-gl', 'views', 'views-gl']:
    lookup = {}
    for name in (['summit'] if stage == 'height' else expected):
      folder = root / stage / name
      data = read(folder / 'samples.json.gz')
      rows, trace = data['rows'], data['frames']
      assert len(rows) * 2 == len(trace)
      assert all(t[0] == i+1 for i, t in enumerate(trace))
      assert data['backend'] == ('WebGPU→WebGL2' if stage.endswith('-gl') else 'WebGPU')
      if stage == 'assessment':
        frames[name] = trace, data['shifts']
      ref, shifts = frames[name]
      assert trace == ref[:len(trace)] and data['shifts'] == [k for k in shifts if k <= len(trace)]
      for photo in data['photos']:
        lookup[photo['hash']] = folder / photo['file']
        if stage.startswith('views') or stage == 'gate' and ('brakenear' in photo['tags'] or
                                                            'endnear' in photo['tags']):
          check(lookup[photo['hash']], photo['hash'])
      if stage.startswith('views'):
        assert [p['mode'] for p in data['photos']] == ['hood', 'cockpit', 'rear', 'chase']
        for p in data['photos']:
          m = p['visible']
          assert p['cabin'] == (p['mode'] == 'cockpit') != p['body']
          assert (min(m['left'], m['right']) > 0) == (p['mode'] != 'rear')
          if name == 'city':
            assert (m['bar'] >= 8) == (p['mode'] != 'rear')
        continue
      assert len(trace) == len(ref) and rows[-1]['done']
      first, stable = onset(rows, name, 12 if name == 'gp' else 3)
      if name == 'summit' and stage == 'assessment':
        assert stable == (842, 870)
      elif stage == 'height':
        assert stable == (794, 794)
        steps = [max(abs(a['eyes'][k] - b['eyes'][k]) for a, b in zip(rows, rows[1:]))
                 for k in (0, 1)]
        assert steps[0] < steps[1]
      else:
        assert stable == expected[name] and first[1] <= first[0], (stage, name, first, stable)
      if name == 'gp':
        assert onset(rows, name, 72)[1] == (366, 358)
      if name == 'night':
        assert abs(next(t['gap'] for t in rows if t['lit']) - 10.013) < 0.001
      if name == 'city':
        assert onset(rows, 'bar') == [(2, 2), (20, 2)]
        assert all(min(r[k]['bar'] for k in ('far', 'near')) >= 8 for r in rows if r['brake'] > 0)
    if stage == 'height':
      comparison(root / stage / 'summit/choices.json', lookup, 3)
    elif not stage.startswith('views'):
      comparison(root / stage / 'comparison.json', lookup, 4)
  assert sum(len(trace) for trace, _ in frames.values()) == 2960


def flat():
  for stage in ('final', 'final-gl'):
    for side in ('near', 'far'):
      for car in ('r32', 'idr', 'nsx', 'ae86'):
        name = Path(stage, side, car + '.json')
        data = read(root / 'chase' / name)
        base = json.loads((archive.parent / '65a' / name).read_text())
        assert data['trace'] == base['trace'] and data['shifts'] == base['shifts']
        assert len(data['rows']) == len(base['rows']) == 4
        for row, old in zip(data['rows'], base['rows']):
          for field in ('tick', 'span', 'mask', 'eye', 'gear', 'degrees'):
            assert row[field] == old[field], (name, field)


launch()
controls()
sight()
flat()
if root == archive:
  for relative, digest in read(root / 'diagnostics.json').items():
    check(root / relative, digest)
  assert keep == {p for p in root.rglob('*') if p.is_file() and not p.name.startswith('.')}
if '--archive' in sys.argv:
  assert root.resolve() != archive.resolve()
  for path in keep:
    dest = archive / path.relative_to(root)
    dest.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(path, dest)
print('65B OK · 112 launch masks, 64 flat, 14 starts, 60 switches, 2960 ticks, 32 view changes')
