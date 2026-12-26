"""Run two independent Blender sessions, inspect output and test recovery."""

from argparse import ArgumentParser
from json import dumps, loads
from os import environ, replace
from pathlib import Path
from shutil import copy2, copytree, which
from subprocess import run
from tempfile import TemporaryDirectory
from glb import digest, inspect, require

TOOLS = Path(__file__).resolve().parent
PROJECT = TOOLS.parent.parent
SOURCE = PROJECT / 'assets/source/pilot'
STAGE = PROJECT / 'assets/normalized/av/pilot'
BIN = environ.get('BLENDER') or which('blender') or '/Applications/Blender.app/Contents/MacOS/Blender'


def invoke(work, args, failure=None):
  locations = {f'BLENDER_USER_{key}': str(work / key) for key in ('CONFIG', 'SCRIPTS', 'DATAFILES')}
  for folder in locations.values():
    Path(folder).mkdir(exist_ok=True)
  step = run(
    [BIN, '--background', '--factory-startup', '--disable-autoexec', '--python-exit-code', '1', *args],
    cwd=work,
    capture_output=True,
    text=True,
    env={**environ, **locations},
  )
  output = step.stdout + step.stderr
  if failure:
    require(
      step.returncode != 0 and failure in output, 'failed rejection ' + failure + '\n' + output[-850:]
    )
  elif step.returncode:
    raise ValueError(output[-1200:])


def emit(work, failure=None):
  src = work / 'source'
  out = work / 'stage'
  invoke(work, ['-P', TOOLS / 'export.py', '--', src, out], failure)
  if not failure:
    for name in ('finish.png', 'grain.png'):
      copy2(src / name, out / name)
  return out


def faults(work, spec, reference):
  cases = {
    'mirror': ("parts['Coupe'].scale.x=-1", 'reflection'),
    'reverse': ("parts['Coupe'].rotation_euler.z=3.14159265", 'wheel pivot'),
    'offset': ("parts['Steer_FL'].location.x+=.0012", 'wheel pivot'),
    'scale': ('bpy.context.scene.unit_settings.scale_length=.01', 'scale'),
    'missing': (None, 'missing or non-portable texture'),
  }
  source = work / 'source'
  for case, (script, expected) in cases.items():
    if script:
      path = source / 'coupe.blend'
      code = f'import bpy; parts=bpy.data.objects; {script}; bpy.ops.wm.save_as_mainfile(filepath=bpy.data.filepath)'
      invoke(work, [path, '--python-expr', code])
      require(
        digest(path.read_bytes()) != digest((SOURCE / 'coupe.blend').read_bytes()), 'mutation missing'
      )
    else:
      path = source / 'finish.png'
      path.unlink()
    emit(work, expected)
    copy2(SOURCE / path.name, path)
  require(inspect(emit(work), spec) == reference, 'recovery differs')
  return {case: v[1] for case, v in cases.items()}


def build(report, probe):
  report.mkdir(exist_ok=True, parents=True)
  run(['node', '--import', 'tsx', 'dev/av/author/measure.ts', report], cwd=PROJECT, check=True)
  spec = loads((report / 'contract.json').read_bytes())
  require(loads((SOURCE / 'contract.json').read_bytes()) == spec, 'stale guide')
  credits = loads((PROJECT / 'assets-manifest.json').read_bytes())['assets']
  names = {e['path'] for e in credits if e['path'].startswith('assets/source/pilot/')}
  files = {str(p.relative_to(PROJECT)): digest(p.read_bytes()) for p in SOURCE.iterdir() if p.is_file()}
  require(set(files) == names, 'source credit mismatch')
  with TemporaryDirectory() as root:
    runs = []
    for name in ['a', 'b']:
      work = Path(root) / name
      copytree(SOURCE, work / 'source')
      out = emit(work)
      runs.append(inspect(out, spec))
    require(runs[0] == runs[1], 'nonrepeatable GLB')
    sweep = work / 'sweep.json'
    invoke(work, ['-P', TOOLS / 'sweep.py', '--', work / 'source', sweep])
    evidence = dict(source=files, runs=runs, steering=loads(sweep.read_bytes()))
    if probe:
      evidence['faults'] = faults(work, spec, runs[0])
      evidence['recovery'] = inspect(out, spec)
    # Temporary files sit beside the destination so replacing a file is
    # atomic even if Blender's scratch volume differs from the project.
    STAGE.mkdir(exist_ok=True, parents=True)
    with TemporaryDirectory(dir=STAGE) as staging:
      deliver = ['coupe.glb', 'grade.glb', 'grain.png', 'finish.png']
      for name in deliver:
        copy2(out / name, Path(staging) / name)
      for name in deliver:
        replace(Path(staging) / name, STAGE / name)
    (report / 'batch.json').write_text(dumps(evidence, indent=2, sort_keys=True) + '\n')
    for kind, result in runs[0].items():
      print(
        kind,
        result['sha256'],
        result['triangles'],
        'triangles',
        max(result['errorsMM'].values()),
        'mm max',
      )
    print('checks', len(evidence['steering']), 'rejected', len(evidence.get('faults', {})))


if __name__ == '__main__':
  parser = ArgumentParser()
  parser.add_argument('--report', default=Path('artifacts/av/64a'), type=Path)
  parser.add_argument('--faults', action='store_true')
  args = parser.parse_args()
  build(args.report.resolve(), args.faults)
