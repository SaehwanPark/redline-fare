"""Adversarial controls for the 63A evidence reader. Originals are read-only."""
from copy import deepcopy
from pathlib import Path
from tempfile import TemporaryDirectory
import json
import wave
from baseline import ROOT, load, check, compare, verify, require


def reject(call, reason):
  try:
    call()
  except ValueError as error:
    require(reason in str(error), str(error))
    print("rejected", error)
    return
  raise AssertionError("did not detect " + reason)


name = "south"
proof = json.loads((ROOT / "proof.json").read_text())[name]
take = load(ROOT / (name+".json.gz"))
with wave.open(str(ROOT / (name+".wav")), "rb") as stream:
  pcm = stream.readframes(192000)
for key,reason in [("archive","wrong build"),("input","wrong input")]:
  reject(lambda: check(name,{**take,key:"0"*64},pcm),reason)
for field,index in [("rows",524),("camera",112)]:
  other = deepcopy(take)
  other[field][index][1] += 0.001
  reject(lambda: compare(take,other,pcm,pcm),field+" differs at "+str(index+1))
other = deepcopy(take)
next(event for event in other["events"] if event == [525,"rank",1])[0] += 1
reject(lambda: check(name,other,pcm),"missing cue")
reject(lambda: check(name,take,bytes(len(pcm))),"wrong PCM")
with TemporaryDirectory() as tmp:
  root = Path(tmp)
  for ext in ("wav","json.gz"):
    (root/f"{name}.{ext}").write_bytes((ROOT/f"{name}.{ext}").read_bytes())
  path = root/f"{name}.mp4"
  path.write_bytes((ROOT/f"{name}.mp4").read_bytes()[:-1])
  reject(lambda:verify(name,root,proof),"corrupt mp4")
  path.write_bytes((ROOT/f"{name}.mp4").read_bytes())
  verify(name,root,proof)
print("restored",name)
