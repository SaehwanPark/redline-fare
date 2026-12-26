"""Continuous transverse sections with a return into the cooling duct."""
from math import sin,pi
from kit import sheet,rail,block
from surface import curve,steps,well,arc,mix
from .greenhouse import surround


def build(p,m):
  shoulder=curve([(-2.083,.839,.516),(-1.967,.845,.567),(-1.638,.872,.641),
    (-1.273,.886,.714),(-.872,.864,.734),(-.171,.855,.747),
    (.512,.873,.757),(.867,.893,.784),(1.241,.905,.811),
    (1.574,.899,.818),(1.958,.864,.829),(2.103,.828,.798)])
  def sill(z):
    w,h=shoulder(z)
    return w,h-.009
  for s,k in [(-1,'L'),(1,'R')]:
    rows=[]
    for z in steps(423,-2.086,2.111):
      w,h=shoulder(z)
      x=well(z,[-1.265,1.265],.346 if z<0 else .37,.137,.312 if z<0 else .335)
      hollow=min(1,max(0,(z+.536)/1.232))
      a=hollow*hollow*min(1,max(0,(.787-z)/.088))
      profile=[(w-.033,x),(w-.012,mix(x,h,.09)),(w-.006,mix(x,h,.182)),
        (w-.011-.056*a,mix(x,h,.231)),(w-.024-.126*a,mix(x,h,.306)),
        (w-.019-.167*a,mix(x,h,.461)),(w-.011-.117*a,mix(x,h,.695)),
        (w-.005-.016*a,mix(x,h,.752)),(w,mix(x,h,.777)),(w-.001,mix(x,h,.816)),
        (w-.003,mix(x,h,.911)),(w-.016,h-.009),(w-.053,h)]
      rows.append([(s*u,v,z) for u,v in profile])
    sheet('CrossSection'+k,rows,m['coat'],p,flip=s<0)
    rail('Shoulder'+k,[line[-1]for line in rows],.0029,m['dark'],p)
    for i,(z,r,h) in enumerate([(-1.265,.346,.312),(1.265,.37,.335)]):
      arc(z,s,r,h,lambda y,z:shoulder(z)[0]-.033,m['liner'],p,k+str(i))
    normal=curve([(-2.05,.527),(-1.62,.642),(-1.054,.695),(-.4,.682),
            (.891,.736),(1.398,.793),(1.714,.79),(2.104,.821)])
    for j,(lo,hi) in enumerate([(-2.059,-2.031),(-2.031,-1.617),(-1.617,2.114)]):
      inner=[]
      skin=[]
      for z in steps(64 if j==2 else 12,lo,hi):
        w,h=shoulder(z)
        a=.744 if j==1 else 0
        skin.append([(s*(w-.053)*t,mix(normal(z)[0],h,t**4),z)for t in steps(30,1,a/(w-.053))])
        if j==1:
          inner.append([(s*u,normal(z)[0]+.002*u,z)for u in steps(10,.399,0)])
      sheet('Bonnet'+k+str(j),skin,m['coat'],p,flip=s<0)
      if inner:sheet('Inset'+k,inner,m['coat'],p,flip=s<0)
    tunnel=[]
    for t in steps(16):
      z=.594+.175*t
      tunnel.append([(s*x,y,z+v)for x,y,v in [(.804+.066*t,.298,.005),(.77+.099*t,.364,.009),
        (.761+.108*t,.507,0),(.782+.092*t,.578,-.037)]])
    sheet('Port'+k,tunnel,m['liner'],p,flip=s<0)
    rail('Fold'+k,[(s*.832,.287,-.214),(s*.847,.284,.45),(s*.873,.31,.758),
      (s*.89,.572,.745)],.017,m['coat'],p)
    block('Sill'+k,(s*.831,.166,-.023),(.098,.068,1.706),m['coat'],p,.033)
    rail('Door'+k,[(s*x,y,z)for x,y,z in [(.864,.714,-.771),(.856,.641,-.794),
      (.835,.22,-.744),(.832,.211,.339),(.837,.23,.462),(.825,.306,.501),
      (.775,.543,.523),(.877,.641,.536),(.866,.743,.53)]],.004,m['seal'],p)
  surround(p,m,sill)

