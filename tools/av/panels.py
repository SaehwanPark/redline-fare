"""Coach panels formed individually around a rigid central box."""

from kit import block, sheet, rail


def form(body, spec, m):
  block('Upper', (0, -0.161, 0.025), (1.804, 0.186, 4.388), m['coat'], body, 0.067)
  block('Hood', (0, -0.118, -1.522), (1.55, 0.104, 1.272), m['coat'], body, 0.042, (-0.078, 0, 0))
  block('Lid', (0, -0.088, 1.768), (1.658, 0.138, 0.908), m['coat'], body, 0.046)
  block('Belly', (0, -0.526, 0), (1.06, 0.535, 4.192), m['black'], body, 0.082)
  for s in (-1, 1):
    block('Door' + str(s), (s * 0.741, -0.515, -0.024), (0.326, 0.58, 1.794), m['coat'], body, 0.068)
    block('Edge' + str(s), (s * 0.871, -0.787, -0.028), (0.088, 0.072, 1.769), m['seat'], body, 0.026)
    block('Handle' + str(s), (s * 0.903, -0.289, 0.548), (0.028, 0.046, 0.149), m['foil'], body, 0.011)
    for j, hub in enumerate((spec['wheels'][0]['center'], spec['wheels'][2]['center'])):
      # Cut each fender as a separate positive surround.
      z = hub[2]
      limits = [
        (-0.5, -0.798),
        (-0.45, -0.563),
        (-0.381, -0.418),
        (-0.202, -0.29),
        (0.204, -0.29),
        (0.383, -0.407),
        (0.448, -0.562),
        (0.5, -0.798),
      ]
      panel = []
      for dz, y in limits:
        panel.append(
          [
            (s * 0.886, y, z + dz),
            (s * 0.934, y + 0.032, z + dz),
            (s * 0.934, -0.208, z + dz),
            (s * 0.901, -0.111, z + dz),
            (s * 0.834, -0.071, z + dz),
          ]
        )
      sheet(f'Fender{j}_{s}', panel, m['coat'], body, flip=s < 0, smooth=False)
      rail(f'Jamb{j}_{s}', [(s * 0.928, y + 0.018, z + dz) for dz, y in limits], 0.019, m['seal'], body)
    for j, z in enumerate((-2.027, 2.016)):
      block(f'End{j}_{s}', (s * 0.678, -0.529, z), (0.416, 0.513, 0.292), m['coat'], body, 0.038)
    points = [
      (s * 0.798, -0.059, -0.852),
      (s * 0.64, 0.263, -0.217),
      (s * 0.625, 0.263, 0.729),
      (s * 0.789, -0.059, 1.182),
    ]
    sheet('Doorlight' + str(s), [points[:2], points[2:][::-1]], m['glass'], body, flip=s < 0)
    for j, (a, b) in enumerate(zip(points, points[1:] + points[:1])):
      rail(f'Frame{j}_{s}', [a, b], 0.033 if j != 2 else 0.055, m['coat'], body)
    rail(
      'Pillar' + str(s), [(s * 0.65, 0.261, 0.402), (s * 0.803, -0.068, 0.402)], 0.026, m['black'], body
    )
  for k, (z0, z1) in enumerate(((-0.852, -0.217), (1.182, 0.729))):
    sheet(
      'Screen' + str(k),
      [[(-w, y, z), (w, y, z)] for w, y, z in [(0.799, -0.065, z0), (0.634, 0.263, z1)]],
      m['glass'],
      body,
      flip=k == 0,
    )
  block('Roof', (0, 0.276, 0.255), (1.295, 0.062, 0.993), m['coat'], body, 0.03)
