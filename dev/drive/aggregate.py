"""Recheck 57C gate order, rank, lap limits, energy and replay identities."""
import gzip
import hashlib
from itertools import product
import json
from pathlib import Path
import sys

cache = Path('artifacts/drive/57c')
saved = Path('docs/data/drive/57c/field.json.gz')
gates = dict(gp=102, north=407, south=152, down=209, up=209)
sports = ['gc8', 'evo6', 'r32', 'ae86', 'nsx']
legends = ['gt2', 'gt3', 'idr', 'one', 'evo']
fleet = sports + legends + ['ff_compact', 'ff_exec', 'fr_coupe', 'fr_grand',
                            'awd_hatch', 'awd_rally', 'rr_targa', 'rr_classic']
sizes = [2, 4, 6, 8]


def collect():
  data = {}
  for mode in ['solo', 'same', 'mixed', 'grids']:
    rows = data[mode] = []
    for path in sorted((cache / mode).glob('*.json.gz')):
      doc = json.loads(gzip.decompress(path.read_bytes()))
      rows.extend(doc if mode == 'solo' else [doc])
    for row in rows:
      name = row['id']
      if mode == 'grids':
        name += '-' + str(len(row['roster']))
      else:
        name += '-' + row['car']
        if mode != 'solo':
          name += '-' + row['other'] + '-' + str(row['leader'])
      tape = gzip.decompress((cache / mode / (name + '.f64.gz')).read_bytes())
      assert row['input'] == hashlib.sha256(tape).hexdigest(), name
      assert len(tape) == row['ticks'] * 24, name
  return data


def gate_check(r, ticks):
  assert len(ticks) == gates[r['id']]
  assert all(a < b for a, b in zip([0] + ticks, ticks))
  assert ticks[-1] <= r['ticks']


def audit(data):
  solo = data['solo']
  assert len(set(r['key'] for r in solo)) == len(solo) == 90
  assert {(r['id'], r['car']) for r in solo} == set(product(gates, fleet))
  for row in solo:
    gate_check(row, row['gates'])
    assert 0 < row['times'][0] <= row['ticks'] / 120
  for mode in ['same', 'mixed']:
    if mode == 'same':
      pairs = [(c, c) for c in fleet]
    else:
      pairs = list(product(sports, legends)) + list(product(legends, sports))
    expected = set(product(gates, pairs, [0, 1]))
    for row in data[mode]:
      expected.remove((row['id'], (row['car'], row['other']), row['leader']))
      assert row['faults'] == [None, None]
      assert 0 < row['decided'] <= row['ticks']
      for i in range(2):
        gate_check(row, row['gates'][i])
        assert 0 < row['finish'][i] <= row['ticks']
      winner = row['winner']
      if winner == -1:
        assert row['decision'] == 'swap'
      else:
        assert winner == 1 - row['leader'] and row['validPass'] and row['decision'] == 'pass'
        assert row['finish'][winner] < row['finish'][1 - winner]
    assert not expected, expected
  expected = set(product(['gp', 'north', 'south'], sizes))
  for row in data['grids']:
    n, laps = len(row['roster']), row['laps']
    expected.remove((row['id'], n))
    assert row['limit'] == 5 and laps == (5 if n == 8 else 1)
    assert len(row['gates']) == n * (1 + laps * (gates[row['id']] - 1))
    assert row['roster'] == ['r32','evo','ff_compact','one','idr','gc8','gt3','fr_grand'][:n]
    for j, model in enumerate(row['roster']):
      t = row['lines'][j][-1]
      assert abs(row['finish'][j] - t) < 1e-5
      assert row['rank'][j] == 1 + sum(line[-1] < t for line in row['lines'])
      energy = row['energy'][j]
      capacity = {'idr': 165, 'one': 8.4, 'evo': 6}.get(model)
      assert len(energy) == (laps + 1 if capacity else 0)
      for _, remaining, out, regen, loss in energy:
        assert 0 <= remaining <= capacity
        assert abs(capacity - out + regen - loss - remaining) < 1e-6
  assert not expected
  for mode, rows in data.items():
    assert all(r['seed'] == 71 and len(r['input']) == 64 for r in rows)
    print(mode, len(rows), 'runs', sum(r['ticks'] for r in rows), 'ticks',
          sum(r.get('decision') == 'pass' for r in rows), 'passes')


if '--save' in sys.argv:
  records = collect()
  audit(records)
  raw = json.dumps(records, separators=(',', ':')).encode()
  saved.write_bytes(gzip.compress(raw, mtime=0))
else:
  audit(json.loads(gzip.decompress(saved.read_bytes())))
