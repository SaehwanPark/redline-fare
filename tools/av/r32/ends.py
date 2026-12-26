"""Stacked projector housings, recessed lens barrels, rear airfoil and lips."""
from math import pi, cos, sin, tau
from kit import block, lathe, rail, sheet, mount, mesh
from surface import mix, steps, curve


def face(base,m):
  def band(label,d,levels,mat):
    rows=[]
    for y,w,z,edge in levels:
      rows.append([(w*v,y,d*mix(z,edge,abs(v)**5)) for v in steps(46,-1,1)])
    sheet(label,rows,m[mat],base,flip=d<0)
  # Pressed valances have their own profile across the nose and tail.
  band('Dam',-1,[(.129,.773,2.227,2.059),(.147,.839,2.262,2.089),(.161,.84,2.27,2.096),
       (.184,.83,2.257,2.123),(.217,.818,2.241,2.13)],'gasket')
  band('Chin',-1,[(.183,.82,2.244,2.106),(.211,.826,2.252,2.122),(.232,.826,2.248,2.136),
       (.398,.815,2.218,2.158),(.426,.818,2.25,2.153),(.455,.815,2.2725,2.151),
       (.51,.804,2.267,2.151),(.539,.794,2.238,2.15),(.56,.787,2.22,2.162)],'coat')
  band('Forehead',-1,[(.528,.786,2.216,2.123),(.642,.784,2.199,2.163),
       (.669,.781,2.207,2.168),(.686,.779,2.194,2.168),(.693,.754,2.148,2.165)],'coat')
  band('Tail',1,[(.16,.771,2.113,2.056),(.238,.78,2.155,2.092),(.286,.79,2.21,2.126),
       (.381,.808,2.256,2.146),(.519,.808,2.2725,2.147),(.552,.802,2.262,2.148),
       (.57,.799,2.237,2.15),(.59,.788,2.215,2.163)],'coat')
  band('Fold',1,[(.558,.796,2.225,2.133),(.573,.79,2.243,2.147),
       (.585,.79,2.226,2.157),(.592,.788,2.211,2.17)],'seal')
  band('Transom',1,[(.574,.79,2.214,2.15),(.618,.789,2.224,2.17),
       (.845,.788,2.208,2.171),(.874,.787,2.201,2.17),
       (.89,.787,2.19,2.17),(.901,.725,2.168,2.17)],'coat')
  # Radiator, intake surrounds, fine intercooler tubes and centre split.
  block('Mouth',(0,.319,-2.239),(1.054,.191,.032),m['gasket'],base,.014)
  block('Core',(0,.313,-2.251),(.864,.146,.015),m['dark'],base,.005)
  for i,y in enumerate(steps(10,.25,.375)):
    block('Vane'+str(i),(0,y,-2.261),(.853,.004,.005),m['rim'],base,.001)
  for i,x in enumerate(steps(6,-.36,.36)):
    block('Stay'+str(i),(x,.316,-2.264),(.012,.151,.006),m['seal'],base,.002)
  block('Grille',(0,.612,-2.211),(.737,.114,.024),m['gasket'],base,.009)
  for i,y in enumerate([.577,.61,.64]):
    block('Slat'+str(i),(0,y,-2.226),(.696,.009,.018),m['dark'],base,.004)
  rail('HoodGap',[(x,.674,-2.202+.032*abs(x/.75)**4) for x in steps(56,-.75,.75)],.005,m['seal'],base)
  block('Pan',(0,.202,0),(.917,.07,4.275),m['liner'],base,.023)
  block('Tub',(0,.386,0),(1.052,.298,4.267),m['liner'],base,.045)
  block('DoorBeam',(0,.386,0),(1.568,.337,1.793),m['liner'],base,.032)
  # On the actual coupe the registration pocket is set below the lenses.
  block('Recess',(0,.427,2.267),(.544,.194,.017),m['seal'],base,.008)
  block('RegGasket',(0,.421,2.273),(.402,.156,.016),m['dark'],base,.007)
  block('Registration',(0,.423,2.281),(.376,.131,.009),m['disc'],base,.003)
  block('DeckRecess',(0,.728,2.221),(.619,.185,.027),m['dark'],base,.012)
  block('DeckStrip',(0,.73,2.233),(.604,.166,.012),m['coat'],base,.005)
  rail('DeckGap',[(x,.867,2.204-.024*abs(x/.76)**5) for x in steps(40,-.76,.76)],.004,m['seal'],base)
  for s,k in [(-1,'L'),(1,'R')]:
    block('Duct'+k,(s*.645,.324,-2.209),(.208,.156,.046),m['seal'],base,.018,(0,-s*.17,0))
    for j in range(2):
      block('DuctBar'+k+str(j),(s*.651,.3+.045*j,-2.234),(.175,.008,.016),m['coat'],base,.003,(0,-s*.17,0))
    block('FrontHousing'+k,(s*.53,.606,-2.208),(.356,.138,.042),m['seal'],base,.018,(0,-s*.102,0))
    for j,x in enumerate([.409,.545,.638]):
      z=-2.239 + .102*(x-.53)
      r=[.042,.047,.025][j]
      key=k+str(j)
      def lens(name,profile,mat):
        lathe(name,profile,m[mat],base,2,(s*x,.606,z))
      lens('Bevel'+key,[(.01,r*.66),(.012,r+.008),(-.01,r+.003),(-.012,r-.002),(.002,r*.66)],'foil')
      lens('Reflect'+key,[(.01,.001),(.011,r*.8),(-.005,r*.806),(-.008,.001)],'lens')
      lens('Head_'+k if j==0 else 'Bulb'+key,[(.003,.0008),(.003,r*.67),(-.007,r*.72),
           (-.014,r*.48),(-.016,.0008)],'head')
    block('Signal_F'+k,(s*.737,.602,-2.19),(.114,.115,.055),m['signal'],base,.023,(0,-s*.35,0))
    for j in range(5):
      block('AmberRib'+str(j)+k,(s*(.701+j*.016),.602,-2.232+.006*j),
            (.006,.077,.008),m['pin'],base,.002,(0,-s*.35,0))
    block('RearGasket'+k,(s*.547,.725,2.204),(.485,.226,.048),m['gasket'],base,.023,(0,s*.045,0))
    block('RearBezel'+k,(s*.547,.725,2.217),(.477,.214,.038),m['dark'],base,.015,(0,s*.045,0))
    block('Reverse_'+k,(s*.32,.518,2.273),(.081,.033,.008),m['reverse'],base,.003)
    block('RearReflector'+k,(s*.696,.344,2.184),(.095,.037,.018),m['lacquer'],base,.008,(0,s*.326,0))
    for j,x in enumerate([.427,.66]):
      z=2.24 - j*.011
      name=k+str(j)
      def lens(part,profile,mat):
        lathe(part,profile,m[mat],base,2,(s*x,.727,z),steps=80)
      lens('Collar'+name,[(-.018,.084),(-.019,.101),(-.006,.104),(.004,.101),(.006,.092)],'gasket')
      lens('Lip'+name,[(-.015,.085),(.002,.096),(.011,.095),(.013,.09)],'lacquer')
      lens('Running'+name,[(-.011,.078),(.013,.091),(.016,.089),(.016,.081)],'run')
      lens('Brake_'+k if not j else 'OuterStop'+k,[(-.01,.047),(-.01,.083),(.012,.084),
           (.018,.075),(.019,.059),(.016,.052)],'stop')
      lens('Reflector'+name,[(-.013,.001),(-.014,.055),(.013,.054),(.016,.001)],'lacquer')
      lens('Signal_R'+k if j else 'Inner'+k,[(.009,.001),(.011,.043),(.017,.042),(.019,.001)],
           'signal' if j else 'stop')
      for i,r in enumerate([.046,.056,.076]):
        lens('Prism'+str(i)+name,[(.012,r-.001),(.021,r-.001),(.021,r+.001),(.012,r+.001)],'lacquer')
  for j,x in enumerate([-.567,-.47]):
    lathe('TailPipe'+str(j),[(-.178,.034),(-.178,.044),(.021,.043),(.024,.041),(.024,.037)],
          m['foil'],base,2,(x,.222,2.225))
    lathe('Soot'+str(j),[(-.04,.001),(-.04,.038),(.018,.037),(.012,.001)],
          m['liner'],base,2,(x,.222,2.225))


def wing(base,m):
  support=mount('Wing',(0,.924,2.054),base)
  for s,tag in [(-1,'L'),(1,'R')]:
    rows=[]
    for t in steps(16):
      x=s*(.659+.027*t)
      y=-.035+.158*t
      z=.03-.016*t
      rows.append([(x+.036*(1.18-.31*t)*u,y,z+.093*v) for u,v in [
        (-1,-.72),(-.88,-1),(.85,-1),(1,-.74),(1,.8),(.8,1),(-.8,1),(-1,.84)]])
    sheet('Stay'+tag,rows,m['coat'],support,wrap=True)
  # Blunt leading edge, fine trailing edge, rounded spanwise tips.
  points=[]
  path=[(-.115,-.009),(-.111,.006),(-.093,.017),(-.058,.026),(-.011,.028),
        (.055,.023),(.117,.019),(.127,.012),(.124,.005),(.079,.001),
        (-.042,-.026),(-.097,-.024)]
  for x in [-.749,-.747,-.741,-.722,-.685,-.55,-.3,0,.3,.55,.685,.722,.741,.747,.749]:
    f=min(1,.19+(.749-abs(x))/.015)
    points.append([(x,.12+f*y+.009*(x/.75)**2,.017+f*z-.034*(x/.75)**2) for z,y in path])
  sheet('Airfoil',points,m['coat'],support,wrap=True,flip=True)
  for i,row in enumerate([points[0],points[-1]]):
    mesh('WingTip'+str(i),row,[tuple(range(len(row)))[::1 if i else -1]],m['coat'],support)
  block('ThirdLight',(0,.109,.124),(.384,.019,.015),m['stop'],support,.006)
