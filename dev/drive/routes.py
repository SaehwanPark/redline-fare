"""Run independent driving fixtures without sharing a physics world."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import os
import json
from itertools import product
import subprocess
import sys

routes = ['gp', 'north', 'south', 'down', 'up']
run = sys.argv[1]
folder = Path(os.getenv('REDLINE_VIEWS_DIR', 'artifacts/drive/57c/' + run))
folder.mkdir(parents=True, exist_ok=True)
jobs = int(os.getenv('JOBS', '6'))

def drive(case):
  log = folder / ('-'.join(case) + '.log')
  with log.open('w') as sink:
    result = subprocess.run(['node', '--import', 'tsx', 'dev/drive/' + script + '.ts', *case],
                            env={**os.environ, 'REDLINE_VIEWS_DIR': str(folder)},
                            stdout=sink, stderr=subprocess.STDOUT)
  print(*case, 'failed' if result.returncode else 'OK', flush=True)
  return result.returncode

if run == 'solo':
  script = 'solo'
  cases = [('--route=' + r,) for r in routes]
elif run == 'grids':
  script = 'mixed-races'
  cases = list(product(routes[:3], ['2','4','6','8']))
elif run in ['same', 'mixed']:
  script = 'battle-fleet'
  roster = json.loads(subprocess.check_output([
    'node', '--import', 'tsx', '--input-type=module', '-e',
    "import {fleet,legends,sports} from './src/shared/fleet.ts';console.log(JSON.stringify({fleet,legends,sports}))"
  ]))
  cars = roster['fleet'] if run == 'same' else roster['sports'] + roster['legends']
  cases = list(product(routes, cars, [run]))
else:
  raise ValueError(run)
with ThreadPoolExecutor(jobs) as pool:
  failures = sum(bool(code) for code in pool.map(drive, cases))
print(run, len(cases), failures)
sys.exit(bool(failures))
