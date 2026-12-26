"""Independent suspension carriers, steering wheel and cabin mounts."""
from math import sin, cos, tau
from kit import block, lathe, material, mount, rail


def palette(maps):
  return dict(
    coat=material('Paint',0x26689d,.215,.53),
    glass=material('Glass',0x14283a,.094,.32),
    seal=material('Rubber',0x131923,.67),
    tread=material('Tyre',0x21232a,.72),
    seat=material('Leather',0x262d32,.54),
    black=material('Ceramic',0x171922,.20,.39),
    foil=material('Brightwork',0xc1c8d0,.18,.86),
    rim=material('Forged',0x646b72,.29,.75),
    disc=material('Ground',0xaaaaaa,maps=maps),
    pin=material('Amber',0xfbb138,.23,.06),
    run=material('Marker',0xd0252b,.20,.2,0xc41316),
    stop=material('Stop',0xc4161c,.16,.15,0xff261c),
    head=material('Head',0xbddeff,.17,.05,0xd7eaff),
    signal=material('Indicator',0xd57818,.28,.15),
    reverse=material('Reverse',0xd5d9df,.22,.37),
  )


def rolling(spec,root,m):
  for wheel in spec['wheels']:
    label=wheel['label']
    sign=1 if label[1]=='R' else -1
    r=wheel['radius']
    pivot=mount('Steer_'+label,wheel['center'],root)
    spin=mount('Spin_'+label,parent=pivot)
    rim=r*.68
    profile=[(-.108,rim),(-.111,r*.81),(-.109,r*.927),(-.098,r*.975),(-.079,r*.994)]
    for x in (-.071,-.026,.022,.067):
      profile.extend([(x-.004,r),(x-.003,r-.006),(x+.003,r-.006),(x+.004,r)])
    profile.extend([(.079,r*.994),(.098,r*.975),(.109,r*.927),(.111,r*.81),(.108,rim)])
    lathe('Tyre_'+label,profile,m['tread'],spin,steps=96)
    for j,w in enumerate((.734,.917)):
      lathe(f'Band{j}_{label}',[(sign*x,r*w+v) for x,v in
        [(.109,-.002),(.112,-.002),(.112,.002),(.109,.002)]],m['seal'],spin)
    lathe('Barrel_'+label,[(sign*x,rim+v) for x,v in
      [(-.082,-.016),(-.082,.012),(.108,.012),(.111,.009),(.111,-.006),(.098,-.011)]],
      m['foil'],spin)
    lathe('Rotor_'+label,[(sign*x,r*s) for x,s in [(.037,.17),(.037,.5),(.059,.5),(.059,.17)]],
          m['disc'],spin)
    lathe('Hub_'+label,[(sign*x,y) for x,y in [(.03,.004),(.03,.061),(.095,.065),
          (.106,.057),(.109,.006)]],m['rim'],spin,steps=48)
    for j in range(10):
      a=tau*j/10
      block(f'Spoke{j}_{label}',(sign*.087,sin(a)*r*.384,cos(a)*r*.384),
            (.028,.025,r*.526),m['rim'],spin,.005,(-a,0,0))
      if j%2==0:
        lathe(f'Bolt{j}_{label}',[(sign*x,y) for x,y in
              [(.102,.001),(.102,.008),(.113,.008),(.113,.001)]],m['foil'],spin,
              center=(0,.039*sin(a),.039*cos(a)),steps=6)
    block('Caliper_'+label,(sign*.043,.02,.148),(.057,.151,.063),m['pin'],pivot,.015)
    mount('Contact_'+label,(0,-r,0),pivot)


def cabin(spec,body,m):
  for name,p in spec['cameras'].items():
    mount('Camera_'+name,p,body)
  block('Dashboard',(0,-.153,-.44),(1.54,.14,.38),m['seat'],body,.055)
  for s in [-1,1]:
    block('Bucket'+str(s),(s*.354,-.266,.52),(.492,.63,.136),m['seat'],body,.052,(-.16,0,0))
    block('Headrest'+str(s),(s*.354,.065,.598),(.268,.196,.134),m['seat'],body,.045)
  x,y,z=spec['cameras']['Eye']
  wheel=mount('Handwheel',(x,y-.323,z-.455),body)
  rail('Rim',[(.169*cos(i*tau/80),.169*sin(i*tau/80),0) for i in range(81)],.017,m['seal'],wheel)
  block('Boss',(0,0,0),(.189,.07,.036),m['black'],wheel,.016)
  mount('Speedometer',(x,y-.244,z-.693),body)
  mount('Tachometer',(x+.124,y-.245,z-.683),body)
