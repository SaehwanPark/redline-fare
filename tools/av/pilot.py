"""Original unbadged test coupe and a road cut from the headless hill."""

from kit import begin, block, material, mount, lathe, rail, sheet
from rig import cabin, rolling, palette


def endcaps(body, m):
  for s in (-1, 1):
    end = 'Front' if s < 0 else 'Rear'
    block(end + 'Face', (0, -0.43, 2.115 * s), (1.68, 0.53, 0.264), m['coat'], body, 0.071)
    block(end + 'Lower', (0, -0.694, 2.063 * s), (1.72, 0.148, 0.316), m['coat'], body, 0.054)
    block(end + 'Lip', (0, -0.772, 2.068 * s), (1.742, 0.068, 0.368), m['black'], body, 0.028)
  block('Grille', (0, -0.545, -2.244), (1.061, 0.205, 0.035), m['black'], body, 0.016)
  block('Divider', (0, -0.293, -2.243), (0.708, 0.123, 0.032), m['seal'], body, 0.014)
  block('Inset', (0, -0.315, 2.242), (1.533, 0.182, 0.045), m['black'], body, 0.022)
  block('Recess', (0, -0.523, 2.234), (0.563, 0.156, 0.037), m['seal'], body, 0.016)
  block('Registration', (0, -0.527, 2.257), (0.482, 0.122, 0.019), m['disc'], body, 0.007)
  for j in range(5):
    block(
      'Louvre' + str(j), (0, -0.622 + 0.038 * j, -2.261), (0.979, 0.008, 0.018), m['rim'], body, 0.003
    )
  for s, side in [(-1, 'L'), (1, 'R')]:
    block('Arm' + side, (s * 0.856, 0.003, -0.526), (0.186, 0.043, 0.071), m['black'], body, 0.018)
    block('Mirror' + side, (s * 0.999, 0.035, -0.511), (0.201, 0.106, 0.142), m['coat'], body, 0.051)
    block('Silver' + side, (s * 1.001, 0.034, -0.455), (0.164, 0.074, 0.028), m['glass'], body, 0.013)
    block('Duct' + side, (s * 0.682, -0.55, -2.242), (0.214, 0.162, 0.037), m['seal'], body, 0.017)
    block('Lens' + side, (s * 0.589, -0.295, -2.239), (0.472, 0.16, 0.05), m['black'], body, 0.024)
    block('Head_' + side, (s * 0.574, -0.273, -2.265), (0.372, 0.047, 0.023), m['head'], body, 0.01)
    block('HeadLow_' + side, (s * 0.62, -0.331, -2.261), (0.251, 0.028, 0.032), m['disc'], body, 0.012)
    block(
      'Signal_F' + side, (s * 0.785, -0.296, -2.26), (0.045, 0.101, 0.025), m['signal'], body, 0.011
    )
    block('Brake_' + side, (s * 0.497, -0.294, 2.268), (0.467, 0.042, 0.028), m['stop'], body, 0.012)
    block('Run_' + side, (s * 0.566, -0.352, 2.269), (0.333, 0.024, 0.022), m['run'], body, 0.01)
    block(
      'Signal_R' + side, (s * 0.774, -0.305, 2.249), (0.042, 0.113, 0.031), m['signal'], body, 0.012
    )
    block('Reverse_' + side, (s * 0.306, -0.35, 2.27), (0.137, 0.034, 0.02), m['reverse'], body, 0.009)
    lathe(
      'Exhaust' + side,
      [(-0.08, 0.056), (0.111, 0.056), (0.114, 0.05), (-0.08, 0.05)],
      m['foil'],
      body,
      axis=2,
      center=(s * 0.608, -0.718, 2.175),
    )
    for j in range(3):
      block(
        f'Fin{j}_{side}',
        (s * (0.09 + 0.145 * j), -0.789, 2.136),
        (0.017, 0.108, 0.265),
        m['black'],
        body,
        0.007,
      )
    block(
      'Upright' + side,
      (s * 0.535, 0.006, 1.982),
      (0.037, 0.18, 0.121),
      m['rim'],
      body,
      0.012,
      (-0.21, 0, 0),
    )
  wing = mount('Wing', (0, 0.127, 2.046), body)
  block('Airfoil', (0, 0, 0), (1.628, 0.058, 0.264), m['coat'], wing, 0.024, (0.073, 0, 0))
  block('StopStrip', (0, 0, 0.127), (0.574, 0.018, 0.018), m['stop'], wing, 0.006)
  block('Undertray', (0, -0.771, 0), (1.032, 0.04, 3.993), m['seal'], body, 0.015)


def coupe(spec, form, maps):
  begin()
  car = mount('Coupe')
  car['model'] = spec['id']
  car['unit'] = 'metre'
  body = mount('Body', parent=car)
  m = palette(maps)
  rolling(spec, car, m)
  cabin(spec, body, m)
  form(body, spec, m)
  endcaps(body, m)
  return car


def grade(spec, maps):
  begin()
  root = mount('Grade')
  road = spec['road']
  mat = material('Asphalt', 0x40454F, 0.84)
  line = material('Edge', 0xE0E0D5, 0.72)
  joint = material('Seal', 0x292D31, 0.79)
  gravel = material('Aggregate', 0x989898, maps=maps)
  railmetal = material('Steel', 0x8495A1, 0.36, 0.62)
  amber = material('Reflector', 0xFFB333, 0.32, 0.13, 0xFFA025)
  stations = []
  for i, (x, y, z, left, right) in enumerate(road):
    mount(f'Station_{i}', (x, y, z), root)
    stations.append([(x - left, y, z), (x, y, z), (x + right, y, z)])
  sheet('Deck', stations, mat, root, uvscale=3)
  for s, side in [(-1, 'L'), (1, 'R')]:

    def line_at(name, x, w, h, material):
      rows = [[(s * x - w / 2, y + h, z), (s * x + w / 2, y + h, z)] for _, y, z, _, _ in road]
      sheet(name + side, rows, material, root, uvscale=2)

    line_at('Drain', 6.196, 0.392, -0.002, gravel)
    line_at('Joint', 5.69, 0.032, 0.001, joint)
    line_at('White', 5.447, 0.126, 0.002, line)
    for height in (0.53, 0.69):
      rail(
        f'Guard{height}_{side}',
        [(s * 6.31, y + height, z) for _, y, z, _, _ in road],
        0.053,
        railmetal,
        root,
      )
    for i, (_, y, z, _, _) in enumerate(road):
      block(f'Post{i}_{side}', (s * 6.38, y + 0.378, z), (0.097, 0.775, 0.125), railmetal, root, 0.008)
      block(f'Reflector{i}_{side}', (s * 6.301, y + 0.805, z), (0.107, 0.09, 0.062), amber, root, 0.009)
  for i, (a, b) in enumerate(zip(road, road[1:])):
    v = [(a[k] + b[k]) / 2 for k in range(3)]
    sheet(
      'Dash' + str(i),
      [[(x, y + 0.002, z) for x in (-0.084, 0.084)] for _, y, z in [a[:3], v]],
      line,
      root,
    )
  return root
