"""Reopen an authoring copy without add-ons or startup scripts before export."""

from pathlib import Path
from math import dist
import sys
import json
import bpy

if bpy.app.version != (5, 3, 1) or bpy.app.build_hash != b'6dba84d904e6':
  raise ValueError('use Blender 5.3.1 build 6dba84d904e6')


def require(ok, why):
  if not ok:
    raise ValueError(why)


def point(node):
  x, y, z = node.matrix_world.translation
  return (x, z, -y)


def validate(spec, kind, source):
  root = bpy.data.objects[kind.title()]
  require(bpy.context.scene.unit_settings.scale_length == 1, 'scale')
  require(root.matrix_world.to_3x3().determinant() > 0, 'reflection')
  require(dist(point(root), (0, 0, 0)) < 1e-6, 'origin')
  images = set()
  for image in bpy.data.images:
    if image.source != 'FILE' or not image.filepath:
      continue
    path = Path(bpy.path.abspath(image.filepath)).resolve()
    require(
      image.filepath == '//' + path.name
      and path.parent == source
      and path.is_file()
      and not image.packed_file,
      'missing or non-portable texture ' + image.filepath,
    )
    images.add(path.name)
    image.reload()
    require(tuple(image.size) == (1024, 1024), 'texture size')
  require(images == {'grain.png', 'finish.png'}, 'texture set')
  for obj in bpy.context.scene.objects:
    scale = obj.matrix_world.to_scale()
    require(
      dist(scale, (1, 1, 1)) < 1e-5 and obj.matrix_world.determinant() > 0, 'transform ' + obj.name
    )
    if obj.type == 'MESH':
      require(obj.data.uv_layers.active and len(obj.data.polygons), 'missing UV ' + obj.name)
  if kind == 'coupe':
    for w in spec['wheels']:
      label = w['label']
      center = w['center']
      pivot = bpy.data.objects['Steer_' + label]
      require(dist(point(pivot), center) < 0.001, 'wheel pivot ' + label)
      require(dist(point(bpy.data.objects['Spin_' + label]), center) < 0.001, 'wheel spin ' + label)
    for name, p in spec['cameras'].items():
      require(dist(point(bpy.data.objects['Camera_' + name]), p) < 0.001, 'camera ' + name)
    front = point(bpy.data.objects['Head_L'])
    rear = point(bpy.data.objects['Brake_R'])
    require(front[0] < 0 < rear[0] and front[2] < 0 < rear[2], 'light direction')
  else:
    for i, station in enumerate(spec['road']):
      require(dist(point(bpy.data.objects[f'Station_{i}']), station[:3]) < 0.001, 'section ' + str(i))


def export(source, target):
  spec = json.loads((source / 'contract.json').read_bytes())
  target.mkdir(exist_ok=True, parents=True)
  for name in ['coupe', 'grade']:
    result = bpy.ops.wm.open_mainfile(
      filepath=str(source / (name + '.blend')), load_ui=False, use_scripts=False
    )
    require('FINISHED' in result, 'open')
    bpy.context.view_layer.update()
    validate(spec, name, source)
    path = target / (name + '.glb')
    ok = bpy.ops.export_scene.gltf(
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
      export_image_format='AUTO',
      export_unused_images=False,
      export_apply=False,
    )
    require('FINISHED' in ok and path.is_file(), 'export')


if __name__ == '__main__':
  source, target = sys.argv[sys.argv.index('--') + 1 :]
  export(Path(source).resolve(), Path(target).resolve())
