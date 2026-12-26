"""Freeze two independent Chrome replays, then audit the archive without a browser."""
from argparse import ArgumentParser
from array import array
from gzip import decompress
from hashlib import sha256
import json
from math import isfinite
from pathlib import Path
from shutil import copyfile
from subprocess import run
from tempfile import TemporaryDirectory
import wave

ROOT = Path("docs/data/av/63a")
GOLD = Path("docs/data/drive/62a")
CLIPS = {
  "city": (7740, "midday", [[7972, "curb", "aligning"], [8174, "dispatch", "to_dropoff"]]),
  "gp": (2220, "late_night", [[2430, "brake", 1]]),
  "north": (6720, "midday", [[6915, "gate0", 24]]),
  "south": (300, "evening_rush", [[525, "rank", 1]]),
  "down": (420, "late_night", [[622,"ahead",1], [662,"clear",1], [781,"pass",1]]),
  "practice": (0, "midday", [[387,"gear",2], [397,"brake",1]]),
  "up": (1920, "morning_rush", [[2137,"ahead",1], [2175,"clear",1], [2294,"pass",1]]),
}


def require(ok, why):
  if not ok:
    raise ValueError(why)


def load(path):
  return json.loads(decompress(path.read_bytes()))


def digest(data):
  return sha256(data).hexdigest()


def controls(name, count):
  if name == "city":
    keys = load(GOLD / "inputs.json.gz")["city"]["frames"][:count // 6]
  elif name == "practice":
    keys = [""] * 10 + ["W"] * 56 + ["S"] * 14
  else:
    data = decompress((ROOT / f"{name}.f64.gz").read_bytes())
    require(len(data) >= count * 24 and len(data) % 24 == 0, "short tape")
    return data
  return json.dumps(keys, separators=(",", ":")).encode()


def check(name, take, pcm):
  start, light, cues = CLIPS[name]
  end = start + 480
  gold = load(GOLD / "candidate.json.gz")
  require(take["id"] == name and take["archive"] == gold["zip"], "wrong build")
  require(take["start"] == start and take["frames"] == 240, "wrong window")
  require(take["input"] == digest(controls(name, end)), "wrong input")
  require(take["seed"] == (20261219 if name in ("city","practice") else 71), "wrong seed")
  require(take["light"] == light and take["view"] == "chase", "view changed")
  require(take["backend"] == "WebGPU" and take["viewport"] == {"width":1440,"height":900}, "screen")
  require(set(take["files"]) <= set(gold["files"]) and "index.html" in take["files"], "site")
  rows = take["rows"]
  require(len(rows) == end and len(take["camera"]) == 240, "missing ticks")
  for i, row in enumerate(rows, 1):
    require(row[0] == i and all(map(isfinite, row)), f"invalid tick {i}")
    require(row[10] == 0 and not any(row[16::6]), f"collision at {i}")
  for i, camera in enumerate(take["camera"]):
    require(camera[0] == start + i * 2 + 2 and len(camera) == 9 and
            all(map(isfinite,camera)) and 0 < camera[1] < 180, f"camera at frame {i}")
  events = take["events"]
  for cue in cues:
    require(cue in events, f"missing cue {cue}")
  require([row[0] for row, prev in zip(rows[1:], rows) if row[4] != prev[4]] ==
          [t for t,k,_ in events if k == "gear" and t > 1], "shift ticks")
  if name == "south":
    require(rows[523][14] < rows[523][20] and rows[524][14] >= rows[524][20] and
            rows[524][14] > 0 and rows[-1][14] - rows[-1][20] > 5, "false pass")
  if name == "city":
    require(rows[8173][5] == 0 and rows[-1][5] > 5, "did not stop and depart")
  if name == "practice":
    require(next(r[0] for r in rows if r[7] > 0) == 61 and max(r[5] for r in rows) > 50, "launch")
  if name in ("gp", "down", "up"):
    ref = load(GOLD / "inputs.json.gz")
    if name == "gp":
      recorded = [[t,int(k[4:]),v] for t,k,v in events if k.startswith("gate") and v]
      require(recorded == [g for g in ref["race"]["gates"] if g[0] <= end], "GP gates")
    else:
      duel = next(d for d in ref["duels"] if d["route"] == name)
      for j in range(2):
        require([t for t,k,v in events if k == "gate"+str(j) and v] ==
                [t for t in duel["gates"][j] if t <= end], "pass gates")
  require(take["audio"] == digest(pcm) and len(pcm) == 48000 * 4 * 4, "wrong PCM")
  samples = array("h", pcm)
  for channel in (0, 1):
    peaks = [max(map(abs,samples[i+channel:i+1600:2])) for i in range(0,len(samples),1600)]
    require(max(peaks) < 32767 and min(max(peaks[i:i+15]) for i in range(226)) > 32, "audio gap")
  require(take["info"]["contexts"] == 1 and take["info"]["frame"] == end//2-1, "audio clock")


def compare(first, second, left, right):
  for key in ("rows","camera","events"):
    for i,(a,b) in enumerate(zip(first[key], second[key], strict=True)):
      require(a == b, f"{key} differs at {i+1}")
  for key in ("input","roster","light","archive","seed","view","backend"):
    require(first[key] == second[key], "changed " + key)
  require(first["info"]["shifts"] == second["info"]["shifts"], "audio cue")
  error = [abs(a-b) for a,b in zip(array("h",left),array("h",right),strict=True)]
  require(max(error) <= 1, "changed game audio")
  return {"pcmChanged":sum(bool(e) for e in error), "peakError":max(error),
          "repeatAudio":second["audio"],"repeatTrace":digest(json.dumps(second["rows"]).encode())}


def encode(folder, name, out):
  run(["ffmpeg","-hide_banner","-loglevel","error","-framerate","60","-i",str(folder/"%d.jpg"),
       "-frames:v","240","-c:v","libx264","-crf","17","-pix_fmt","yuv420p","-g","30",
       "-preset","medium","-movflags","+faststart","-an",str(out/f"{name}.mp4")],check=True)


def freeze(name, movie, repeat, out):
  first,second = [load(f/name/"report.json.gz") for f in (movie, repeat)]
  left,right = [(f/name/"sound.pcm").read_bytes() for f in (movie,repeat)]
  check(name,first,left)
  check(name,second,right)
  proof = compare(first,second,left,right)
  encode(movie/name, name, out)
  with wave.open(str(out/f"{name}.wav"),"wb") as stream:
    stream.setparams((2,2,48000,0,"NONE","PCM"))
    stream.writeframes(left)
  copyfile(movie/name/"report.json.gz", out/f"{name}.json.gz")
  proof["frames"] = [digest((movie/name/f"{i}.jpg").read_bytes()) for i in range(240)]
  proof["files"] = {ext:digest((out/f"{name}.{ext}").read_bytes()) for ext in ("mp4","wav","json.gz")}
  proof["repeat"] = digest((repeat/name/"report.json.gz").read_bytes())
  return proof


def verify(name, root, proof):
  for ext in ("json.gz","wav","mp4"):
    require(digest((root/f"{name}.{ext}").read_bytes()) == proof["files"][ext], "corrupt "+ext)
  with wave.open(str(root/f"{name}.wav"),"rb") as stream:
    require(stream.getparams()[:4] == (2,2,48000,192000), "sound format")
    pcm = stream.readframes(192000)
  take = load(root/f"{name}.json.gz")
  check(name,take,pcm)
  require(proof["repeatTrace"] == digest(json.dumps(take["rows"]).encode()), "replay mismatch")
  require(len(proof["frames"]) == 240 and len(set(proof["frames"])) > 180, "frozen picture")
  info = run(["ffmpeg","-hide_banner","-i",str(root/f"{name}.mp4"),"-map","0:v:0",
              "-fps_mode","passthrough","-f","framemd5","-"],capture_output=True,check=True,text=True)
  require("Audio:" not in info.stderr and "1440x900" in info.stderr and "60 fps" in info.stderr, "video tracks")
  pts = [int(line.split(",")[2]) for line in info.stdout.splitlines() if not line.startswith("#")]
  require(pts == list(range(240)), "missing presentation frames")
  return take


if __name__ == "__main__":
  parser = ArgumentParser()
  parser.add_argument("--freeze",type=Path,nargs=2,metavar=("MOVIE","REPEAT"))
  parser.add_argument("--out",type=Path,default=ROOT)
  parser.add_argument("--only",choices=CLIPS,nargs="+")
  args = parser.parse_args()
  root = args.out
  root.mkdir(exist_ok=True,parents=True)
  index = root/"proof.json"
  manifest = json.loads(index.read_text()) if index.exists() else {}
  for name in args.only or CLIPS:
    if args.freeze:
      with TemporaryDirectory(dir=root) as tmp:
        stage = Path(tmp)
        proof = freeze(name,*args.freeze,stage)
        verify(name,stage,proof)
        for file in stage.iterdir():
          file.replace(root/file.name)
        manifest[name] = proof
        index.write_text(json.dumps(manifest,indent=2)+"\n")
    else:
      verify(name,root,manifest[name])
    print(name, CLIPS[name][0]+480, "ticks", manifest[name]["peakError"], "PCM units",flush=True)
