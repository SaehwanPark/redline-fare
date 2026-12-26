"""Intersect evaluated tyre and body triangles in Blender at each lock."""

import bpy
from math import radians
from mathutils import Matrix
from mathutils.bvhtree import BVHTree
from pathlib import Path
import json
import sys


def tree(parts):
  vertices = []
  faces = []
  for obj in parts:
    if obj.type != 'MESH':
      continue
    offset = len(vertices)
    transform = obj.matrix_world
    vertices.extend([transform @ v.co for v in obj.data.vertices])
    faces.extend([[idx + offset for idx in face.vertices] for face in obj.data.polygons])
  return BVHTree.FromPolygons(vertices, faces, all_triangles=False, epsilon=0.0002)


def sweep(source):
  spec = json.loads((source / 'contract.json').read_bytes())
  bpy.ops.wm.open_mainfile(filepath=str(source / 'coupe.blend'), load_ui=False, use_scripts=False)
  parts = bpy.data.objects
  body = parts['Body']
  pivots = {w['label']: parts['Steer_' + w['label']] for w in spec['wheels']}
  # Local -X spin moves a point at the top forward. The brake must stay put.
  for label, pivot in pivots.items():
    spinner = parts['Spin_' + label]
    spinner.rotation_euler.x = -0.37
    bpy.context.view_layer.update()
    motion = spinner.matrix_local.to_3x3() @ Matrix.Identity(3).col[2]
    if motion.y <= 0 or parts['Caliper_' + label].parent != pivot:
      raise ValueError('spin sign or brake parent')
    spinner.rotation_euler.x = 0
  wing = parts['Wing']
  stationary = [
    p
    for p in body.children_recursive
    if p not in wing.children_recursive and not p.name.startswith('Upright')
  ]
  shell = tree(stationary)
  for angle in [-12, 0, 12]:
    wing.rotation_euler.x = radians(angle)
    bpy.context.view_layer.update()
    if tree(wing.children_recursive).overlap(shell):
      raise ValueError('wing clearance')
  wing.rotation_euler.x = 0
  samples = []
  for pitch in [0, -0.028]:
    body.rotation_euler.x = pitch
    bpy.context.view_layer.update()
    shell = tree(body.children_recursive)
    for steer in [-spec['steer'], -18, 0, 18, spec['steer']]:
      for label, pivot in pivots.items():
        pivot.rotation_euler.z = radians(steer if label[0] == 'F' else 0)
      bpy.context.view_layer.update()
      for label, pivot in pivots.items():
        tire = tree([parts['Tyre_' + label]])
        if tire.overlap(shell):
          conflicts = [
            o.name for o in body.children_recursive if o.type == 'MESH' and tire.overlap(tree([o]))
          ]
          raise ValueError(f'{label} {steer} {pitch}: {conflicts}')
        # A forward point on the left-lock tyre must turn toward -X.
        direction = pivot.matrix_world.to_3x3() @ Matrix.Identity(3).col[1]
        if label[0] == 'F' and steer and direction.x * steer >= 0:
          raise ValueError('steering sign')
        samples.append([label, steer, pitch, 0])
  return samples


folder, out = sys.argv[sys.argv.index('--') + 1 :]
Path(out).write_text(json.dumps(sweep(Path(folder).resolve())))
