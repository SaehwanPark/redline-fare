"""Check the archived comparison files without regenerating any artwork."""
from hashlib import sha256
import json
from pathlib import Path

root = Path('docs/data/av/64b')


def load(name):
  return json.loads((root / f'{name}.json').read_text())


def digest(file):
  return sha256(file.read_bytes()).hexdigest()


def check():
  inventory = load('checks')
  files = inventory['files']
  assert all(digest(root / name) == code for name, code in files.items())
  assert digest(root.parent / '64a/batch.json') == inventory['source']
  for key in ('design', 'implementation', 'correction', 'integration'):
    for row in load(key):
      assert sorted(row['xy']) == [0, 1] and row['xy'] == row['yx'][::-1]
      assert len(set(row['hashes'])) == 2 and set(row['hashes']) <= set(files.values())
  audio = load('listening')
  for key, i in zip('XY', audio['xy']):
    sample = audio['takes'][i]
    assert sample['signal'] == files[key + '.wav'] and abs(sample['matched'] + 23) < .05
  edge, response = (t['windows'] for t in audio['takes'])
  assert edge[1][2] < 1e-6 and response[1][2] > .005
  for name in ('gp','holdout'):
    rows = load(name)
    assert [r[0] for r in rows] == list(range(1,269))
    assert rows[-1][-1] and not rows[251][-1]
  for snap, track in zip(load('feedback'), load('gp')[1::2], strict=True):
    assert [snap[0], snap[2], snap[3], snap[5]] == [track[0], track[5], track[4], track[6]]
  for backend in ('gpu','gl'):
    run = load(backend)
    assert len(run['results']) == 11 and len(run['faults']) == 28
    assert len(run['lifetime']) == 13
    assert all(life == dict(disposed=103, leased=7, maps=2, offsets=[0]*4) for life in run['lifetime'])
    for row in run['results']:
      assert [row['tick'], *row['position'], row['speed'], row['gear'], 1] == load('holdout')[-1]
      assert row['brake'] == 2.6 and row['before']['drive'] > .001 and row['after']['response'] > .001
      assert (row['before']['response'] == 0) == (row['file'] in ['intake.ogg','*'])
    site = load('site-' + backend)
    assert site['speed'] == site['resumed'] == site['returned'] == 50
    assert site['direct'] == site['retry'] == dict(textures=2, impulse=1, terminated=1)
    assert len(site['paths']) == 14 and len(set(r['name'] for r in site['paths'])) == 7
    for r in site['paths']:
      if r['name'].startswith('av/'):
        assert inventory['packed']['public/'+r['name']] == r['sha256']
    for stage in ('before','after'):
      assert site[stage] == files[f'site-{backend}-{stage}.jpg']
  print('64B', len(files), 'files, 2 routes, 22 drives, 26 releases, 56 faults')


if __name__ == '__main__':
  check()
