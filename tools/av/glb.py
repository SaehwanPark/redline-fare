"""Inspect the exported GLB independently of Blender, before Meshopt packing."""

from hashlib import sha256
import json
from pathlib import Path
from struct import unpack_from
import numpy as np


def require(ok, why):
  if not ok:
    raise ValueError(why)


def digest(data):
  return sha256(data).hexdigest()


def matrix(node):
  require('matrix' not in node, 'baked transform')
  translation = node.get('translation', [0, 0, 0])
  scale = node.get('scale', [1, 1, 1])
  require(max(abs(s - 1) for s in scale) < 1e-6, 'unexpected scale')
  x, y, z, w = node.get('rotation', [0, 0, 0, 1])
  require(abs(x * x + y * y + z * z + w * w - 1) < 1e-5, 'invalid quaternion')
  return np.array(
    [
      [1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y), translation[0]],
      [2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x), translation[1]],
      [2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y), translation[2]],
      [0, 0, 0, 1],
    ],
    dtype=float,
  )


class Model:
  def __init__(self, path, external_maps=False):
    data = path.read_bytes()
    self.hash = digest(data)
    magic, version, size, n, kind = unpack_from('<4sIII4s', data, 0)
    require(magic == b'glTF' and version == 2 and size == len(data) and kind == b'JSON', 'GLB header')
    self.doc = json.loads(data[20 : 20 + n])
    size, kind = unpack_from('<I4s', data, 20 + n)
    self.binary = data[28 + n :]
    require(kind == b'BIN\0' and size == len(self.binary), 'binary chunk')
    self.world = {}
    self.parents = {}

    def walk(idx, parent, transform):
      node = self.doc['nodes'][idx]
      name = node['name']
      require(name not in self.world, 'ambiguous node')
      self.parents[name] = parent
      self.world[name] = transform @ matrix(node)
      for child in node.get('children', []):
        walk(child, name, self.world[name])

    for node in self.doc['scenes'][self.doc.get('scene', 0)]['nodes']:
      walk(node, None, np.eye(4))
    require(len(self.world) == len(self.doc['nodes']), 'orphan node')
    self.geometry = {}
    self.report = {'sha256': self.hash, 'nodes': len(self.world), 'vertices': 0, 'triangles': 0}
    for node in self.doc['nodes']:
      if 'mesh' in node:
        self.read_mesh(node)
    if external_maps:
      require(not self.doc.get('images') and not self.doc.get('textures'), 'unexpected embedded map')
      require(any(m.get('name') == 'Ground' for m in self.doc['materials']), 'no mapped surface')
      self.report['images'] = {}
      return
    images = {}
    for image in self.doc['images']:
      require('bufferView' in image and image['mimeType'] == 'image/png', 'image dependency')
      view = self.doc['bufferViews'][image['bufferView']]
      start = view.get('byteOffset', 0)
      png = self.binary[start : start + view['byteLength']]
      require(png.startswith(b'\x89PNG') and unpack_from('>2I', png, 16) == (1024, 1024), 'image data')
      images[image['name']] = digest(png)
    require(set(images) == {'grain', 'finish'}, 'missing material')
    linked = set()
    for material in self.doc['materials']:
      pbr = material['pbrMetallicRoughness']
      for slot, expected in [('baseColorTexture', 'grain'), ('metallicRoughnessTexture', 'finish')]:
        if slot in pbr:
          index = self.doc['textures'][pbr[slot]['index']]['source']
          require(self.doc['images'][index]['name'] == expected, 'color space link')
          linked.add(expected)
    require(linked == set(images), 'detached texture')
    self.report['images'] = images

  def array(self, index):
    a = self.doc['accessors'][index]
    view = self.doc['bufferViews'][a['bufferView']]
    width = {'VEC2': 2, 'VEC3': 3, 'SCALAR': 1}[a['type']]
    dtype = np.dtype({5126: '<f4', 5121: 'u1', 5123: '<u2', 5125: '<u4'}[a['componentType']])
    step = int(view.get('byteStride', width * dtype.itemsize))
    offset = a.get('byteOffset', 0)
    require(
      offset + step * (a['count'] - 1) + width * dtype.itemsize <= view['byteLength'],
      'truncated accessor',
    )
    return np.ndarray(
      (a['count'], width),
      dtype=dtype,
      buffer=self.binary,
      offset=view.get('byteOffset', 0) + offset,
      strides=(step, dtype.itemsize),
    )

  def read_mesh(self, node):
    name = node['name']
    mesh = self.doc['meshes'][node['mesh']]
    require(len(mesh['primitives']) == 1, 'unexpected primitive count')
    primitive = mesh['primitives'][0]
    require(primitive.get('mode', 4) == 4, 'non-triangle')
    pos, norm, uv = [
      self.array(primitive['attributes'][k]).astype(float) for k in ['POSITION', 'NORMAL', 'TEXCOORD_0']
    ]
    idx = self.array(primitive['indices']).reshape(-1, 3)
    require(len(pos) == len(norm) == len(uv) and len(idx) > 0 and int(idx.max()) < len(pos), 'indices')
    require(all(np.isfinite(a).all() for a in [pos, norm, uv]), 'non-finite attribute')
    require(abs(np.linalg.norm(norm, axis=1) - 1).max() < 0.0001, 'normal length ' + name)
    p, q, r = pos[idx].transpose(1, 0, 2)
    cross = np.cross(q - p, r - p)
    require(np.linalg.norm(cross, axis=1).min() > 1e-11, 'collapsed triangle ' + name)
    require(np.min(np.sum(cross * norm[idx].mean(axis=1), axis=1)) > 0, 'inverted normals ' + name)
    a, b, c = uv[idx].transpose(1, 0, 2)
    u, v = b - a, c - a
    require(np.min(abs(u[:, 0] * v[:, 1] - u[:, 1] * v[:, 0])) > 1e-12, 'collapsed UV ' + name)
    self.report['vertices'] += len(pos)
    self.report['triangles'] += len(idx)
    self.geometry[name] = pos @ self.world[name][:3, :3].T + self.world[name][:3, 3]

  def point(self, name):
    return self.world[name][:3, 3]

  def measure(self, spec, vehicle):
    errors = {}

    def compare(name, actual, target):
      error = float(np.linalg.norm(np.array(actual) - target))
      require(error < 0.001, 'pivot ' + name)
      errors[name] = round(error * 1000, 7)

    root = 'Coupe' if vehicle else 'Grade'
    compare(root, self.world[root], np.eye(4))
    if vehicle:
      for wheel in spec['wheels']:
        label = wheel['label']
        center = np.array(wheel['center'])
        radius = wheel['radius']
        steer, spin, tyre = 'Steer_' + label, 'Spin_' + label, 'Tyre_' + label
        require(self.parents[spin] == steer and self.parents[tyre] == spin, 'pivot hierarchy')
        for key in (steer, spin):
          compare(key, self.point(key), center)
          compare(key + 'Axis', self.world[key][:3, :3], np.eye(3))
        compare('Contact_' + label, self.point('Contact_' + label), center - [0, radius, 0])
        surface = self.geometry[tyre] - center
        compare(tyre, np.max(np.linalg.norm(surface[:, 1:], axis=1)), radius)
      for camera, value in spec['cameras'].items():
        compare(camera, self.point('Camera_' + camera), value)
      for side, sign in [('L', -1), ('R', 1)]:
        for layer, y, z, x in [
          ('Head', -0.273, -2.265, 0.574),
          ('Brake', -0.294, 2.268, 0.497),
          ('Signal_F', -0.296, -2.26, 0.785),
          ('Signal_R', -0.305, 2.249, 0.774),
          ('Reverse', -0.35, 2.27, 0.306),
        ]:
          name = layer + ('_' if not layer.startswith('Signal') else '') + side
          compare(name, self.point(name), [sign * x, y, z])
      compare('Wing', self.point('Wing'), [0, 0.127, 2.046])
      require(self.parents['Airfoil'] == 'Wing' and self.parents['Rim'] == 'Handwheel', 'linkage')
    else:
      deck = self.geometry['Deck']
      for i, station in enumerate(spec['road']):
        x, y, z, left, right = station
        compare('Section' + str(i), self.point(f'Station_{i}'), [x, y, z])
        for ident, dx in [('left', -left), ('center', 0), ('right', right)]:
          target = [x + dx, y, z]
          compare(ident + str(i), deck[np.argmin(np.linalg.norm(deck - target, axis=1))], target)
      require(deck[:, 1].max() > 1 and deck[:, 2].min() == -32, 'grade')
    self.report['errorsMM'] = errors
    return self.report


def inspect(folder, spec):
  return {
    name: Model(folder / (name + '.glb')).measure(spec, name == 'coupe') for name in ['coupe', 'grade']
  }


if __name__ == '__main__':
  import sys

  root = Path(sys.argv[1])
  print(inspect(root, json.loads((root / 'contract.json').read_bytes())))
