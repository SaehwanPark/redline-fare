"""Check archived 62A results or a fresh candidate run against the same ZIP."""
import gzip
from hashlib import sha256
from itertools import product
import json
import math
from pathlib import Path
import sys

archive = Path('docs/data/drive')
baseline = archive / '62a/published'
fresh = len(sys.argv) > 1
folder = Path(sys.argv[1]) if fresh else archive / '62a'
if not __debug__:
  raise SystemExit('Run this audit without optimization, so assertions are enabled.')


def read(name, root=folder):
  return json.loads(gzip.decompress((root / (name + '.json.gz')).read_bytes()))


manifest = read('62a/candidate', archive)
files = manifest['files']
inputs = read('inputs')
assert inputs['zip'] == manifest['zip']
assert len(files) == 88 and sum(f['bytes'] for f in files.values()) == manifest['static']
assert manifest['static'] <= 20 * 1024 ** 2 and manifest['bytes'] <= 50_000_000
if fresh:
  current = json.loads((folder / 'candidate.json').read_bytes())
  assert current == {**manifest, 'revision': current['revision']}
  assert sha256((folder / 'sample.zip').read_bytes()).hexdigest() == manifest['zip']
  assert read('restore/restore') == read('61b/restore', archive)
  for path, entry in files.items():
    assert sha256((folder / 'site' / path).read_bytes()).hexdigest() == entry['sha256']
  manifest = current
public = read('candidate', baseline)
assert public['version'] == '1.84.0' and manifest['version'] == '1.84.1'
assert read('inputs', baseline) == {**inputs, 'zip': public['zip']}
published = read('61d/live', archive)['published']
base = 'https://saehwanpark.github.io/drive-lets-drive/'
assert published['site'] == base and published['files'] == len(files)
expected = {base + name: entry for name, entry in public['files'].items()}
expected[base] = public['files']['index.html']
for response in published['checks']:
  assert response == {'url': response['url'], **expected.pop(response['url'])}
assert not expected


def check_site(root, build):
  first = read('61d/fresh', archive) if root == baseline else read('fresh', root)
  assert len(first) == 2 and {p['name'] for p in first} == {'gpu', 'gl'}
  for profile in first:
    assert not profile['errors']
    assert sum(r[1] for r in profile['resources']) == profile['total'] <= 20_000_000
    if root != baseline:
      confirm(profile['receipt'], build)
      for name, transferred, _, decoded in profile['resources']:
        assert name in profile['receipt']['files'] and transferred > 0
        assert decoded == build['files'][name]['bytes']
        assert not name.startswith(('audio/', 'circuits/', 'assets/cockpit-'))
  site = read('site', root / 'local' if fresh and root == folder else root)
  assert site['files'] == len(build['files'])
  paths = {r['prefix'].rsplit('-', 3)[0] for r in site['rows']}
  assert 'drive-lets-drive' in paths and len(paths) == (1 if root == baseline else 2)
  expected = set(product(paths, ['gpu', 'gl'], ['ko', 'en']))
  for row in site['rows']:
    path, engine, language, width = row['prefix'].rsplit('-', 3)
    expected.remove((path, engine, language))
    assert int(width) in (800, 1440, 1920)
    assert row['build'] == 'v' + build['version'] and not row['errors']
    assert set(row['initial']) <= set(row['seen']) <= build['files'].keys()
    assert {'index.html', 'LICENSE', 'circuits/gp.json', 'circuits/haruna.json'} <= set(row['seen'])
    assert row['ghost'] == 31094 and row['draws']['webgpu' if engine == 'gpu' else 'webgl2'] > 0
  assert not expected


def confirm(receipt, build):
  for key in ['zip', 'version', 'revision']:
    assert receipt[key] == build[key]
  assert 'index.html' in receipt['files']
  for name, digest in receipt['files'].items():
    assert build['files'][name]['sha256'] == digest, name


def tape(name, ref):
  if fresh:
    data = gzip.decompress((folder / (name + '.f64.gz')).read_bytes())
    assert sha256(data).hexdigest() == ref['input'], name


def index(rows):
  result = {(row['route'], row['car']): row for row in rows}
  assert len(result) == len(rows)
  return result


previous = index(read('58b/earn-gpu', archive)['rows'])
cars = {car for route, car in previous}
gates = dict(gp=102, north=407, south=152, down=209, up=209)
assert len(cars) == 18 and set(previous) == set(product(gates, cars))
references = {}
for route, count in gates.items():
  for ref in read('solo/' + route):
    key = route, ref['car']
    assert key not in references and ref['id'] == route and ref['seed'] == 71
    if route in ('down', 'up'):
      assert ref['pilotSeed'] == 41001
    assert ref['clean'] == 1 and ref['firstFault'] is None and ref['failedAt'] == -1
    ticks = ref['gates']
    assert len(ticks) == count and all(a < b for a, b in zip([0] + ticks, ticks))
    assert ticks[-1] == ref['ticks'] == previous[key]['ticks']
    assert ref['times'] == [previous[key]['time']]
    tape('solo/' + '-'.join(key), ref)
    references[key] = ref
assert references.keys() == previous.keys()
assert len({v['key'] for v in references.values()}) == 90


def check_laps(engine, root, build):
  laps = read('laps-' + engine, root)
  confirm(laps['receipt'], build)
  assert not laps['errors'] and laps['gl'] == (engine == 'gl') and laps['total'] == 90
  rows = index(laps['rows'])
  assert rows.keys() == references.keys()
  identities = set()
  for key, row in rows.items():
    ref = references[key]
    for field in ['input', 'key', 'path', 'ticks', 'record', 'ghost', 'clean']:
      assert row[field] == ref[field], (key, field)
    assert row['gates'] == len(ref['gates']) and row['finish'] == ref['ticks']
    prize = row['trophy']
    assert (prize['route'], prize['car']) == key and prize['count'] == 1
    assert prize['firstSeconds'] == prize['bestSeconds'] == row['time'] == ref['times'][0]
    (finish,) = prize['finishes']
    assert finish[1:] == [prize['firstAt'], row['time']]
    identities.add(finish[0])
  assert len(identities) == 90
  print(engine, len(rows), 'trophies', sum(r['ticks'] for r in rows.values()), 'ticks',
        sum(r['gates'] for r in rows.values()), 'gates')


def check_chain(engine, root, build):
  chain = read('chain-' + engine, root)
  confirm(chain['receipt'], build)
  confirm(chain['reopened'], build)
  wait = engine == 'gl'
  assert not chain['errors'] and chain['gl'] == wait
  city, restored = chain['city'], chain['restored']
  race, duel = chain['race'], chain['duel']
  prior = json.loads(read('61a/saves', archive)[2]['backup'])
  trip, = inputs['city']['trips']
  assert inputs['city']['seed'] == 20261219
  stops = {**inputs['city']['milestones'], 'settled': len(inputs['city']['frames'])}
  assert [(p['phase'], p['index']) for p in city['phases']] == list(stops.items())
  assert city['progress'] == restored['progress'] == trip['progression']
  assert city['progress']['wallet'] == prior['progress']['wallet'] + trip['report']['totalPayout']
  assert city['progress']['completedCalls'] == prior['progress']['completedCalls'] + 1
  assert 0 < city['peak'] <= 100 and city['speed'] > city['reduced']
  assert (city['practice'], race['mid']['view'], duel['mid']['view']) == ('chase', 'hood', 'cockpit')
  assert restored['settings']['language'] == ('en' if wait else 'ko')
  assert restored['settings']['waitForFinish'] == wait
  course = inputs['duels'][int(wait)]
  assert race['roster'] == inputs['roster'] and duel['roster'] == ['evo', 'ff_compact']
  assert duel['name'] == course['route'] == ('up' if wait else 'down')
  for run, ref in [(race, inputs['race']), (duel, course)]:
    tape(run['name'], ref)
    assert run['input'] == ref['input'] and ref['seed'] == 71
    mid, end, first, final = (run[k] for k in ['mid', 'end', 'first', 'final'])
    assert end['clean'] == 1 and end['finish'] == ref['finish'][0]
    assert end['ticks'] == math.ceil(end['finish'])
    assert first['watching'] == wait and bool(first['title']) != wait
    assert final['blocked'] and not any(final['faults']) and final['receipt'] == 'first'
    if wait or run is race:
      assert final['finish'] == ref['finish'] and final['ticks'] == ref['ticks']
    passes = mid['gates'] + end['gates']
    if run is race:
      assert passes == [p for p in ref['gates'] if p[0] <= end['ticks']]
      assert final['rank'] == ref['rank'] and sorted(final['rank']) == list(range(1, 9))
    else:
      for i in range(2):
        assert [t for t, j, _ in passes if i == j] == [t for t in ref['gates'][i] if t <= end['ticks']]
      assert mid['cross'] == ref['cross'] < mid['clear'] == ref['clear']
      assert mid['pass'] == ref['valid'] == mid['clear'] + 119
      assert final['valid'] and final['winner'] == 0 and final['decision'] == 'pass'
      assert final['decided'] == end['ticks'] == ref['decided']
      if not wait:
        assert final['finish'][1] == -1 and first['blocked']
  prizes = restored['trophies']
  assert len(prizes) == 5 and prizes[:3] == prior['trophies']
  assert prizes[3:] == [item['t'] for item in restored['slots']]
  for slot, group, position in zip(restored['slots'], ('sports', 'legends'), ('50%', '100%')):
    image = slot['image']
    assert image['path'] == '/circuits/' + group + '.webp' and image['top'] == position
    assert image['label'] in slot['detail'] and image['size'] == [720, 1600]
  for run, prize in [(race, prizes[3]), (duel, prizes[4])]:
    assert prize['car'] == run['roster'][0] and prize['count'] == 1
    assert prize['route'] == ('gp' if run is race else course['route'])
    assert prize['firstSeconds'] == prize['bestSeconds'] == run['end']['seconds']
  old = {r['name']: r for r in read('61b/restore', archive)}
  personal = [old[engine + '-' + track + '-ff_compact'] for track in ('gp', 'haruna')]
  assert restored['before'] == [personal[0]['current']]
  assert restored['after'] == [r['current'] for r in personal]
  assert restored['ghosts'] == [dict(id=track, bytes=r['bytes'], time=r['time'])
                                for track, r in zip(('gp', 'haruna'), personal)]
  print(engine, 'wallet', city['progress']['wallet'], 'rank', race['final']['rank'][0],
        course['route'], 'pass', course['valid'], 'won', course['decided'], 'saved', len(prizes))


def check_timing(engine, root, build, cockpit):
  group = 'timing' if cockpit else 'chase'
  routes = ['mix-south-8', 'duel-down']
  if cockpit:
    routes += ['mix-gp-8', 'mix-north-8', 'duel-up']
  for route in routes:
    data = read(group + '/' + route + '-' + engine + '-60', root)
    confirm(data['receipt'], build)
    s, extra, samples = data['summary'], data['extras'], data['samples']
    assert not data['errors'] and s['backend'] == ('WebGPU' if engine == 'gpu' else 'WebGPU→WebGL2')
    assert s['route'] == route and s['viewport'] == [1440, 900, 1]
    assert s['view'] == ('cockpit' if cockpit else 'chase')
    assert s['stage'] == 'late_night' and s['moved'] > 480
    pair = ['evo', 'ff_compact' if cockpit else 'r32']
    assert s['roster'] == (inputs['roster'] if route.startswith('mix') else pair)
    assert len(extra) == 4 * s['frames'] and len(samples) == 3 * s['frames']
    assert samples[-2] - s['begin'] == s['ticks'] >= 7200
    native, internal, scale, voices = [extra[i::4] for i in range(4)]
    assert min(native) > 0 and 0 < min(voices) <= max(voices) <= 16
    assert 0 < min(scale) <= max(scale) <= 1
    assert [max(a, b) for a, b in zip(native, internal)] == samples[2::3]
    intervals = sorted(samples[0::3])
    assert math.isclose(sum(intervals), s['elapsed']) and s['elapsed'] >= 60000
    for name, q in [('p95', .95), ('p99', .99), ('max', 1)]:
      assert round(intervals[math.ceil(s['frames'] * q) - 1], 3) == s[name]
    assert s['p95'] <= 17 and s['p99'] <= 33.4 and max(samples[2::3]) == s['peak'] <= 100
    print(engine, s['view'], route, 'calls', max(native), max(internal), 'scale', min(scale), max(scale),
          'voices', min(voices), max(voices), 'longest', s['max'])


def check_meters(root, build):
  profiles = read('meters', root)
  groups = {(m['gl'], m['hz']): m for m in profiles}
  assert len(profiles) == 4 and set(groups) == set(product([False, True], [20, 60]))
  for (gl, hz), m in groups.items():
    confirm(m['receipt'], build)
    assert not m['errors'] and m['fault'] == 'vehicle' and m['failed'] == 578
    rows = m['rows']
    assert rows == groups[not gl, hz]['rows'] and len(rows) == hz * 6 + 1
    assert m['updates'] == sum(r[1] == i for i, r in enumerate(rows)) == 121
    assert m['held'] == sum(r[3] != r[6] for r in rows)
    assert max(abs(r[8]) for r in rows) > .01
    for i, row in enumerate(rows):
      tick, source = row[:2]
      assert tick == 6 + i * (120 // hz) and source == i - i % (hz // 20)
      assert 0 <= tick - rows[source][0] <= 4
      assert row[5:8] == rows[source][2:5]
    if hz == 60:
      assert [r[2:] for r in rows[::3]] == [r[2:] for r in groups[gl, 20]['rows']]
      assert max(abs(r[2] - r[5]) for r in rows) == 27
      assert max(abs(r[3] - r[6]) for r in rows) == 454
      assert all(r[4] == r[7] for r in rows)
    print('gl' if gl else 'gpu', hz, 'Hz, cockpit', len(rows), 'HUD', m['updates'],
          'frames with older RPM', m['held'])


for root, build in [(baseline, public), (folder, manifest)]:
  print(build['version'], build['zip'])
  check_site(root, build)
  for renderer in ('gpu', 'gl'):
    check_laps(renderer, root, build)
    check_chain(renderer, root, build)
    check_timing(renderer, root, build, True)
    if root == folder:
      check_timing(renderer, root, build, False)

check_meters(folder, manifest)
