"""Independent suspension carriers, steering wheel and cabin mounts."""

from math import sin, cos, tau
from kit import block, lathe, material, mount, rail


def palette(maps):
  return dict(
    coat=material('Paint', 0x26689D, 0.215, 0.53),
    glass=material('Glass', 0x14283A, 0.094, 0.32),
    seal=material('Rubber', 0x131923, 0.67),
    tread=material('Tyre', 0x21232A, 0.72),
    seat=material('Leather', 0x262D32, 0.54),
    black=material('Ceramic', 0x171922, 0.20, 0.39),
    foil=material('Brightwork', 0xC1C8D0, 0.18, 0.86),
    rim=material('Forged', 0x646B72, 0.29, 0.75),
    disc=material('Ground', 0xAAAAAA, maps=maps),
    pin=material('Amber', 0xFBB138, 0.23, 0.06),
    run=material('Marker', 0xD0252B, 0.20, 0.2, 0xC41316),
    stop=material('Stop', 0xC4161C, 0.16, 0.15, 0xFF261C),
    head=material('Head', 0xBDDEFF, 0.17, 0.05, 0xD7EAFF),
    signal=material('Indicator', 0xD57818, 0.28, 0.15),
    reverse=material('Reverse', 0xD5D9DF, 0.22, 0.37),
  )


def rolling(spec, root, m):
  for wheel in spec['wheels']:
    label = wheel['label']
    sign = 1 if label[1] == 'R' else -1
    r = wheel['radius']
    pivot = mount('Steer_' + label, wheel['center'], root)
    spin = mount('Spin_' + label, parent=pivot)
    rim = r * 0.68
    profile = [
      (-0.108, rim),
      (-0.111, r * 0.81),
      (-0.109, r * 0.927),
      (-0.098, r * 0.975),
      (-0.079, r * 0.994),
    ]
    for x in (-0.071, -0.026, 0.022, 0.067):
      profile.extend([(x - 0.004, r), (x - 0.003, r - 0.006), (x + 0.003, r - 0.006), (x + 0.004, r)])
    profile.extend(
      [(0.079, r * 0.994), (0.098, r * 0.975), (0.109, r * 0.927), (0.111, r * 0.81), (0.108, rim)]
    )
    lathe('Tyre_' + label, profile, m['tread'], spin, steps=96)
    for j, w in enumerate((0.734, 0.917)):
      lathe(
        f'Band{j}_{label}',
        [
          (sign * x, r * w + v)
          for x, v in [(0.109, -0.002), (0.112, -0.002), (0.112, 0.002), (0.109, 0.002)]
        ],
        m['seal'],
        spin,
      )
    lathe(
      'Barrel_' + label,
      [
        (sign * x, rim + v)
        for x, v in [
          (-0.082, -0.016),
          (-0.082, 0.012),
          (0.108, 0.012),
          (0.111, 0.009),
          (0.111, -0.006),
          (0.098, -0.011),
        ]
      ],
      m['foil'],
      spin,
    )
    lathe(
      'Rotor_' + label,
      [(sign * x, r * s) for x, s in [(0.037, 0.17), (0.037, 0.5), (0.059, 0.5), (0.059, 0.17)]],
      m['disc'],
      spin,
    )
    lathe(
      'Hub_' + label,
      [
        (sign * x, y)
        for x, y in [(0.03, 0.004), (0.03, 0.061), (0.095, 0.065), (0.106, 0.057), (0.109, 0.006)]
      ],
      m['rim'],
      spin,
      steps=48,
    )
    for j in range(10):
      a = tau * j / 10
      block(
        f'Spoke{j}_{label}',
        (sign * 0.087, sin(a) * r * 0.384, cos(a) * r * 0.384),
        (0.028, 0.025, r * 0.526),
        m['rim'],
        spin,
        0.005,
        (-a, 0, 0),
      )
      if j % 2 == 0:
        lathe(
          f'Bolt{j}_{label}',
          [(sign * x, y) for x, y in [(0.102, 0.001), (0.102, 0.008), (0.113, 0.008), (0.113, 0.001)]],
          m['foil'],
          spin,
          center=(0, 0.039 * sin(a), 0.039 * cos(a)),
          steps=6,
        )
    block(
      'Caliper_' + label, (sign * 0.043, 0.02, 0.148), (0.057, 0.151, 0.063), m['pin'], pivot, 0.015
    )
    mount('Contact_' + label, (0, -r, 0), pivot)


def cabin(spec, body, m):
  for name, p in spec['cameras'].items():
    mount('Camera_' + name, p, body)
  block('Dashboard', (0, -0.153, -0.44), (1.54, 0.14, 0.38), m['seat'], body, 0.055)
  for s in [-1, 1]:
    block(
      'Bucket' + str(s),
      (s * 0.354, -0.266, 0.52),
      (0.492, 0.63, 0.136),
      m['seat'],
      body,
      0.052,
      (-0.16, 0, 0),
    )
    block('Headrest' + str(s), (s * 0.354, 0.065, 0.598), (0.268, 0.196, 0.134), m['seat'], body, 0.045)
  x, y, z = spec['cameras']['Eye']
  wheel = mount('Handwheel', (x, y - 0.323, z - 0.455), body)
  rail(
    'Rim',
    [(0.169 * cos(i * tau / 80), 0.169 * sin(i * tau / 80), 0) for i in range(81)],
    0.017,
    m['seal'],
    wheel,
  )
  block('Boss', (0, 0, 0), (0.189, 0.07, 0.036), m['black'], wheel, 0.016)
  mount('Speedometer', (x, y - 0.244, z - 0.693), body)
  mount('Tachometer', (x + 0.124, y - 0.245, z - 0.683), body)
