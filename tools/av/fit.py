"""Blender-side geometric checks on a saved .blend including wheel travel.
blender -b --factory-startup --python-exit-code 1 -P tools/av/fit.py -- folder out.json
"""

import hashlib
import json
from math import radians
from pathlib import Path
import sys

import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree


def poly(objects):
  points, indices, names = [], [], []
  for ob in objects:
    if ob.type != 'MESH':
      continue
    m = ob.data
    n = len(points)
    points += [ob.matrix_world @ v.co for v in m.vertices]
    m.calc_loop_triangles()
    indices.extend((n + a, n + b, n + c) for a, b, c in [t.vertices[:] for t in m.loop_triangles])
    names.extend([ob.name] * len(m.loop_triangles))
  return points, indices, names


def bvh(verts, faces):
  return BVHTree.FromPolygons(verts, faces, all_triangles=True)


def measure(folder):
  spec = json.loads((folder / 'contract.json').read_bytes())
  src = folder / (spec['id'] + '.blend')
  bpy.ops.wm.open_mainfile(filepath=str(src.resolve()), load_ui=False, use_scripts=False)
  bpy.context.view_layer.update()
  objects = bpy.data.objects
  body = objects['Body']
  cabin = objects['Cabin']
  trim = objects['InnerTrim']
  inside = set(trim.children_recursive)
  components = [o for o in body.children_recursive if o not in inside]
  verts, faces, names = poly(components)
  shell = bvh(verts, faces)
  v, f, parts = poly(cabin.children_recursive)
  eye = objects['DriverEye'].matrix_world.translation
  _, _, idx, nearest = bvh(v, f).find_nearest(eye)
  results = []
  for index, w in enumerate(spec['wheels']):
    label = w['label']
    tyre = objects['Tyre_' + label]
    pivot = objects['Steer_' + label].matrix_world.translation
    p, tris, _ = poly([tyre])
    ground = min(point.z for point in p) + spec['ride']
    axle = max(abs(point.x - pivot.x) for point in p)
    radius = max((point.yz - pivot.yz).length for point in p)
    assert abs(ground) < 0.001 and abs(radius - w['radius']) < 0.001 and abs(2 * axle - w['width']) < 0.001
    for x in (-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1) if index < 2 else (0,):
      angle = x * spec['steer']
      turn = Matrix.Rotation(radians(angle), 3, 'Z')
      points = [turn @ (point - pivot) + pivot for point in p]
      for travel in (-0.04, 0, 0.04):
        offset = Vector((0, 0, travel))
        hits = shell.overlap(bvh([point + offset for point in points], tris))
        bad = sorted({names[a] for a, _ in hits})
        results.append(dict(wheel=label, turn=angle, travel=travel, touch=ground, conflicts=bad))

  def span(coord):
    values = [p[coord] for p in verts]
    return max(values) - min(values)

  return dict(
    source=hashlib.sha256(src.read_bytes()).hexdigest(),
    size=[span(1), span(0), max(p.z for p in verts) + spec['ride']],
    nearest=nearest,
    eyeSurface=parts[idx],
    seat=eye.x,
    cases=results,
  )


if __name__ == '__main__':
  source, path = sys.argv[sys.argv.index('--') + 1 :]
  report = measure(Path(source))
  Path(path).write_text(json.dumps(report, indent=2) + '\n')
  bad = [r for r in report['cases'] if r['conflicts']]
  print(
    'SHELL',
    report['size'],
    'EYE',
    report['nearest'],
    report['eyeSurface'],
    'HITS',
    len(bad),
    sorted({n for r in bad for n in r['conflicts']}),
  )
  assert not bad and report['nearest'] > 0.14
