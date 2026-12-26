"""Roll the front lip up into the opening and wrap a skin over the wing end."""

from kit import block, rail, sheet, mount
from surface import steps


def shield(p, m, pivot, x, s, k):
  # The front edge rolls under as the assembly starts to rise.
  block('Hem' + k, (0, -0.101, -0.361), (0.309, 0.061, 0.018), m['coat'], pivot, 0.008, (-0.193, 0, 0))
  block('Sill' + k, (x, 0.516, -2.048), (0.347, 0.073, 0.061), m['coat'], p, 0.023)
  for n, dx in enumerate([-0.161, 0.161]):
    rail('Gutter' + k + str(n), [(x + dx, 0.557, -2.039), (x + dx, 0.641, -1.617)], 0.009, m['dark'], p)
  block('Seal' + k, (x, 0.635, -1.614), (0.335, 0.012, 0.016), m['dark'], p, 0.005)


def channel(p, m, rows, s, k, shoulder):
  # Bound the opening only with vertices on the fender itself.
  port = []
  for row in rows:
    z = row[0][2]
    if z < 0.549 or z > 0.79:
      continue
    port.append([(a + 0.003 * s, b, c) for a, b, c in row[3:7]])
  sheet('Throat' + k, port, m['liner'], p, flip=s < 0)
  rail('Wrap' + k, [r[0] for r in port] + port[-1][1:] + [r[-1] for r in port[-2::-1]], 0.009, m['coat'], p)
  door = []
  for row in rows:
    z = row[0][2]
    if -0.76 < z < 0.396:
      x, y, z = row[1]
      door.append((x, y, z))
    if 0.481 < z < 0.495 and len(door) < 120:
      door.extend([(a, b, c) for a, b, c in row[2:12]])
      break
  rail('Joint' + k, door, 0.0037, m['seal'], p)
  block('Cap' + k, (s * 0.886, 0.704, 0.751), (0.011, 0.114, 0.163), m['coat'], p, 0.005)
  rail('DoorPull' + k, [(s * 0.842, 0.717, 0.469), (s * 0.832, 0.781, 0.5)], 0.012, m['seal'], p)


def wing(p, m):
  root = mount('Wing', (0, 0.79, 1.832), p)
  for s, k in [(-1, 'L'), (1, 'R')]:
    section = []
    for t in steps(66):
      x = 0.82 * t
      u = max(0, (t - 0.798) / 0.202)
      y = 0.124 + 0.01 * t * t - 0.024 * u * u
      z = 0.231 - 0.084 * t**4
      section.append(
        [
          (s * x, y + dy - u * down, z + dz - u * extension)
          for dy, dz, down, extension in [
            (-0.011, -0.146, 0.061, 0.115),
            (0.004, -0.128, 0.027, 0.097),
            (0.017, -0.079, 0.014, 0.031),
            (0.018, 0.053, 0.009, 0.005),
            (0.014, 0.119, 0.009, 0),
            (0.007, 0.126, 0.023, 0),
            (-0.016, 0.131, 0.074, 0),
            (-0.04, 0.117, 0.095, 0),
            (-0.052, 0.065, 0.125, 0.016),
            (-0.044, -0.112, 0.113, 0.097),
          ]
        ]
      )
    sheet('Bridge' + k, section, m['coat'], root, wrap=True, flip=s > 0)
    block(
      'Stanchion' + k,
      (s * 0.753, 0.033, 0.104),
      (0.098, 0.169, 0.276),
      m['coat'],
      root,
      0.048,
      (0, s * 0.13, 0),
    )
  block('BrakeLip', (0, 0.111, 0.362), (0.645, 0.041, 0.016), m['lacquer'], root, 0.006)
  block('Strip', (0, 0.111, 0.372), (0.61, 0.021, 0.008), m['stop'], root, 0.003)
