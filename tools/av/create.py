"""blender -b --factory-startup --python-exit-code 1 -P tools/av/create.py -- <loft|panels|shell|tub> <folder>"""

from pathlib import Path
from shutil import copyfile
import json
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
import bpy
from kit import save
import pilot

variant, directory = sys.argv[sys.argv.index('--') + 1 :]
if variant == 'loft':
  from loft import form
elif variant == 'panels':
  from panels import form
elif variant == 'shell':
  from shell import form
elif variant == 'tub':
  from tub import form
else:
  raise ValueError('unexpected variant')
folder = Path(directory).resolve()
source = Path('assets/source/pilot').resolve()
folder.mkdir(exist_ok=True, parents=True)
if folder != source:
  for name in ('grain.png', 'finish.png', 'contract.json'):
    copyfile(source / name, folder / name)
contract = json.loads((folder / 'contract.json').read_bytes())
for name in ('coupe', 'grade'):
  root = pilot.coupe(contract, form, folder) if name == 'coupe' else pilot.grade(contract, folder)
  for image in bpy.data.images:
    if image.source == 'FILE' and image.filepath:
      image.filepath = '//' + Path(image.filepath).name
  save(folder / (name + '.blend'))
