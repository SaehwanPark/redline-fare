"""Independent closed door, recessed cooling mouth and wheel-arch panels."""

from math import sin, cos, pi
from kit import sheet, rail
from surface import cubic, steps, mix, well, arc, curve
from .greenhouse import surround


def build(p, m):
  spine = curve(
    [
      (-2.084, 0.823, 0.529),
      (-1.948, 0.851, 0.571),
      (-1.613, 0.871, 0.646),
      (-1.316, 0.891, 0.708),
      (-1.153, 0.89, 0.716),
      (-0.832, 0.871, 0.728),
      (-0.2, 0.863, 0.74),
      (0.421, 0.874, 0.754),
      (0.829, 0.899, 0.778),
      (1.255, 0.906, 0.811),
      (1.598, 0.896, 0.813),
      (1.913, 0.884, 0.824),
      (2.144, 0.813, 0.815),
    ]
  )

  def side_width(z):
    w, h = spine(z)
    return w - 0.034, h - 0.013

  def skin(s, k):
    def row(z, lower, w, h):
      height = h - lower
      return [
        (s * (w - d), lower + height * t, z)
        for d, t in [
          (0.042, 0),
          (0.017, 0.094),
          (0.014, 0.298),
          (0.009, 0.61),
          (0.003, 0.737),
          (0, 0.81),
          (0.005, 0.91),
          (0.017, 0.965),
          (0.047, 1),
        ]
      ]

    for i, (lo, hi, c, r, hub) in enumerate(
      [(-2.088, -0.84, -1.265, 0.346, 0.312), (0.804, 2.129, 1.265, 0.371, 0.335)]
    ):
      e = k + str(i)
      patch = []
      for z in steps(176, lo, hi):
        w, h = spine(z)
        floor = 0.14 if z < 1.61 else mix(0.14, 0.211, min(1, (z - 1.61) / 0.432))
        patch.append(row(z, well(z, [c], r, floor, hub), w, h))
      sheet('Haunch' + e, patch, m['coat'], p, flip=s < 0)
      arc(c, s, r, hub, lambda y, z: spine(z)[0] - 0.042, m['liner'], p, e)
      lip = []
      for a in steps(64, 0, pi):
        ring = []
        for d, dx in [(0, -0.041), (0.004, -0.016), (0.012, -0.012), (0.029, -0.019)]:
          z = c - (r + d) * cos(a)
          ring.append((s * (spine(z)[0] + dx), hub + (r + d) * sin(a), z))
        lip.append(ring)
      sheet('Lip' + e, lip, m['coat'], p, flip=s < 0)
    # One continuous top panel over door and duct. Its lower crease is
    # also the hinge line for the inward sweep of the door below it.
    waist = []
    for z in steps(88, -0.84, 0.804):
      w, h = spine(z)
      waist.append(
        [
          (s * (w - d), h - y, z)
          for d, y in [
            (0.029, 0.132),
            (0.008, 0.123),
            (0, 0.113),
            (0.002, 0.08),
            (0.009, 0.036),
            (0.019, 0.015),
            (0.047, 0),
          ]
        ]
      )
    sheet('Brow' + k, waist, m['coat'], p, flip=s < 0)
    door = []
    for t in steps(58):
      line = []
      for u, dx, rake in [
        (0, 0.043, 0),
        (0.113, 0.014, 0.031),
        (0.168, 0.019, 0.066),
        (0.205, 0.047, 0.077),
        (0.29, 0.103, 0.086),
        (0.51, 0.139, 0.11),
        (0.733, 0.138, 0.126),
        (0.905, 0.098, 0.133),
        (0.991, 0.036, 0.137),
        (1, 0.029, 0.138),
      ]:
        z = mix(-0.84, 0.348 + rake, t)
        w, h = spine(z)
        line.append((s * (w - mix(0.014, dx, min(1, t**2 * 1.22))), mix(0.183, h - 0.132, u), z))
      door.append(line)
    sheet('Door' + k, door, m['coat'], p, flip=s < 0)
    # An open channel under the belt. The lip, inner wall and throat
    # have different surface normals, including at the bottom corner.
    opening = []
    for v in steps(25):
      x, z = 0.872 + 0.016 * v, 0.665 + 0.079 * v
      y = 0.288 + 0.348 * v
      opening.append((s * x, y, z))
    arch = []
    for t in steps(25):
      z = 0.633 + 0.171 * t
      w, h = spine(z)
      arch.append(
        [
          (s * u, v, z + r)
          for u, v, r in [
            (w - 0.014, 0.19, 0),
            (w - 0.003, 0.281, 0),
            (w - 0.002, 0.338, 0.022 * (1 - t)),
            (w - 0.005, 0.592, 0.105 * (1 - t)),
            (w - 0.029, h - 0.132, 0.11 * (1 - t)),
          ]
        ]
      )
    sheet('IntakeArch' + k, arch, m['coat'], p, flip=s < 0)
    liner = []
    for v, (x, y, z) in zip(steps(25), opening):
      liner.append(
        [
          (s * (0.728 + 0.031 * v), y, 0.379 + 0.093 * v),
          (s * (0.698 + 0.019 * v), y, z - 0.015),
          (s * 0.749, y, z + 0.037),
          (x, y, z),
        ]
      )
    sheet('Tunnel' + k, liner, m['gasket'], p, flip=s > 0)
    rail('CoolingLip' + k, opening, 0.017, m['coat'], p)
    for i, t in enumerate(steps(5, 0.04, 0.96)):
      rail(
        'Louvre' + k + str(i),
        [
          (s * 0.748, 0.296 + 0.335 * t, 0.511 + 0.085 * t),
          (s * 0.822, 0.296 + 0.335 * t, 0.655 + 0.065 * t),
        ],
        0.004,
        m['dark'],
        p,
      )
    sill = []
    for z in steps(78, -0.849, 0.84):
      w, _ = spine(z)
      run = min(1, max(0, (z + 0.2) / 0.853))
      sill.append(
        [
          (s * (w - a), b + run * c, z)
          for a, b, c in [
            (0.081, 0.124, 0),
            (0.028, 0.124, 0),
            (0.009, 0.147, 0),
            (0.008, 0.172, 0),
            (0.021, 0.195, 0.066),
            (0.034, 0.201, 0.08),
            (0.121, 0.208, 0.079),
          ]
        ]
      )
    sheet('Rocker' + k, sill, m['coat'], p, flip=s < 0)
    rail('Weatherstrip' + k, [r[3] for r in sill], 0.003, m['seal'], p)
    rail('Shut' + k, door[-1] + [(s * 0.871, 0.67, 0.491), (s * 0.858, 0.741, 0.495)], 0.0034, m['seal'], p)
    rail(
      'Hinge' + k,
      [(s * 0.855, 0.195, -0.821), (s * 0.868, 0.614, -0.829), (s * 0.857, 0.714, -0.808)],
      0.0035,
      m['seal'],
      p,
    )
    # Hinged light apertures stay open underneath, all the way back
    # to the cross member. Leave two separate rolled lips each side.
    datum = curve(
      [
        (-2.06, 0.523),
        (-1.998, 0.558),
        (-1.614, 0.645),
        (-1.304, 0.683),
        (-1.018, 0.713),
        (0.5, 0.719),
        (1.314, 0.787),
        (1.7, 0.789),
        (2.134, 0.829),
      ]
    )
    for i, (lo, hi) in enumerate(
      [(-2.07, -2.027), (-2.027, -1.616), (-1.616, -0.992), (-0.992, 1.291), (1.291, 2.13)]
    ):
      top = []
      mid = []
      for z in steps(34, lo, hi):
        w, h = spine(z)
        center = datum(z)[0]
        if i == 1:
          delta = 0.21 * (z + 1.629) + 0.641
          top.append([(s * mix(w - 0.047, 0.734, t), mix(h, delta, t), z) for t in steps(7)])
          mid.append([(s * (0.405 * (1 - t)), mix(delta, center, t), z) for t in steps(10)])
        else:
          nodes = [(w - 0.047, h), (w - 0.15, h + 0.001), (w - 0.29, center + 0.005), (0, center)]
          top.append([(s * x, y, z) for x, y in [cubic(nodes, t) for t in steps(28)]])
      sheet('Tonneau' + k + str(i), top, m['coat'], p, flip=s < 0)
      if mid:
        sheet('Hood' + k, mid, m['coat'], p, flip=s < 0)
    rail(
      'TrunkJoint' + k,
      [(s * 0.729, spine(z)[1] - 0.001, z) for z in steps(28, 1.29, 1.954)],
      0.004,
      m['seal'],
      p,
    )

  for s, k in [(-1, 'L'), (1, 'R')]:
    skin(s, k)
  surround(p, m, spine)
