"""Rear sections first. A trapezoidal C-pillar dies into the haunch."""
from math import cos, pi, sin
from kit import block, rail, sheet
from surface import arc, blend, cubic, steps, well


def build(base, m):
  centers = [-1.3075,1.3075]
  # X/Y control sections in metres, from the rear face towards the nose.
  deck = [(2.207,.808,.911,.779), (1.77,.872,.938,.772),
          (1.184,.883,.944,.738),(.562,.846,.884,.755)]
  doors = [deck[-1],(.194,.835,.853,.769),(-.39,.804,.821,.751),(-.93,.855,.827,.752)]
  front = [doors[-1],(-1.19,.896,.807,.723),(-1.93,.863,.74,.709),(-2.21,.752,.681,.696)]
  parts = []
  for band in [deck,doors,front]:
    parts += [cubic(band,t) for t in steps(88)[:-1]]
  parts.append(front[-1])
  for s,tag in [(-1,'L'),(1,'R')]:
    rows=[]
    for z,w,h,c in parts:
      floor = well(z,centers,.374,.148,.331)
      row = [(w-.024,floor),(w-.018,(h+floor)*.5-.015),
             (w,h-.096),(w-.002,h-.066),(w-.018,h-.029),(c,h-.012),
             (c-.028,h-.014),(.45,h-.006),(0,h)]
      rows.append([(s*x,y,z) for x,y in row])
    sheet('Press'+tag,rows,m['coat'],base,flip=s>0)
    rail('Edge'+tag,[r[3] for r in rows],.005,m['rim'],base)
    block('Skirt'+tag,(s*.812,.16,0),(.086,.066,1.809),m['coat'],base,.016)
    for j,c in enumerate(centers):
      def width(y,z):
        return min(parts,key=lambda v:abs(v[0]-z))[1]-.022
      arc(c,s,.374,.331,width,m['seal'],base,tag+str(j))
  # Cabin rings join the inclined backlight, crown and windshield.
  a=[(.73,.901,1.657),(.683,1.039,1.35),(.64,1.228,.91),(.591,1.29,.709)]
  b=[a[-1],(.596,1.326,.554),(.618,1.318,.071),(.599,1.275,-.109)]
  c=[b[-1],(.653,1.206,-.329),(.705,.959,-.721),(.73,.792,-.958)]
  for i,segment in enumerate([a,b,c]):
    rows=[]
    for t in steps(32):
      w,h,z=cubic(segment,t)
      rows.append([(u*w,h+.029*(1-u*u),z+(.04-i*.04)*(1-u*u)) for u in steps(22,-1,1)])
    sheet('Hoop'+str(i),rows,m['coat' if i==1 else 'glass'],base)
  for s,tag in [(-1,'L'),(1,'R')]:
    for i,(segment,start,end,key) in enumerate([
        (a,(.732,.884,1.657),(.763,.851,1.07),'coat'),
        (b,(.763,.851,1.07),(.764,.794,-.159),'glass'),
        (c,(.764,.794,-.159),(.73,.776,-.958),'glass')]):
      rows=[]
      for t in steps(21):
        line = [blend(start,end,t),cubic(segment,t)]
        rows.append([(s*x,y,z) for x,y,z in line])
      sheet('Quarter'+tag+str(i),rows,m[key],base,flip=s>0)
      rail('Frame'+tag+str(i),[r[1] for r in rows],.018 if i==1 else .032,m['coat'],base)
      rail('Weatherstrip'+tag+str(i),[r[0] for r in rows],.023,m['seal'],base)
    rail('Post'+tag,[(s*.765,.82,.54),(s*.61,1.309,.47)],.042,m['gloss'],base)
    rail('Bridge'+tag,[(s*.678,.893,2.027),(s*.701,1.069,2.042)],.049,m['coat'],base)
  block('Spoiler',(0,1.058,2.066),(1.502,.06,.221),m['coat'],base,.026,(-.07,0,0))
