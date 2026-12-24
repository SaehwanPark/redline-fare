"""Offline, deterministic. uv run tools/haruna/build.py"""
import json
import math
from pathlib import Path

here = Path(__file__).parent
source = json.loads((here/'samples.json').read_text())

def local(lon,lat,h,*_):
  return ((lon-138.9)*89603,h-690,(36.49-lat)*110968)

def stations(path):
  yield path[0]
  d=3
  for a,b in zip(path,path[1:]):
    step=math.dist(a,b)
    while d<=step:
      yield tuple(x+(y-x)*d/step for x,y in zip(a,b))
      d+=3
    d-=step
  if d<2:
    yield path[-1]

def smooth(pts,i,axis,radius):
  # Reflect endpoints about the last sample to preserve the approach slope.
  def sample(k):
    if k<0:return 2*pts[0][axis]-pts[-k][axis]
    if k>=len(pts):return pts[2*len(pts)-2-k][axis] if axis==1 else 2*pts[-1][axis]-pts[2*len(pts)-2-k][axis]
    return pts[k][axis]
  return round(sum(sample(i+j)*(radius+1-abs(j)) for j in range(-radius,radius+1))/(radius+1)**2,4)

def nearest(pts,p):
  return min(range(len(pts)),key=lambda i:(pts[i][0]-p[0])**2+(pts[i][2]-p[2])**2)

def error(pts,p):
  i=nearest(pts,p)
  def measure(a,b):
    dx,dy,dz=[y-x for x,y in zip(a,b)]
    u,v,w=[y-x for x,y in zip(a,p)]
    t=max(0,min(1,(dx*u+dz*w)/(dx*dx+dz*dz)))
    return math.hypot(u-dx*t,w-dz*t),abs(v-dy*t)
  return min(measure(pts[j],pts[j+1]) for j in [i-1,i] if 0<=j<len(pts)-1)

raw=[local(*p) for p in source['rows']]
grid=list(stations(raw))
pts=[tuple(smooth(grid,i,k,(12 if i>len(grid)-45 else 10) if k==1 else 2) for k in range(3)) for i in range(len(grid))]
points=[]
s=0
grades=[]
for i,p in enumerate(pts):
  if i:
    a=pts[i-1]
    s+=math.dist(a,p)
    grades.append(abs(a[1]-p[1])/math.hypot(a[0]-p[0],a[2]-p[2]))
  points.append([round(s,4),*p,3,3,0,1,0,0])
start,end=60,len(points)-61
length=points[end][0]-points[start][0]
print(len(points),length,pts[start][1]-pts[end][1],max(grades),points[-1][0])
errors=[error(pts,p) for p in raw]
pe,he=[max(a) for a in zip(*errors)]
print('source',pe,he)
marks=[]
for name,row in zip(['Summit','Forest','Switchbacks','Ikaho'],source['checks']):
  p=local(*row)
  i=nearest(pts,p)
  marks.append([name,i])
  d,h=error(pts,p)
  print(name,i,points[i][0]-points[start][0],points[end][0]-points[i][0],d,h)
  assert d<=12.5 and h<=10
print("timed max",max(grades[start:end]))
assert pe<=4 and he<=5 and max(grades)<.30
pack=dict(id='haruna',version=1,closed=False,points=points,landmarks=marks,
          sectors=[len(points)//3,2*len(points)//3],gates=[*range(start,end,15),end],
          recovery=[*range(0,len(points)-1,8),len(points)-1])
(here.parents[1]/'public/circuits/haruna.json').write_text(json.dumps(pack,separators=(',',':'))+'\n')
