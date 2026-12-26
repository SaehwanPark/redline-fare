"""NA1 theatre buck, axle guides and final body dispatcher."""

from importlib import import_module
from math import tau
from kit import block, rail
from running import running, blade


def wheel(key, sign, pivot, radius, lip, m):
  for i in range(5):
    blade(
      'Petal' + str(i) + key,
      tau * i / 5,
      sign,
      [
        (0.043, lip * 0.84, 0.056, 0.021, 0),
        (0.076, lip * 0.94, 0.087, 0.031, 0.002),
        (0.15, lip * 0.965, 0.088, 0.028, 0.014),
        (radius - 0.014, lip * 0.974, 0.096, 0.023, 0.018),
        (radius, lip * 0.911, 0.103, 0.028, 0.019),
      ],
      m['rim'],
      pivot,
      0.006,
    )


def buck(p, m):
  block('Floor', (0, 0.215, 0), (0.866, 0.112, 3.87), m['liner'], p, 0.03)
  block('Torso', (0, 0.34, 0), (1.533, 0.348, 1.692), m['liner'], p, 0.023)
  block('Moulding', (0, 0.341, -2.037), (1.67, 0.407, 0.36), m['coat'], p, 0.11)
  block('FrontDuct', (0, 0.282, -2.211), (0.873, 0.136, 0.015), m['seal'], p, 0.007)
  block('Tail', (0, 0.507, 2.006), (1.68, 0.627, 0.409), m['coat'], p, 0.094)
  block('Panel', (0, 0.68, 2.212), (1.551, 0.177, 0.034), m['lacquer'], p, 0.015)
  block('Valance', (0, 0.211, 2.016), (1.526, 0.097, 0.338), m['dark'], p, 0.037)
  block('Slot', (0, 0.352, 2.207), (0.454, 0.205, 0.028), m['seal'], p, 0.011)
  block('Registration', (0, 0.352, 2.219), (0.332, 0.165, 0.013), m['disc'], p, 0.006)
  block('Span', (0, 0.921, 2.067), (1.561, 0.059, 0.251), m['coat'], p, 0.028)
  block('SpoilerLight', (0, 0.904, 2.194), (0.584, 0.022, 0.02), m['stop'], p, 0.009)
  for s, k in [(-1, 'L'), (1, 'R')]:
    x = s * 0.625
    block('Plinth' + k, (s * 0.726, 0.838, 2.047), (0.152, 0.195, 0.276), m['coat'], p, 0.059)
    block('Signal_R' + k, (s * 0.712, 0.686, 2.227), (0.081, 0.115, 0.025), m['signal'], p, 0.009)
    block('Reverse_' + k, (s * 0.229, 0.685, 2.228), (0.093, 0.096, 0.018), m['reverse'], p, 0.006)
    block('Brake_' + k, (s * 0.477, 0.688, 2.232), (0.376, 0.095, 0.023), m['stop'], p, 0.01)
    block('Signal_F' + k, (s * 0.625, 0.423, -2.206), (0.278, 0.05, 0.026), m['signal'], p, 0.011)
    block('Head_' + k, (s * 0.616, 0.278, -2.195), (0.199, 0.055, 0.013), m['head'], p, 0.005)
    block('Cover' + k, (x, 0.586, -1.849), (0.297, 0.043, 0.357), m['coat'], p, 0.019, (-0.163, 0, 0))
    block('Mirror' + k, (s * 0.926, 0.785, -0.608), (0.182, 0.11, 0.146), m['coat'], p, 0.048)
    rail('Port' + k, [(s * 0.842, 0.788, -0.548), (s * 0.91, 0.759, -0.618)], 0.029, m['dark'], p)


def assemble(spec, root, body, coach, m, variant):
  running(spec, root, m, wheel, [15, 16], brakes=[0.141, 0.141])
  if variant in ('canopy', 'scoop'):
    import_module('nsx.' + variant).build(coach, m)
    buck(coach, m)
  elif variant in (
    'foil',
    'sections',
    'rolled',
    'shutter',
    'unit',
    'bezel',
    'wedged',
    'folded',
    'arcbox',
    'stand',
    'pod',
    'wrap',
    'bridge',
    'post',
    'frost',
    'cheek',
    'returning',
    'caps',
  ):
    from .ends import nose, rear, wing
    from .greenhouse import floor
    from .pop import cover

    edit = import_module('nsx.' + variant) if variant in ('rolled', 'shutter', 'unit', 'bezel') else None
    if variant in (
      'wedged',
      'folded',
      'arcbox',
      'stand',
      'pod',
      'wrap',
      'bridge',
      'post',
      'frost',
      'cheek',
      'returning',
      'caps',
    ):
      from . import bezel as edit
    if edit:
      from .sections import build

      build(coach, m, edit)
    else:
      import_module('nsx.' + variant).build(coach, m)
    floor(coach, m, edit is not None and hasattr(edit, 'device'))
    nose(coach, m)
    finish = import_module('nsx.' + variant) if variant in ('frost', 'cheek', 'returning', 'caps') else None
    rear(coach, m, finish)
    (finish.wing if finish else edit.wing if edit else wing)(coach, m)
    if edit and hasattr(edit, 'device'):
      if variant in (
        'wedged',
        'folded',
        'arcbox',
        'stand',
        'pod',
        'wrap',
        'bridge',
        'post',
        'frost',
        'cheek',
        'returning',
        'caps',
      ):
        actuator = variant if variant in ('wedged', 'folded', 'arcbox', 'stand') else 'arcbox'
        edit.device(coach, m, import_module('nsx.' + actuator).device)
      else:
        edit.device(coach, m)
    else:
      cover(coach, m, edit)
    if variant in ('pod', 'wrap', 'bridge', 'post', 'frost', 'cheek', 'returning', 'caps'):
      from interior import cabin

      dash = import_module('nsx.' + ('bridge' if finish else variant))
      cabin(spec, body, m, dash.panel, 'lower', pillar=dash)
  else:
    raise ValueError(variant)
