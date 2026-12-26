"""Read the recorded Chrome mattes and 120 Hz traces, with no GPU or network."""
from gzip import decompress
from hashlib import sha256
import json
from pathlib import Path
import sys

import numpy as np
from PIL import Image

base = Path(sys.argv[1] if len(sys.argv)>1 else "docs/data/av/65a")
cars = ["r32","nsx","ae86","idr"]
stages = {
  "baseline":["far"], "design":["fixed","aligned"], "redesign":["road","horizon"],
  "implementation":["optical","support"], "final":["far","near"],
  "final-gl":["far","near"], "hill":["far","near"]
}
def parse(path):
  return json.loads(path.read_text())
def verify(path, expected):
  assert sha256(path.read_bytes()).hexdigest()==expected, path
def pairs(path,ids):
  seq=parse(path)
  assert len(seq)==len(ids)
  for pair,hashes in zip(seq,ids):
    assert pair["hashes"]==hashes and hashes[0]!=hashes[1]
    assert sorted(pair["xy"])==[0,1] and pair["yx"]==pair["xy"][::-1]
    assert pair["refs"][0] in (0,1,7,8) and pair["refs"][1] in range(2,7)
def measure(path,row):
  verify(path,row["mask"])
  v=np.asarray(Image.open(path))
  assert v.shape[:2]==(900,1440)
  y,x=np.where(v[:,:,2]==255)
  wing=np.where(v[:,:,1]==255)[0]
  road=row["road"]
  got=dict(span=x.max()-x.min()+1,area=len(x),min=x.min(),max=x.max(),
           top=y.min(),bottom=y.max(),gap=road-1-y.max(),tail=len(wing),
           wingGap=road-1-wing.max() if len(wing) else None,
           center=((x>=576)&(x<864)&(y>=road*0.34)&(y<road*0.55)).sum())
  assert all(row[k]==a for k,a in got.items()),path
  assert abs(row["percent"]-100*got["span"]/1440)<1e-8
  if path.with_suffix(".jpg").is_file():
    verify(path.with_suffix(".jpg"),row["image"])

traces,raw,photos={},{},{}
n=0
for case,options in stages.items():
  hill=case=="hill"
  names=["r32-60","ae86-444","ae86-762"] if hill else ["r32-100","nsx-150","ae86-100","idr-0","idr--80"]
  for choice in options:
    d=base/case/choice
    for id in (["r32","ae86"] if hill else cars):
      data=parse(d/(id+".json"))
      backend="WebGPU→WebGL2" if case=="final-gl" else "WebGPU"
      assert data["id"]==id and data["backend"]==backend
      key=(hill,id)
      trace=base/("hill" if hill else "baseline")/"far"/(id+".json.gz")
      if key not in traces:
        payload=decompress(trace.read_bytes())
        traces[key]=json.loads(payload),sha256(payload).hexdigest(),data["shifts"]
      ticks,digest,shifts=traces[key]
      assert (data["trace"],data["shifts"])==(digest,shifts)
      assert all(t[0]==i+1 for i,t in enumerate(ticks))
      assert len(data["rows"])==(3 if hill else 4)
      for i,row in enumerate(data["rows"]):
        name=row["name"]
        assert name==id+"-"+str(([60,444,762] if hill else [0,100,150,-80])[i])
        photos[case,choice,name]=row["image"]
        measure(d/(name+".png"),row)
        n+=1
        tick=row["tick"]
        if tick:
          actual=ticks[tick-1]
          assert actual[4]==row["speed"] and actual[5]==row["gear"] and bool(actual[7])==row["braking"]
        else:
          assert row["speed"]==0
        if case=="baseline":
          raw[name]=row
        if not hill:
          assert abs(row["speed"]-abs(row["kmh"]))<0.5
          assert raw[name]["tick"]==tick
          if choice=="far" and case=="final":
            assert {k:r for k,r in row.items() if k!="image"}=={k:r for k,r in raw[name].items() if k!="image"}
        if case=="design":
          continue
        if choice!="far":
          assert row["gap"]>0 and row["center"]==0
          if hill:
            assert row["degrees"]==64 and 0<row["leadRow"]<row["top"]
          elif id=="idr":
            assert row["tail"]>0 and row["wingGap"]>0
          elif i==1:
            assert 16<=row["percent"]<=18
          if not hill and i==2:
            assert row["span"]>raw[name]["span"]
        if case in ("final","hill"):
          assert (d/(name+".jpg")).is_file()
  if len(options)>1:
    pairs(base/case/"comparison.json",[[photos[case,c,n] for c in options] for n in names])

for lang in ["ko","en"]:
  settings=base/"settings"
  b=parse(settings/(lang+".json"))
  assert b["errors"]==[] and b["far"]==dict(mode="cockpit",fov=72,hideMeter=True,farChase=True)
  assert b["reset"]==dict(mode="chase",fov=64) and b["hidden"]["farChase"]
  assert b["denied"] and b["fit"][0]<=b["fit"][1] and b["fit"][2]<=b["fit"][3]
  for path,digest in b["shots"].items():
    verify(settings/path,digest)
for label,options in [("menu",["stack","inline"]),("options",["parallel","rows"])]:
  settings=base/"menus"
  pairs(settings/(label+".json"),[[sha256((settings/(lang+"-"+c+".jpg")).read_bytes()).hexdigest() for c in options] for lang in ("ko","en")])
print(n,"mattes",sum(len(t[0]) for t in traces.values()),"ticks, 2 storage recoveries")
