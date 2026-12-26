"""Blender primitives in the car's frame. All API arguments are in metres.
Each location is relative to its immediate parent. The parent of an axle
carries steering, and its spin child carries the rim and tyre."""

from math import cos, sin, tau
from pathlib import Path
import bpy
import bmesh
from mathutils import Vector


def local(point):
  x, y, z = point
  return (x, -z, y)


def begin():
  bpy.ops.wm.read_factory_settings(use_empty=True)
  scene = bpy.context.scene
  scene.unit_settings.system = 'METRIC'
  scene.unit_settings.scale_length = 1
  scene.render.engine = 'CYCLES'


def mount(name, point=(0, 0, 0), parent=None, data=None):
  if name in bpy.data.objects:
    raise ValueError('duplicate node ' + name)
  obj = bpy.data.objects.new(name, data)
  bpy.context.collection.objects.link(obj)
  obj.parent = parent
  obj.location = local(point)
  if data is None:
    obj.empty_display_type = 'PLAIN_AXES'
    obj.empty_display_size = 0.115
  return obj


def material(name, color, rough=0.35, metal=0, glow=None, maps=None):
  def rgba(rgb):
    return tuple(((rgb >> b & 255) / 255) ** 2.2 for b in (16, 8, 0)) + (1,)

  mat = bpy.data.materials.new(name)
  mat.use_nodes = True
  mat.diffuse_color = rgba(color)
  mat.use_backface_culling = True
  nodes = mat.node_tree.nodes
  shader = nodes.get('Principled BSDF')
  shader.inputs['Base Color'].default_value = rgba(color)
  shader.inputs['Metallic'].default_value = metal
  shader.inputs['Roughness'].default_value = rough
  if glow:
    shader.inputs['Emission Color'].default_value = rgba(glow)
    shader.inputs['Emission Strength'].default_value = 1
  if maps:
    for k, filename in enumerate(('grain.png', 'finish.png')):
      path = Path(maps) / filename
      if not path.is_file():
        raise ValueError('missing finish map')
      tex = nodes.new('ShaderNodeTexImage')
      tex.location = (-690, 270 - k * 385)
      tex.image = bpy.data.images.load(str(path), check_existing=True)
      tex.image.colorspace_settings.name = 'Non-Color' if k else 'sRGB'
      output = tex.outputs['Color']
      if k:
        split = nodes.new('ShaderNodeSeparateColor')
        split.location = (-360, -60)
        mat.node_tree.links.new(output, split.inputs['Color'])
        output = split.outputs['Green']
      mat.node_tree.links.new(output, shader.inputs['Roughness' if k else 'Base Color'])
  return mat


def mesh(
  name, points, faces, mat, parent, *, center=(0, 0, 0), smooth=False, closed=False, bevel=0, uvscale=1
):
  data = bpy.data.meshes.new(name)
  data.from_pydata([local(p) for p in points], [], faces)
  data.update()
  if closed or bevel:
    bm = bmesh.new()
    bm.from_mesh(data)
    if closed:
      bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    if bevel:
      bmesh.ops.bevel(
        bm,
        geom=list(bm.edges),
        offset=bevel,
        segments=4,
        affect='EDGES',
        clamp_overlap=True,
        profile=0.5,
      )
    bm.to_mesh(data)
    bm.free()
    data.update()
  # Project onto the dominant plane per face. Shared vertices may have
  # different coordinates at hard edges and need loop, not vertex, UVs.
  layer = data.uv_layers.new(name='Surface')
  for face in data.polygons:
    if face.area < 1e-11:
      raise ValueError(f'degenerate {name} {face.index}')
    normal = face.normal
    axis = max(range(3), key=lambda i: abs(normal[i]))
    uvaxes = [(1, 2), (0, 2), (0, 1)][axis]
    for loop in face.loop_indices:
      p = data.vertices[data.loops[loop].vertex_index].co
      layer.data[loop].uv = tuple(p[i] / uvscale for i in uvaxes)
    face.use_smooth = smooth or (bevel > 0 and abs(normal[axis]) < 0.99999)
  data.materials.append(mat)
  data.update()
  return mount(name, center, parent, data)


def block(name, point, size, mat, parent, bevel=0, angles=(0, 0, 0)):
  corners = [
    (dx * size[0] / 2, dy * size[1] / 2, dz * size[2] / 2)
    for dz in (-1, 1)
    for dy in (-1, 1)
    for dx in (-1, 1)
  ]
  faces = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
  part = mesh(name, corners, faces, mat, parent, closed=True, bevel=bevel, center=point)
  part.rotation_euler = local(angles)
  return part


def sheet(name, rows, mat, parent, *, flip=False, wrap=False, smooth=True, uvscale=1):
  count = len(rows[0])
  if not all(len(row) == count for row in rows):
    raise ValueError('section vertex count')
  faces = []
  for i in range(len(rows) - 1):
    for j in range(count if wrap else count - 1):
      a = i * count + j
      b = i * count + (j + 1) % count
      face = (a, b, b + count, a + count)
      faces.append(face[::-1] if flip else face)
  return mesh(
    name, [p for row in rows for p in row], faces, mat, parent, smooth=smooth, uvscale=uvscale
  )


def lathe(name, profile, mat, parent, axis=0, center=(0, 0, 0), steps=72):
  # Surface of revolution with concentric grooves and a closed axial profile.
  points = []
  faces = []
  for x, r in profile:
    for j in range(steps):
      a = tau * j / steps
      p = [x, r * cos(a), r * sin(a)]
      points.append(p[-axis:] + p[:-axis] if axis else p)
  for r in range(len(profile)):
    for j in range(steps):
      k = (j + 1) % steps
      a = r * steps
      b = ((r + 1) % len(profile)) * steps
      faces.append((a + j, a + k, b + k, b + j))
  return mesh(name, points, faces, mat, parent, center=center, smooth=True, closed=True)


def rail(name, path, radius, mat, parent, *, steps=10):
  # Parallel transport a local cross-section along a seam or rim.
  rows = []
  tangent = None
  for i, p in enumerate(path):
    normal = (Vector(path[min(i + 1, len(path) - 1)]) - Vector(path[max(i - 1, 0)])).normalized()
    if tangent is None:
      tangent = normal.orthogonal().normalized()
    tangent = (tangent - normal * normal.dot(tangent)).normalized()
    other = normal.cross(tangent)
    rows.append(
      [
        Vector(p) + radius * (cos(tau * j / steps) * tangent + sin(tau * j / steps) * other)
        for j in range(steps)
      ]
    )
  return sheet(name, rows, mat, parent, wrap=True)


def save(path):
  bpy.context.preferences.filepaths.save_version = 0
  bpy.context.view_layer.update()
  bpy.ops.wm.save_as_mainfile(filepath=str(path), compress=True, relative_remap=True)
