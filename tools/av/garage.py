"""Build or reopen an individual Blender master, with no startup files."""

import json
from pathlib import Path
from importlib import import_module
from math import dist
import sys
import bpy

base = Path(__file__).resolve().parent
sys.path.insert(0, str(base))
from kit import begin, mount, save, material
from rig import palette
from export import require, point


def build(folder, spec, variant):
  begin()
  name = spec['id']
  root = mount('Coupe')
  root['model'] = name
  root['source'] = 'Original'
  body = mount('Body', parent=root)
  waist = mount('Coach', (0, -spec['ride'], 0), body)
  for view, p in spec['cameras'].items():
    mount('Camera_' + view, p, body)
  m = palette(None)
  m.update(
    liner=material('Felt', 0x101218, 0.94),
    dark=material('BlackChrome', 0x383B45, 0.21, 0.69),
    reflector=material('Reflector', 0xDFD8C8, 0.19, 0.43),
    gasket=material('Gasket', 0x090D11, 0.44),
    lacquer=material('LensShell', 0x6F0711, 0.116, 0.31),
    fabric=material('Suede', 0x424655, 0.91),
    lens=material('Optic', 0x475967, 0.117, 0.43),
    trim=material('Satin', 0x41444B, 0.41, 0.12),
    gloss=material('Enamel', 0x090C12, 0.127, 0.41),
  )
  module = import_module(name + '.model')
  module.assemble(spec, root, body, waist, m, variant)
  save(folder / (name + '.blend'))


def emit(source, output, spec):
  name = spec['id']
  bpy.ops.wm.open_mainfile(filepath=str(source / (name + '.blend')), load_ui=False, use_scripts=False)
  bpy.context.view_layer.update()
  objects = bpy.data.objects
  require(bpy.context.scene.unit_settings.scale_length == 1, 'unit')
  require(objects['Coupe']['model'] == name, 'wrong car')
  require(dist(point(objects['Body']), (0, 0, 0)) < 1e-6, 'body origin')
  for obj in bpy.context.scene.objects:
    require(
      obj.matrix_world.determinant() > 0 and dist(obj.matrix_world.to_scale(), (1, 1, 1)) < 1e-5,
      'transform ' + obj.name,
    )
    if obj.type == 'MESH':
      require(obj.data.uv_layers.active and len(obj.data.polygons), 'UV ' + obj.name)
  for w in spec['wheels']:
    for prefix in ('Steer_', 'Spin_'):
      part = objects[prefix + w['label']]
      require(dist(point(part), w['center']) < 0.001, part.name)
    require(objects['Spin_' + w['label']].parent.name == 'Steer_' + w['label'], 'spin')
  for key, pos in spec['cameras'].items():
    require(dist(point(objects['Camera_' + key]), pos) < 0.001, key)
  for side, sign in [('L', -1), ('R', 1)]:
    for prefix, direction in [('Head_', -1), ('Brake_', 1), ('Signal_F', -1), ('Signal_R', 1)]:
      x, _, z = point(objects[prefix + side])
      require(x * sign > 0 and z * direction > 0, 'lens orientation')
  output.mkdir(parents=True, exist_ok=True)
  path = output / (name + '.glb')
  result = bpy.ops.export_scene.gltf(
    filepath=str(path),
    export_yup=True,
    export_format='GLB',
    export_texcoords=True,
    export_normals=True,
    export_materials='EXPORT',
    export_extras=True,
    export_cameras=False,
    export_lights=False,
    export_animations=False,
    export_skins=False,
    export_image_format='NONE',
    export_apply=False,
  )
  require('FINISHED' in result and path.is_file(), 'export')


if __name__ == '__main__':
  action, directory, opt = sys.argv[sys.argv.index('--') + 1 :]
  source = Path(directory).resolve()
  spec = json.loads((source / 'contract.json').read_bytes())
  if action == 'build':
    build(source, spec, opt)
  elif action == 'export':
    emit(source, Path(opt).resolve(), spec)
  else:
    raise ValueError(action)
