"""Continuous transverse sections with a return into the cooling duct."""

from kit import sheet, rail, block
from surface import curve, steps, well, arc, mix
from .greenhouse import surround


def build(p, m, edit=None):
  shoulder = curve(
    [
      (-2.083, 0.839, 0.516),
      (-1.967, 0.845, 0.567),
      (-1.638, 0.872, 0.641),
      (-1.273, 0.886, 0.714),
      (-0.872, 0.864, 0.734),
      (-0.171, 0.855, 0.747),
      (0.512, 0.873, 0.757),
      (0.867, 0.893, 0.784),
      (1.241, 0.905, 0.811),
      (1.574, 0.899, 0.818),
      (1.958, 0.864, 0.829),
      (2.103, 0.828, 0.798),
    ]
  )

  def sill(z):
    w, h = shoulder(z)
    return w, h - 0.009

  for s, k in [(-1, 'L'), (1, 'R')]:
    rows = []
    for z in steps(423, -2.086, 2.111):
      w, h = shoulder(z)
      x = well(z, [-1.265, 1.265], 0.346 if z < 0 else 0.37, 0.137, 0.312 if z < 0 else 0.335)
      if edit and z > 1.635:
        x += 0.103 * min(1, (z - 1.635) / 0.414)
      hollow = min(1, max(0, (z + 0.536) / 1.232))
      a = hollow * hollow * min(1, max(0, (0.787 - z) / 0.088))
      profile = [
        (w - 0.033, x),
        (w - 0.012, mix(x, h, 0.09)),
        (w - 0.006, mix(x, h, 0.182)),
        (w - 0.011 - 0.056 * a, mix(x, h, 0.231)),
        (w - 0.024 - 0.126 * a, mix(x, h, 0.306)),
        (w - 0.019 - 0.167 * a, mix(x, h, 0.461)),
        (w - 0.011 - 0.117 * a, mix(x, h, 0.695)),
        (w - 0.005 - 0.016 * a, mix(x, h, 0.752)),
        (w, mix(x, h, 0.777)),
        (w - 0.001, mix(x, h, 0.816)),
        (w - 0.003, mix(x, h, 0.911)),
        (w - 0.016, h - 0.009),
        (w - 0.053, h),
      ]
      rows.append([(s * u, v, z) for u, v in profile])
    sheet('CrossSection' + k, rows, m['coat'], p, flip=s < 0)
    rail('Shoulder' + k, [line[-1] for line in rows], 0.0029, m['dark'], p)
    for i, (z, r, h) in enumerate([(-1.265, 0.346, 0.312), (1.265, 0.37, 0.335)]):
      arc(z, s, r, h, lambda y, z: shoulder(z)[0] - 0.033, m['liner'], p, k + str(i))
    normal = curve(
      [
        (-2.05, 0.527),
        (-1.62, 0.642),
        (-1.054, 0.695),
        (-0.4, 0.682),
        (0.891, 0.736),
        (1.398, 0.793),
        (1.714, 0.79),
        (2.104, 0.821),
      ]
    )
    for j, (lo, hi) in enumerate([(-2.059, -2.031), (-2.031, -1.617), (-1.617, 2.114)]):
      inner = []
      skin = []
      for z in steps(64 if j == 2 else 12, lo, hi):
        w, h = shoulder(z)
        a = 0.744 if j == 1 else 0
        skin.append(
          [(s * (w - 0.053) * t, mix(normal(z)[0], h, t**4), z) for t in steps(30, 1, a / (w - 0.053))]
        )
        if j == 1:
          inner.append([(s * u, normal(z)[0] + 0.002 * u, z) for u in steps(10, 0.399, 0)])
      sheet('Bonnet' + k + str(j), skin, m['coat'], p, flip=s < 0)
      if inner:
        sheet('Inset' + k, inner, m['coat'], p, flip=s < 0)
    if edit:
      edit.channel(p, m, rows, s, k, shoulder)
      rail(
        'Hinge' + k,
        [
          (s * (shoulder(z)[0] - u), y, z)
          for z, y, u in [
            (-0.78, 0.73, 0.03),
            (-0.798, 0.667, 0.003),
            (-0.813, 0.609, 0.001),
            (-0.812, 0.473, 0.008),
            (-0.776, 0.29, 0.02),
            (-0.737, 0.214, 0.008),
          ]
        ],
        0.004,
        m['seal'],
        p,
      )
      block('Skirt' + k, (s * 0.829, 0.159, -0.024), (0.09, 0.077, 1.712), m['coat'], p, 0.027)
      block('SideMarker' + k, (s * 0.878, 0.595, -0.878), (0.022, 0.036, 0.085), m['pin'], p, 0.009)
      rail(
        'PartingLine' + k,
        [
          (s * 0.87, 0.626, -0.839),
          (s * 0.853, 0.626, -0.43),
          (s * 0.856, 0.624, 0.051),
          (s * 0.883, 0.643, 0.618),
          (s * 0.891, 0.646, 0.777),
        ],
        0.0035,
        m['dark'],
        p,
      )
      continue
    tunnel = []
    for t in steps(16):
      z = 0.594 + 0.175 * t
      tunnel.append(
        [
          (s * x, y, z + v)
          for x, y, v in [
            (0.804 + 0.066 * t, 0.298, 0.005),
            (0.77 + 0.099 * t, 0.364, 0.009),
            (0.761 + 0.108 * t, 0.507, 0),
            (0.782 + 0.092 * t, 0.578, -0.037),
          ]
        ]
      )
    sheet('Port' + k, tunnel, m['liner'], p, flip=s < 0)
    rail(
      'Fold' + k,
      [
        (s * 0.832, 0.287, -0.214),
        (s * 0.847, 0.284, 0.45),
        (s * 0.873, 0.31, 0.758),
        (s * 0.89, 0.572, 0.745),
      ],
      0.017,
      m['coat'],
      p,
    )
    block('Sill' + k, (s * 0.831, 0.166, -0.023), (0.098, 0.068, 1.706), m['coat'], p, 0.033)
    rail(
      'Door' + k,
      [
        (s * x, y, z)
        for x, y, z in [
          (0.864, 0.714, -0.771),
          (0.856, 0.641, -0.794),
          (0.835, 0.22, -0.744),
          (0.832, 0.211, 0.339),
          (0.837, 0.23, 0.462),
          (0.825, 0.306, 0.501),
          (0.775, 0.543, 0.523),
          (0.877, 0.641, 0.536),
          (0.866, 0.743, 0.53),
        ]
      ],
      0.004,
      m['seal'],
      p,
    )
  surround(p, m, sill)
