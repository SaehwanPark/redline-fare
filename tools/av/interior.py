"""Driver coordinates in metres from the eye. The dial faces are live in Three."""

from math import cos, sin, pi, tau
from kit import block, lathe, material, mount, rail
from surface import steps


def cabin(spec, body, m, panel, revision=None, spokes=(0.09, pi - 0.09, pi * 1.5), pillar=None):
  eye = spec['cameras']['Eye']
  center = -eye[0]
  half = spec['halfWidth'] - 0.103
  point = mount('DriverEye', eye, body)
  group = mount('Cabin', parent=point)
  m.update(
    needle=material('Needle', 0xED6835, 0.4, 0, 0xDE4218),
    detail=material('Scale', 0x798B90, 0.37, 0.05, 0x6F7D7E),
    cloth=material('Weave', 0x383944, 0.8),
    stitch=material('Thread', 0x7B7374, 0.67),
    display=material('Digits', 0x6DA4A7, 0.33, 0, 0x3D777B),
  )
  trim = mount('InnerTrim', parent=group) if revision else group
  for i, s in enumerate([-1, 1]):
    tag = str(i)
    x = center + s * half
    # Keep the side trim outside the swept near plane in both seating hands.
    if pillar:
      pillar.side(trim, m, x, s, tag)
    else:
      rail(
        'FrontPillar' + tag,
        [
          (x - s * 0.185, 0.146, -0.249),
          (x - s * 0.137, 0.089, -0.374),
          (x - s * 0.05, -0.146, -0.733),
          (x, -0.342, -1.052),
        ],
        0.043,
        m['seat'],
        trim,
        steps=18,
      )
      rail(
        'Sash' + tag,
        [
          (x - s * 0.204, 0.13, -0.25),
          (x - s * 0.158, 0.078, -0.37),
          (x - s * 0.071, -0.153, -0.73),
          (x - s * 0.026, -0.337, -1.045),
        ],
        0.013,
        m['seal'],
        trim,
      )
    if not getattr(pillar, 'continuous', False):
      rail(
        'Overhead' + tag,
        [(x - s * 0.185, 0.145, -0.25), (x - s * 0.154, 0.156, 0.29), (x - s * 0.126, 0.084, 0.73)],
        0.039,
        m['liner'],
        trim,
      )
    block('Card' + tag, (x, -0.485, -0.04), (0.09, 0.39, 1.49), m['seat'], trim, 0.029)
    block('Rest' + tag, (x - s * 0.065, -0.53, 0.04), (0.09, 0.073, 0.655), m['cloth'], trim, 0.029)
    block('Buckle' + tag, (x - s * 0.046, -0.415, -0.27), (0.037, 0.042, 0.134), m['dark'], trim, 0.014)
    rail(
      'Seam' + tag,
      [(x - s * 0.043, -0.327, z) for z in [-0.729, -0.192, 0.179, 0.582]],
      0.004,
      m['stitch'],
      trim,
    )
    x = center + s * abs(eye[0])
    block('Cushion' + tag, (x, -0.685, 0.004), (0.454, 0.123, 0.428), m['cloth'], group, 0.05)
    block(
      'Bolster' + tag, (x, -0.377, 0.314), (0.492, 0.641, 0.138), m['seat'], group, 0.057, (-0.142, 0, 0)
    )
    for n in [-1, 1]:
      block(
        'Roll' + tag + str(n),
        (x + 0.198 * n, -0.407, 0.204),
        (0.096, 0.479, 0.168),
        m['fabric'],
        group,
        0.034,
        (-0.219, 0, 0),
      )
    block(
      'Restraint' + tag, (x, -0.048, 0.357), (0.272, 0.22, 0.124), m['cloth'], group, 0.045, (-0.083, 0, 0)
    )
  if spec['id'] == 'nsx':
    block('Lining', (center, 0.15, 0.038), (half * 1.49, 0.013, 0.579), m['liner'], trim, 0.005)
  else:
    block('Lining', (center, 0.185, 0.18), (half * 1.62, 0.071, 0.921), m['liner'], trim, 0.021)
  block('Tunnel', (center, -0.758, -0.22), (0.284, 0.205, 1.085), m['seat'], group, 0.037)
  rail('Shifter', [(center, -0.67, -0.28), (center, -0.56, -0.305)], 0.011, m['rim'], group)
  block('Knob', (center, -0.549, -0.311), (0.054, 0.074, 0.056), m['seat'], group, 0.024)
  # Three-dimensional rim, spoke rake and seams. The rotation is around
  # local Z once the tilted steering column has been exported to +Y up.
  column = mount(
    'Column',
    (0, -spec['drop'] + (0.036 if revision == 'reach' else 0), -0.459 if revision == 'reach' else -0.405),
    group,
  )
  column.rotation_euler.x = -0.285
  wheel = mount('Handwheel', parent=column)
  radius = spec['rim'] - 0.014
  rail(
    'Rim',
    [(radius * cos(t), radius * sin(t), 0) for t in steps(116, 0, tau)],
    0.017,
    m['seat'],
    wheel,
    steps=16,
  )
  rail(
    'Thread',
    [((radius - 0.011) * cos(t), (radius - 0.011) * sin(t), 0.0124) for t in steps(118, 0, tau)],
    0.0014,
    m['stitch'],
    wheel,
    steps=6,
  )
  for j, a in enumerate(spokes):
    block(
      'WheelSpoke' + str(j),
      (0.101 * cos(a), 0.101 * sin(a), -0.011),
      (0.137, 0.039, 0.038),
      m['seat'],
      wheel,
      0.015,
      (0, 0, a),
    )
    block(
      'InsetSpoke' + str(j),
      (0.098 * cos(a), 0.098 * sin(a), 0.007),
      (0.078, 0.016, 0.007),
      m['trim'],
      wheel,
      0.003,
      (0, 0, a),
    )
  lathe(
    'Horn',
    [(-0.048, 0.001), (-0.051, 0.042), (-0.017, 0.065), (0.006, 0.06), (0.017, 0.051), (0.02, 0.001)],
    m['seal'],
    wheel,
    axis=2,
  )
  lathe(
    'HornRing', [(0.012, 0.032), (0.017, 0.033), (0.021, 0.032), (0.021, 0.03)], m['dark'], wheel, axis=2
  )
  mount('Speedometer', (-0.108, -0.292, -0.566), group)
  mount('Tachometer', (0.108, -0.292, -0.566), group)
  panel(spec, trim, m, center, half)
  if revision:
    # A back stop behind the dash, sill and arch surrounds. Only the
    # driver can see the upper trim and the body-specific instrument pod.
    block('Bulkhead', (center, -0.594, -0.819), (half * 2.09, 0.521, 0.098), m['liner'], trim, 0.029)
    block('Carpet', (center, -0.873, -0.167), (half * 2, 0.086, 1.551), m['liner'], trim, 0.032)
    block('WindshieldRail', (center, -0.363, -0.958), (half * 2.14, 0.098, 0.374), m['seat'], trim, 0.038)
    for n, s in enumerate([-1, 1]):
      x = center + s * half
      if not pillar:
        rail(
          'PillarFoot' + str(n),
          [(x - s * 0.048, -0.16, -0.741), (x, -0.342, -1.052), (x, -0.398, -1.067)],
          0.052,
          m['seat'],
          trim,
          steps=20,
        )
      if not getattr(pillar, 'continuous', False):
        rail(
          'PillarTop' + str(n),
          [
            (x - s * 0.125, 0.153, 0.244),
            (x - s * 0.17, 0.141, -0.165),
            (x - s * 0.19, 0.119, -0.256),
            (x - s * 0.105, 0.003, -0.498),
          ],
          0.044,
          m['liner'],
          trim,
          steps=20,
        )
      block(
        'Corner' + str(n), (x - s * 0.048, -0.388, -0.787), (0.188, 0.12, 0.563), m['seat'], trim, 0.045
      )
    if revision == 'lower':
      mount('DialMount', (0, -0.313, -0.552), trim)

  return group


def vent(tag, parent, m, x, y, z, width, height):
  block(tag + 'Surround', (x, y, z), (width + 0.012, height + 0.013, 0.036), m['dark'], parent, 0.009)
  block(tag + 'Duct', (x, y, z + 0.017), (width, height, 0.011), m['gasket'], parent, 0.005)
  for i, t in enumerate(steps(4, -0.36, 0.36)):
    block(
      tag + 'Fin' + str(i),
      (x, y + t * height, z + 0.026),
      (width - 0.006, 0.0036, 0.011),
      m['trim'],
      parent,
      0.0014,
    )
  block(tag + 'Tab', (x, y + 0.006, z + 0.035), (0.017, 0.009, 0.008), m['dark'], parent, 0.003)


def gauges(parent, m, center, y, z):
  for i in range(3):
    x = center + (i - 1) * 0.069
    tag = 'Aux' + str(i)
    lathe(
      tag + 'Case',
      [(-0.034, 0.001), (-0.034, 0.031), (0.006, 0.033), (0.01, 0.028), (0.009, 0.001)],
      m['dark'],
      parent,
      axis=2,
      center=(x, y, z),
      steps=48,
    )
    lathe(
      tag + 'Glass',
      [(0.006, 0.001), (0.006, 0.027), (0.011, 0.027), (0.011, 0.001)],
      m['liner'],
      parent,
      axis=2,
      center=(x, y, z),
      steps=48,
    )
    for n, a in enumerate(steps(9, -0.58, 3.72)):
      block(
        tag + 'Mark' + str(n),
        (x + 0.022 * cos(a), y + 0.022 * sin(a), z + 0.0115),
        (0.005, 0.0014, 0.0015),
        m['detail'],
        parent,
        0.00045,
        (0, 0, a),
      )
    a = (0.713, 2.61, 1.946)[i]
    block(
      tag + 'Hand',
      (x + 0.009 * cos(a), y + 0.009 * sin(a), z + 0.013),
      (0.025, 0.0017, 0.002),
      m['needle'],
      parent,
      0.0004,
      (0, 0, a),
    )
  for i in range(2):
    block(
      'Stereo' + str(i), (center, y - 0.068 - i * 0.048, z), (0.206, 0.042, 0.026), m['seal'], parent, 0.005
    )
    block(
      'LCD' + str(i),
      (center - 0.01, y - 0.065 - i * 0.048, z + 0.014),
      (0.089, 0.008, 0.003),
      m['display'],
      parent,
      0.001,
    )
    for j in [-1, 1]:
      lathe(
        'Knurl' + str(i) + str(j),
        [(0, 0.001), (0, 0.014), (0.024, 0.014), (0.026, 0.001)],
        m['trim'],
        parent,
        axis=2,
        center=(center + 0.083 * j, y - 0.068 - i * 0.048, z),
        steps=36,
      )
