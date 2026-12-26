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
      return lathe(name + '_' + key, [(s * x, r) for x, r in profile], mat, spin,
                   center=center, steps=steps)

    shoulder = [(-w*.89, rim-.006), (-w*.94, rim+.012), (-w, (radius+rim)*.5),
                (-w*.99, radius-.022), (-w*.96, radius-.012), (-w*.90, radius-.004),
                (-w*.81, radius-.0008)]
    tread = shoulder + [(-w*.75, radius)]
    for c in (-.55, -.18, .18, .55):
      tread.extend([(w*c+dx, radius+dy) for dx, dy in [
        (-.0056, 0), (-.004, -.001), (-.003, -.0065),
        (.003, -.0065), (.004, -.001), (.0056, 0)]])
    tread += [(w*.75, radius)] + [(-x, r) for x, r in reversed(shoulder)]
    turn('Tyre', tread, m['tread'], 128)
    for j, ratio in enumerate((.26, .63, .725)):
      r = rim + ratio * (radius - rim)
      x = w * (1 if ratio > .3 else .976)
      turn('Bead' + str(j), [(x-.004, r-.002), (x+.0008, r-.001),
                            (x+.0008, r+.001), (x-.004, r+.002)], m['seal'])
    lip = w*.93
    turn('Barrel', [(-w*.85, rim-.008), (-w*.88, rim+.003), (lip-.004, rim+.009),
                    (lip+.002, rim+.008), (lip+.005, rim+.004), (lip+.004, rim),
                    (lip-.005, rim-.003), (lip-.011, rim-.011), (lip-.024, rim-.014)])
    turn('Machine', [(lip+.002,rim+.003),(lip+.0055,rim+.0035),
                     (lip+.0055,rim+.005),(lip+.002,rim+.006)],m['foil'])
    rotor = brakes[i//2] if brakes else rim*.73
    turn('Rotor', [(w*.24,.044),(w*.24,rotor),(w*.40,rotor),(w*.40,.044)],m['disc'])
    turn('Hat', [(w*.30,.022),(w*.30,.072),(w*.6,.069),(w*.6,.022)],m['dark'])
    block('Caliper_' + key, (s*w*.34,.012,(rotor-.012)*(1 if i < 2 else -1)),
          (.061, rotor*.86, .051), m['trim'], axle, .012)
    turn('Hub', [(w*.46,.003),(w*.47,.079),(w*.77,.073),(w*.84,.052),(w*.83,.003)])
    turn('Cap', [(w*.73,.002),(w*.73,.033),(w*.85,.031),(w*.87,.026),(w*.87,.002)],m['dark'])
    for j in range(studs):
      a = (j + .5) * tau / studs
      center = (0, .054*cos(a), .054*sin(a))
      turn('Seat' + str(j), [(w*.8,.001),(w*.8,.015),(w*.862,.014),(w*.865,.001)],m['seal'],24,center)
      turn('Nut' + str(j), [(w*.83,.001),(w*.83,.009),(w*.914,.009),(w*.922,.001)],m['foil'],6,center)
    face(key, s, spin, rim, w, m)
    mount('Contact_' + key, (0, -radius, 0), axle)


def blade(name, angle, hand, sections, material, pivot, bevel=.003):
  """A tapered spoke, described from the hub to the edge."""
  c, s = cos(angle), sin(angle)
  points = []
  for r, x, width, depth, skew in sections:
    for u, v in ((-1,0),(1,0),(1,1),(-1,1)):
      d = skew + width*u*.5
      points.append((hand*(x-depth*v), r*c-d*s, r*s+d*c))
  last = len(points)-4
  faces = [(0,1,2,3), (last,last+1,last+2,last+3)]
  for j in range(0, last, 4):
    for k in range(4):
      a, b = j+k, j+(k+1)%4
      faces.append((a,b,b+4,a+4))
  return mesh(name,points,faces,material,pivot,bevel=bevel,closed=True)
