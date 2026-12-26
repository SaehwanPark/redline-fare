"""Side elevation first. The waist rises continuously into the rear deck."""
from math import exp, sin, pi
from kit import block, rail, sheet
from surface import arc, curve, mix, steps, well, window


def build(base, m):
  top = curve([(-2.21,.687,.752),(-1.87,.746,.833),(-1.2,.794,.861),(-.75,.807,.835),
               (.29,.839,.824),(1.21,.888,.878),(1.81,.921,.846),(2.203,.893,.781)])
  centers = [-1.3075,1.3075]
  def section(z):
    peak,w = top(z)
    y = well(z,centers,.376,.141,.321)
    return [(w-.047,y),(w-.014,mix(y,peak,.18)),(w,mix(y,peak,.63)),
            (w-.003,peak-.058),(w-.033,peak-.024),(.727,peak),(.42,peak+.008),(0,peak+.013)]
  zs = steps(254,-2.21,2.203)
  for s, tag in [(-1,'L'), (1,'R')]:
    sheet('Ribbon'+tag,[[(s*x,y,z) for x,y in section(z)] for z in zs],m['coat'],base,flip=s<0)
    rail('Waist'+tag,[(s*(top(z)[1]-.006),top(z)[0]-.06,z) for z in zs],.006,m['dark'],base)
    for j,c in enumerate(centers):
      arc(c,s,.376,.321,lambda y,z:top(z)[1]-.045,m['seal'],base,tag+str(j))
    block('Sill'+tag,(s*.802,.168,0),(.073,.097,1.80),m['coat'],base,.017)
  # The glasshouse sits on the visually continuous shoulder.
  spine = [(-.861,.813,.749),(-.686,.932,.709),(-.231,1.236,.61),
           (-.09,1.301,.59),(.45,1.313,.589),(.782,1.283,.60),
           (1.05,1.174,.647),(1.612,.899,.72)]
  c = curve(spine)
  for j,(z0,z1,mat) in enumerate([(-.861,-.16,'glass'),(-.16,.792,'coat'),(.792,1.612,'glass')]):
    sheet('Top'+str(j),[[(v*c(z)[1],c(z)[0]+.027*(1-v*v),z) for v in steps(18,-1,1)]
          for z in steps(24,z0,z1)],m[mat],base,flip=True)
  for s, tag in [(-1,'L'),(1,'R')]:
    def rim(z):
      return (s*c(z)[1],c(z)[0],z)
    belt = lambda z: (s*.735,top(z)[0]-.009,z)
    for j,(z0,z1,z2,z3,mat) in enumerate([
      (-.861,-.833,-.861,-.69,'coat'),(-.833,.504,-.69,.56,'glass'),
      (.504,.589,.56,.629,'gloss'),(.589,.76,.629,1.17,'glass'),
      (.76,1.612,1.17,1.612,'coat')]):
      rows=[[belt(mix(z2,z3,t)),rim(mix(z0,z1,t))] for t in steps(24)]
      sheet('Pillar'+tag+str(j),rows,m[mat],base,flip=s<0)
    rail('Trim'+tag,[rim(z) for z in steps(50,-.83,1.598)],.023,m['coat'],base)
  block('Horizon',(0,1.012,2.077),(1.507,.057,.183),m['coat'],base,.021)
  for s in [-1,1]:
    block('Support'+str(s),(s*.672,.947,2.063),(.056,.155,.17),m['coat'],base,.018)
