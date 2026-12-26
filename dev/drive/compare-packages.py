"""Verify that the 62A patch changed only the credit version and its asset references."""
import gzip
from hashlib import sha256
import json
from pathlib import Path
import re
import sys
from zipfile import ZipFile

root = Path('docs/data/drive/62a')


def package(path, proof):
  manifest = json.loads(gzip.decompress((root / proof / 'candidate.json.gz').read_bytes()))
  assert sha256(path.read_bytes()).hexdigest() == manifest['zip'], path
  with ZipFile(path) as bundle:
    assert bundle.namelist() == list(manifest['files'])
    files = {name: bundle.read(name) for name in bundle.namelist()}
  for name, data in files.items():
    assert sha256(data).hexdigest() == manifest['files'][name]['sha256'], name
  return files


def chunks(files):
  result = {}
  for name in files:
    match = re.fullmatch(r'assets/(.+)-[\w-]{8}\.js', name)
    if match:
      key = match[1]
      assert key not in result
      result[key] = Path(name).name
  return result


if not __debug__:
  raise SystemExit('Run this comparison without optimization, so assertions are enabled.')
if len(sys.argv) != 3:
  raise SystemExit('usage: python3 dev/drive/compare-packages.py <1.84.0.zip> <1.84.1.zip>')
before = package(Path(sys.argv[1]), 'published')
after = package(Path(sys.argv[2]), '.')
old = chunks(before)
new = chunks(after)
assert old.keys() == new.keys()
changed = {old[k]: new[k] for k in old if old[k] != new[k]}
assert len(changed) == 6 and old['index'] in changed
identical = 0
for name, data in before.items():
  target = 'assets/' + changed[Path(name).name] if Path(name).name in changed else name
  actual = after.pop(target)
  if name == target and data == actual:
    identical += 1
    continue
  assert name == 'index.html' or target != name
  for left, right in changed.items():
    data = data.replace(left.encode(), right.encode())
  if name == 'assets/' + old['index']:
    assert data.count(b'1.84.0') == 1 and b'[`v`,`1.84.0`]' in data
    data = data.replace(b'1.84.0', b'1.84.1')
  assert data == actual, name
assert identical == 81 and not after
print('81 identical files, 6 renamed chunks, 1 HTML entry, 1 version change')
