"""Continuous fender stations, a rolled wheel return and unbroken canopy."""
from math import cos,sin,pi,sqrt
from kit import sheet, rail, block


def blend(keys,z):
  for a,b in zip(keys,keys[1:]):
    if z<=b[0]:
      t=max(0,min(1,(z-a[0])/(b[0]-a[0])))
      return [x+(y-x)*t for x,y in zip(a[1:],b[1:])]
  return keys[-1][1:]


def form(body,spec,m):
  hubs=[w['center'][1:] for w in spec['wheels'][::2]]
  keys=[(-2.25,.781,-.259),(-2.216,.813,-.208),(-2.152,.839,-.186),
        (-1.973,.887,-.16),(-1.65,.923,-.138),(-1.3,.93,-.117),
        (-.89,.906,-.091),(-.61,.891,-.082),(0,.89,-.083),
        (.74,.912,-.064),(1.24,.93,-.051),(1.64,.926,-.041),
        (2,.901,-.053),(2.16,.872,-.061),(2.224,.839,-.085),(2.25,.806,-.151)]
  stations={l[0] for l in keys}
  for _,z in hubs:
    stations.update([round(z+.417*cos(j*pi/64),7) for j in range(65)])
    stations.update([z-.42,z+.42])
  sections=[]
  for z in sorted(stations):
    w,h=blend(keys,z)
    side=-.831
    for y,hub in hubs:
      if abs(z-hub)<.4170001:
        side=y+sqrt(max(0,.417**2-(z-hub)**2))
    half=[(.60,side+.024),(.84*w,side+.009),(.945*w,side),(.985*w,side+.01),
          (w,side+.022),(.997*w,.72*side+.28*h),(.982*w,.52*side+.48*h),
          (.989*w,.32*side+.68*h),(w,.176*side+.824*h),(.997*w,h-.034),(.983*w,h-.017),
          (.961*w,h+.002),(.92*w,h+.012),(.851*w,h+.005),(.793*w,h),
          (.64*w,h+.009),(.51*w,h+.016),(.39*w,h+.031),(.21*w,h+.037)]
    sections.append([(-x,y,z) for x,y in half]+[(0,h+.039,z)]+[(x,y,z) for x,y in half[::-1]])
  sheet('Coachwork',sections,m['coat'],body,flip=True)
  for s in (-1,1):
    for i,(cy,cz) in enumerate(hubs):
      arch=[]
      for k in range(65):
        a=pi*k/64
        z=cz-.418*cos(a)
        w,_=blend(keys,z)
        arch.append((s*(w-.014),cy+.017+.418*sin(a),z))
      rail(f'Return{i}_{s}',arch,.011,m['coat'],body)
    rail('Sill'+str(s),[(s*(blend(keys,z)[0]-.035),-.804,z) for z in [-.95,-.83,.08,.75,.9]],.024,m['black'],body)
    rail('Cut'+str(s),[(s*(blend(keys,z)[0]-.008),y,z) for y,z in
         [(-.063,.694),(-.105,.709),(-.266,.72),(-.489,.69),(-.735,.621),(-.758,.58)]],.0035,m['seal'],body)
    block('Handle'+str(s),(s*.899,-.182,.517),(.029,.032,.16),m['foil'],body,.012)
  outline=[(-.982,-.064,-.044,.782,.734),(-.82,-.044,.026,.783,.715),
           (-.568,-.041,.143,.79,.68),(-.309,-.038,.248,.79,.642),
           (-.224,-.036,.283,.793,.636),(-.11,-.036,.298,.794,.639),
           (.208,-.033,.316,.797,.645),(.492,-.028,.309,.802,.648),
           (.685,-.018,.286,.804,.654),(.774,-.014,.258,.805,.65),
           (1.211,-.009,.104,.798,.685),(1.494,-.006,.025,.775,.738),
           (1.569,-.004,.011,.77,.743)]
  rows=[]
  for z,low,top,base,roof in outline:
    side=[(base,low-.049),(base,low),(base-.014,.88*low+.12*top),
          (.74*base+.26*roof,.63*low+.37*top),(.33*base+.67*roof,.26*low+.74*top),
          (roof+.027,top-.061),(roof+.018,top-.046),(roof,top-.03),
          (roof-.036,top-.019),(roof*.68,top-.008)]
    rows.append([(-x,y,z) for x,y in side]+[(0,top,z)]+[(x,y,z) for x,y in side[::-1]])
  sheet('Canopy',rows,m['glass'],body,flip=True)
  cap=[[(x,y+.008,z) for x,y,z in row[7:-7]] for row in rows[4:9]]
  sheet('Crown',cap,m['coat'],body,flip=True)
  for s in (-1,1):
    edge=7 if s<0 else -8
    rail('Header'+str(s),[(row[edge][0],row[edge][1]+.003,row[edge][2]) for row in rows],.019,m['coat'],body)
    rail('Belt'+str(s),[(s*(b+.002),low,z) for z,low,_,b,_ in outline],.012,m['seal'],body)
    rail('Divider'+str(s),[(s*.799,-.034,.46),(s*.759,.078,.447),(s*.702,.182,.438),(s*.654,.274,.414)],.027,m['black'],body)
    for j in range(3):
      rail(f'Quarter{j}_{s}',[(s*.79,-.016,.83+.045*j),(s*.711,.127,.744+.041*j),
                              (s*.664,.224,.688+.043*j)],.028,m['coat'],body)
  for s in (-1,1):
    rail('Hood seam'+str(s),[(s*.57,blend(keys,z)[1]+.012,z) for z in [-2.15,-1.973,-1.65,-1.3,-.89]],.0032,m['seal'],body)
