"""python3 tools/av/cars.py ID [variant ...] with DRIVE_VIEWS_DIR set for studies.
Without a variant the tracked .blend is reopened twice and checked against the game."""

import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess as sp
import sys
from tempfile import TemporaryDirectory


def run(action, folder, dest):
  blender = os.environ.get('BLENDER_BIN', 'blender')
  cmd = [
    blender,
    '-b',
    '--factory-startup',
    '--python-exit-code',
    '1',
    '-P',
    'tools/av/garage.py',
    '--',
    action,
    str(folder),
    str(dest),
  ]
  result = sp.run(cmd, env={**os.environ, 'PYTHONDONTWRITEBYTECODE': '1'}, capture_output=True)
  if result.returncode:
    raise RuntimeError((result.stdout + result.stderr).decode()[-2100:])


def digest(path):
  return hashlib.sha256(path.read_bytes()).hexdigest()


def main(car, variants):
  if not car.isalnum() and not car.replace('_', '').isalnum():
    raise ValueError('car')
  with TemporaryDirectory() as temp:
    guide = Path(temp)
    sp.run(['node', '--import', 'tsx', 'dev/av/cars/guide.ts', car, temp], check=True)
    if variants:
      base = Path(os.environ['DRIVE_VIEWS_DIR'])
      for variant in variants:
        if not variant.isalpha():
          raise ValueError(variant)
        folder = base / variant
        folder.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(guide / 'contract.json', folder / 'contract.json')
        run('build', folder, variant)
        run('export', folder, folder)
        print(variant, digest(folder / (car + '.glb')), flush=True)
    else:
      source = Path('assets/source/cars') / car
      if json.loads((guide / 'contract.json').read_bytes()) != json.loads(
        (source / 'contract.json').read_bytes()
      ):
        raise ValueError('game guide changed')
      dest = Path('assets/normalized/av/cars')
      run('export', source, guide)
      run('export', source, dest)
      output = car + '.glb'
      if digest(guide / output) != digest(dest / output):
        raise ValueError('different Blender exports')
      print(car, digest(dest / output))


if __name__ == '__main__':
  main(sys.argv[1], sys.argv[2:])
