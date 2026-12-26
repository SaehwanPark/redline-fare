"""Verify the versioned source inventory and decoded-export comparison."""

from hashlib import sha256
import json
from pathlib import Path

root = Path('docs/data/av/64a')


def require(test, reason):
  if not test:
    raise ValueError(reason)


def sha(path):
  return sha256(Path(path).read_bytes()).hexdigest()


def load(path):
  return json.loads(path.read_bytes())


def check():
  evidence = load(root / 'batch.json')
  for path, value in evidence['source'].items():
    require(sha(path) == value, path)
  a, b = evidence['runs']
  require(a == b == evidence['recovery'], 'recovered file mismatch')
  for kind in ['coupe', 'grade']:
    summary = a[kind]
    require(len(summary['sha256']) == 64 and set(summary['images']) == {'grain', 'finish'}, 'output')
    require(max(summary['errorsMM'].values()) < 1 and summary['triangles'] > 0, kind)
  require(set(evidence['faults']) == {'mirror', 'reverse', 'scale', 'offset', 'missing'}, 'faults')
  require(
    set(map(tuple, evidence['steering']))
    == {
      (wheel, steer, pitch, 0)
      for wheel in ('FL', 'FR', 'RL', 'RR')
      for steer in (-35, -18, 0, 18, 35)
      for pitch in (0, -0.028)
    },
    'steering',
  )
  poses = ['profile', 'front', 'brake', 'crest']
  for stage in ['design', 'implementation', 'correction']:
    rows = load(root / (stage + '.json'))
    require(len(rows) == 4, stage)
    for pose, row in zip(poses, rows, strict=True):
      require(sorted(row['xy']) == [0, 1] and row['xy'][::-1] == row['yx'], 'order')
      require(len(set(row['hashes'])) == 2, 'identical')
      for slot in range(2):
        path = root / stage / f'{pose}-{slot}.jpg'
        require(sha(path) == row['hashes'][slot], str(path))
  print('24 candidate images, two clean exports, five faults, 40 wheel clearances')


if __name__ == '__main__':
  check()
