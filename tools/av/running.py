"""Mounts in chassis metres. The tyre and brake disc spin, the caliper does not."""

from math import sin, cos, tau
from kit import block, lathe, mesh, mount


def running(spec, root, m, face, diameters, studs=5, brakes=None):
  for i, wheel in enumerate(spec['wheels']):
    key = wheel['label']
    s = 1 if i % 2 else -1
    axle = mount('Steer_' + key, wheel['center'], root)
    spin = mount('Spin_' + key, parent=axle)
    radius, w = wheel['radius'], wheel['width'] / 2
    rim = 0.0127 * diameters[i // 2]
    metal = m['rim']

    def turn(name, profile, mat=metal, steps=96, center=(0, 0, 0)):
      return lathe(
        name + '_' + key, [(s * x, r) for x, r in profile], mat, spin, center=center, steps=steps
      )

    shoulder = [
      (-w * 0.89, rim - 0.006),
      (-w * 0.94, rim + 0.012),
      (-w, (radius + rim) * 0.5),
      (-w * 0.99, radius - 0.022),
      (-w * 0.96, radius - 0.012),
      (-w * 0.90, radius - 0.004),
      (-w * 0.81, radius - 0.0008),
    ]
    tread = shoulder + [(-w * 0.75, radius)]
    for c in (-0.55, -0.18, 0.18, 0.55):
      tread.extend(
        [
          (w * c + dx, radius + dy)
          for dx, dy in [
            (-0.0056, 0),
            (-0.004, -0.001),
            (-0.003, -0.0065),
            (0.003, -0.0065),
            (0.004, -0.001),
            (0.0056, 0),
          ]
        ]
      )
    tread += [(w * 0.75, radius)] + [(-x, r) for x, r in reversed(shoulder)]
    turn('Tyre', tread, m['tread'], 128)
    for j, ratio in enumerate((0.26, 0.63, 0.725)):
      r = rim + ratio * (radius - rim)
      x = w * (1 if ratio > 0.3 else 0.976)
      turn(
        'Bead' + str(j),
        [(x - 0.004, r - 0.002), (x + 0.0008, r - 0.001), (x + 0.0008, r + 0.001), (x - 0.004, r + 0.002)],
        m['seal'],
      )
    lip = w * 0.93
    turn(
      'Barrel',
      [
        (-w * 0.85, rim - 0.008),
        (-w * 0.88, rim + 0.003),
        (lip - 0.004, rim + 0.009),
        (lip + 0.002, rim + 0.008),
        (lip + 0.005, rim + 0.004),
        (lip + 0.004, rim),
        (lip - 0.005, rim - 0.003),
        (lip - 0.011, rim - 0.011),
        (lip - 0.024, rim - 0.014),
      ],
    )
    turn(
      'Machine',
      [
        (lip + 0.002, rim + 0.003),
        (lip + 0.0055, rim + 0.0035),
        (lip + 0.0055, rim + 0.005),
        (lip + 0.002, rim + 0.006),
      ],
      m['foil'],
    )
    rotor = brakes[i // 2] if brakes else rim * 0.73
    turn('Rotor', [(w * 0.24, 0.044), (w * 0.24, rotor), (w * 0.40, rotor), (w * 0.40, 0.044)], m['disc'])
    turn('Hat', [(w * 0.30, 0.022), (w * 0.30, 0.072), (w * 0.6, 0.069), (w * 0.6, 0.022)], m['dark'])
    block(
      'Caliper_' + key,
      (s * w * 0.34, 0.012, (rotor - 0.012) * (1 if i < 2 else -1)),
      (0.061, rotor * 0.86, 0.051),
      m['trim'],
      axle,
      0.012,
    )
    turn(
      'Hub', [(w * 0.46, 0.003), (w * 0.47, 0.079), (w * 0.77, 0.073), (w * 0.84, 0.052), (w * 0.83, 0.003)]
    )
    turn(
      'Cap',
      [(w * 0.73, 0.002), (w * 0.73, 0.033), (w * 0.85, 0.031), (w * 0.87, 0.026), (w * 0.87, 0.002)],
      m['dark'],
    )
    for j in range(studs):
      a = (j + 0.5) * tau / studs
      center = (0, 0.054 * cos(a), 0.054 * sin(a))
      turn(
        'Seat' + str(j),
        [(w * 0.8, 0.001), (w * 0.8, 0.015), (w * 0.862, 0.014), (w * 0.865, 0.001)],
        m['seal'],
        24,
        center,
      )
      turn(
        'Nut' + str(j),
        [(w * 0.83, 0.001), (w * 0.83, 0.009), (w * 0.914, 0.009), (w * 0.922, 0.001)],
        m['foil'],
        6,
        center,
      )
    face(key, s, spin, rim, w, m)
    mount('Contact_' + key, (0, -radius, 0), axle)


def blade(name, angle, hand, sections, material, pivot, bevel=0.003):
  """A tapered spoke, described from the hub to the edge."""
  c, s = cos(angle), sin(angle)
  points = []
  for r, x, width, depth, skew in sections:
    for u, v in ((-1, 0), (1, 0), (1, 1), (-1, 1)):
      d = skew + width * u * 0.5
      points.append((hand * (x - depth * v), r * c - d * s, r * s + d * c))
  last = len(points) - 4
  faces = [(0, 1, 2, 3), (last, last + 1, last + 2, last + 3)]
  for j in range(0, last, 4):
    for k in range(4):
      a, b = j + k, j + (k + 1) % 4
      faces.append((a, b, b + 4, a + 4))
  return mesh(name, points, faces, material, pivot, bevel=bevel, closed=True)
