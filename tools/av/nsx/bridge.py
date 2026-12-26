"""An eased continuous pad from the scuttle to the head rail."""

from kit import block, rail
from surface import steps, cubic
from . import pod

continuous = True


def side(group, m, x, s, key):
  lower = [
    (x - s * 0.023, -0.374, -1.126),
    (x - s * 0.032, -0.251, -0.947),
    (x - s * 0.124, -0.016, -0.527),
    (x - s * 0.172, 0.071, -0.365),
  ]
  upper = [
    lower[-1],
    (x - s * 0.215, 0.149, -0.216),
    (x - s * 0.202, 0.119, 0.172),
    (x - s * 0.157, 0.097, 0.598),
  ]
  spine = [cubic(lower, t) for t in steps(32)] + [cubic(upper, t) for t in steps(24)[1:]]
  rail('Spar' + key, spine, 0.046, m['seat'], group, steps=22)
  rail(
    'Gutter' + key,
    [(u - s * 0.043, y - 0.001, z + 0.009) for u, y, z in spine],
    0.006,
    m['seal'],
    group,
    steps=10,
  )
  rail(
    'Highlight' + key,
    [(u - s * 0.038, y - 0.015, z + 0.019) for u, y, z in spine],
    0.0018,
    m['stitch'],
    group,
  )
  block('Footrest' + key, (x - s * 0.199, -0.695, -0.593), (0.513, 0.531, 0.338), m['liner'], group, 0.031)


def panel(spec, g, m, x, w):
  pod.panel(spec, g, m, x, w)
  block('Apron', (x, -0.563, -0.603), (2.06 * w, 0.211, 0.135), m['liner'], g, 0.031)
  rail(
    'Cantrail',
    [(v, 0.143, -0.244) for v in steps(42, x - w * 0.777, x + w * 0.777)],
    0.027,
    m['seat'],
    g,
    steps=16,
  )
