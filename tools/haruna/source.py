"""Fetch reference samples once. uv run --with pillow tools/haruna/source.py ways.json"""
import json
import math
import sys
from functools import cache
from pathlib import Path
from subprocess import check_output
from PIL import Image

here = Path(__file__).parent
folder = Path(sys.argv[1]).parent

@cache
def tile(name, z, x, y):
  ext = 'geojson' if name == 'experimental_rdcl' else 'png'
  file = folder / f'{name}-{x}-{y}.{ext}'
  if not file.exists():
    url = f'https://cyberjapandata.gsi.go.jp/xyz/{name}/{z}/{x}/{y}.{ext}'
    file.write_bytes(check_output(['curl','--retry','2','-fsSL',url]))
  if ext == 'png':
    return Image.open(file).convert('RGB')
  return json.loads(file.read_bytes())['features']

def grid(lon, lat, z):
  return ((lon+180)/360*2**z,(1-math.asinh(math.tan(math.radians(lat)))/math.pi)*2**(z-1))

def height(lon,lat,z):
  u,v=grid(lon,lat,z)
  x,y=u*256-.5,v*256-.5
  total=0
  for a in [int(x),int(x)+1]:
    for b in [int(y),int(y)+1]:
      r,g,h=tile('dem5a_png' if z==15 else 'dem_png',z,a//256,b//256).getpixel((a%256,b%256))
      assert r<128,(lon,lat,r)
      total+=(r*65536+g*256+h)*.01*(1-abs(x-a))*(1-abs(y-b))
  return round(total,2)

def anchor(lon,lat):
  x,y=grid(lon,lat,16)
  ways=tile('experimental_rdcl',16,int(x),int(y))
  points=[(u,v,w['properties']['rnkWidth']) for w in ways if w['properties']['rdCtg']=='都道府県道'
    for u,v in w['geometry']['coordinates']]
  a,b,width=min(points,key=lambda p:math.hypot(.805*(p[0]-lon),p[1]-lat))
  return [a,b,height(a,b,14),width]

checks=[anchor(x,y) for x,y in [ (138.8900,36.4770),(138.8963,36.4822),
    (138.9059,36.4997),(138.9131,36.4978)]]
ways=json.loads(Path(sys.argv[1]).read_bytes())['elements']
node=2075596577
rows=[]
while node!=1034113279:
  w=next(w for w in ways if w['nodes'][-1]==node)
  node=w['nodes'][0]
  for p in w['geometry'][::-1][int(bool(rows)):]:
    a,b=p['lon'],p['lat']
    rows.append([a,b,height(a,b,15)])
    if len(rows)>1:
      u,v,_=rows[-2]
      n=math.ceil(math.hypot(90000*(a-u),111000*(b-v))/6)
      for i in range(1,n):
        x,y=round(u+i*(a-u)/n,8),round(v+i*(b-v)/n,8)
        rows.insert(-1,[x,y,height(x,y,15)])
print(len(rows),checks)
(here/'samples.json').write_text(json.dumps(dict(rows=rows,checks=checks),ensure_ascii=False,separators=(',',':'))+'\n')
