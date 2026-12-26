"""Skycrest GT-32. No geometry borrowed from a donor car."""

from importlib import import_module
from math import tau
from kit import block, lathe
from running import running, blade


def face(key, sign, parent, radius, offset, m):
  for j in range(5):
    blade(
      'Spoke' + str(j) + key,
      tau * j / 5,
      sign,
      [
        (0.051, 0.089, 0.067, 0.024, 0),
        (0.089, 0.098, 0.053, 0.027, 0),
        (0.158, 0.109, 0.04, 0.027, 0),
        (0.192, 0.105, 0.06, 0.025, 0),
        (0.204, 0.1, 0.076, 0.02, 0),
      ],
      m['rim'],
      parent,
      0.004,
    )


def fixture(p, m):
  for s, end in [(-1, 'Nose'), (1, 'Tail')]:
    block(end, (0, 0.398, s * 2.056), (1.642, 0.479, 0.432), m['coat'], p, 0.08)
    block(
      end + 'Upper',
      (0, 0.633 if s < 0 else 0.726, s * 2.056),
      (1.583, 0.142 if s < 0 else 0.365, 0.339),
      m['coat'],
      p,
      0.042,
    )
  block('Intake', (0, 0.314, -2.264), (1.067, 0.214, 0.044), m['gasket'], p, 0.019)
  block('Grille', (0, 0.614, -2.24), (0.703, 0.105, 0.034), m['seal'], p, 0.01)
  block('TailPlate', (0, 0.416, 2.259), (0.517, 0.218, 0.051), m['seal'], p, 0.017)
  block('Registration', (0, 0.416, 2.284), (0.399, 0.137, 0.01), m['disc'], p, 0.004)
  for s, tag in [(-1, 'L'), (1, 'R')]:
    block('Head_' + tag, (s * 0.526, 0.624, -2.244), (0.311, 0.119, 0.024), m['head'], p, 0.009)
    block('Signal_F' + tag, (s * 0.73, 0.619, -2.229), (0.1, 0.126, 0.048), m['signal'], p, 0.021)
    block('Signal_R' + tag, (s * 0.693, 0.544, 2.26), (0.163, 0.048, 0.022), m['signal'], p, 0.01)
    block('Reverse_' + tag, (s * 0.35, 0.443, 2.269), (0.123, 0.047, 0.018), m['reverse'], p, 0.006)
    block('RearInset' + tag, (s * 0.561, 0.741, 2.228), (0.504, 0.228, 0.023), m['dark'], p, 0.01)
    for j, x in enumerate([0.439, 0.666]):
      lathe(
        ('Brake_' if not j else 'Outside') + tag,
        [(-0.018, 0.002), (-0.018, 0.091), (0.006, 0.091), (0.013, 0.002)],
        m['stop'],
        p,
        2,
        (s * x, 0.742, 2.245),
      )
    block('Mirror' + tag, (s * 0.896, 0.854, -0.658), (0.20, 0.103, 0.121), m['coat'], p, 0.039)
  block('Base', (0, 0.184, 0), (0.94, 0.076, 4.16), m['liner'], p, 0.014)


def assemble(spec, root, body, coach, m, variant):
  running(spec, root, m, face, [16, 16], brakes=[0.148, 0.1485])
  if variant in ('profile', 'volume'):
    import_module('r32.' + variant).build(coach, m)
    fixture(coach, m)
  elif variant in ('stations', 'pieces'):
    from .ends import face as fascias, wing

    import_module('r32.' + variant).build(coach, m)
    fascias(coach, m)
    wing(coach, m)
  elif variant in ('wrap', 'inset', 'binnacle', 'console', 'reach', 'lower', 'vault', 'pan'):
    from .ends import face as fascias, wing
    from .pieces import build
    from interior import cabin

    underbody = import_module('r32.' + variant) if variant in ('vault', 'pan') else None
    revision = 'lower' if underbody else variant if variant in ('reach', 'lower') else None
    interior = revision or variant in ('binnacle', 'console')
    finish = import_module('r32.' + ('wrap' if interior else variant))
    build(coach, m, finish)
    fascias(coach, m, finish, underbody)
    wing(coach, m, True)
    if interior:
      dash = import_module('r32.' + ('binnacle' if revision else variant))
      cabin(spec, body, m, dash.panel, revision, pillar=underbody)
  else:
    raise ValueError(variant)
