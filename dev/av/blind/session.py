"""Run from repository root after the booth and --anonymous capture."""
from argparse import ArgumentParser
from base64 import b64encode
from io import BytesIO
from pathlib import Path
from subprocess import run
from tempfile import TemporaryDirectory
import gzip
import json
import sys
import wave

import numpy as np
from PIL import Image

from protocol import (RANDOM, UNKNOWN, canonical, digest, freeze, inspect, normalize,
                      require, score, seal)
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import baseline

HERE = Path(__file__).resolve().parent
KEY = (HERE/'key.json').read_bytes()
FLEET = json.loads(KEY)
STANDARDS = json.loads((HERE/'standards.json').read_bytes())
SOURCE = Path('artifacts/av/63b')


def still(data, silhouette=False):
  src = Image.open(BytesIO(data))
  require(src.mode=='RGBA' and src.size==(1200,600), 'projection')
  alpha = src.getchannel('A')
  l,t,r,b = alpha.getbbox()
  require(l > 0 and t > 0 and r < src.width and b < src.height, 'clipped')
  bg = Image.new('L',src.size,243)
  bg.paste(15 if silhouette else src.convert('L'),mask=alpha)
  out = BytesIO()
  bg.save(out,format='PNG')
  return out.getvalue()


def booth(source):
  index = json.loads((source/'index.json').read_bytes())
  require(index['key']==digest(KEY) and len(index['register'])==len(FLEET),'wrong key')
  samples, proof, inputs = [], {}, set()
  for entry in index['register']:
    car = entry['id']
    require(car in FLEET and car not in proof and entry['blocked']>0,'wrong model')
    require([r[0] for r in entry['trace']]==list(range(2,361,2)), 'wrong trial length')
    inputs.add(digest(canonical([r[-1] for r in entry['trace']])))
    for channel in ('side','front','rear','pcm'):
      data = (source/car/('stereo.f32' if channel=='pcm' else channel+'.png')).read_bytes()
      require(digest(data)==entry['files'][channel], 'changed raw '+channel)
      if channel == 'pcm':
        wav, levels = normalize(np.frombuffer(data,dtype='<f4').reshape(-1,2).astype(float))
        samples.append(('pull',car,'straight','wav',wav))
      else:
        samples.append((channel,car,'studio','png',still(data)))
        if channel=='side':
          samples.append(('silhouette',car,'studio','png',still(data,True)))
    proof[car] = dict(raw=entry['files'],levels=levels,trace=digest(canonical(entry['trace'])))
  require(len(inputs)==1,'unequal driver input')
  return samples,dict(cars=proof,input=inputs.pop(),chrome=index['chrome'])


def ride(folder, name, pin):
  original = baseline.ROOT
  base = baseline.verify(name,original,pin)
  current = baseline.load(folder/'report.json.gz')
  require(current['plates']>0,'plate layer not intercepted')
  pcm = (folder/'sound.pcm').read_bytes()
  baseline.check(name,current,pcm)
  with wave.open(str(original/f'{name}.wav'),'rb') as stream:
    previous = stream.readframes(192000)
  check = baseline.compare(base,current,previous,pcm)
  # Last 180 frames include city pickup and every chosen pass/brake/gear cue.
  first = 60
  car = base['roster'][0]
  offset = first*800
  audio, levels = normalize(np.frombuffer(previous,dtype='<i2').reshape(-1,2)[offset:].astype(float)/32768)
  with TemporaryDirectory() as tmp:
    movie = Path(tmp)/'clip.mp4'
    run(['ffmpeg','-v','error','-framerate','60','-start_number',str(first),'-i',folder/'%d.jpg',
         '-vf','crop=1440:786:0:0,hue=s=0','-an','-sn','-dn','-map_metadata','-1','-frames:v','180',
         '-c:v','libx264','-threads','4','-preset','medium','-crf','16','-pix_fmt','yuv420p',
         '-g','30','-movflags','+faststart',movie],check=True)
    decoded = run(['ffmpeg','-hide_banner','-i',movie,'-f','framemd5','-'],capture_output=True,check=True,text=True)
    stamps = [int(x.split(',')[2]) for x in decoded.stdout.splitlines() if x and not x.startswith('#')]
    require(stamps==list(range(180)) and not any(track in decoded.stderr for track in
            ['Audio:','Subtitle:','Data:']), 'unexpected track')
    video = movie.read_bytes()
  check.update(dict(plates=current['plates'],input=base['input'],car=car,
                    frames=digest(canonical([digest((folder/f'{i}.jpg').read_bytes()) for i in range(first,240)])),
                    ticks=[base['start']+121,base['start']+480],levels=levels))
  return [('ride',car,name,'mp4',video),('event',car,name,'wav',audio)],check


def proposals(root):
  candidates = list(STANDARDS)
  require(set(candidates)==set(FLEET), 'incomplete standards')
  RANDOM.shuffle(candidates)
  judge = (HERE/'rank.py').read_bytes()
  answers = {str(path.relative_to(root/'questions')):{'choice':UNKNOWN,'free':None}
             for path in (root/'questions').glob('*/*')}
  for channel in ('side','silhouette'):
    files = list((root/'questions'/channel).glob('*.png'))
    RANDOM.shuffle(files)
    images = [b64encode(p.read_bytes()).decode() for p in files]
    output = []
    with TemporaryDirectory() as empty:
      for samples in [images,images[::-1]]:
        result = run([sys.executable,'-I','-c',judge.decode()],cwd=empty,check=True,
                     input=canonical([samples,[STANDARDS[c] for c in candidates]]),capture_output=True)
        output.append(json.loads(result.stdout))
    require(output[0]==output[1][::-1] and len(output[0])==18, 'order sensitivity')
    for path, idx in zip(files,output[0],strict=True):
      if idx is not None:
        answers[str(path.relative_to(root/'questions'))]['choice']=candidates[idx]
  return answers


def save(path, data):
  path.write_text(json.dumps(data,indent=2,ensure_ascii=False)+'\n')


def build(source, root):
  samples, proof = booth(source/'booth')
  proof.update(key=digest(KEY),standards=digest(canonical(STANDARDS)),scenes={})
  pins = json.loads((baseline.ROOT/'proof.json').read_bytes())
  for name in baseline.CLIPS:
    print('replay',name,flush=True)
    clips, report = ride(source/'texture'/name,name,pins[name])
    samples.extend(clips)
    proof['scenes'][name]=report
  receipt = seal(root,FLEET,samples)
  inspect(root,receipt)
  # Lock every channel at once. Unmeasured channels receive only abstentions.
  lock = freeze(root,receipt,proposals(root))
  table, free = score(root,receipt,lock)
  proof.update(receipt=receipt,lock=lock,judged=['side','silhouette'],
               media=sorted([[kind,car,case,digest(data)] for kind,car,case,_,data in samples]))
  save(root/'receipts.json',dict(receipt=receipt,lock=lock))
  save(root/'free.json',dict(status='unmeasured',answers=free))
  for file, data in [('proof',proof),('confusion',table),('register',json.loads((root/'private/register.json').read_bytes())),
                     ('locked',json.loads((root/'private/locked.json').read_bytes()))]:
    (root/(file+'.json.gz')).write_bytes(gzip.compress(canonical(data),mtime=0))
  for name in proof['judged']:
    rows = table['matrix'][name]
    print(name,'matches',sum(row[i] for i,row in enumerate(rows)),'unknown',sum(row[-1] for row in rows))
  print('sealed',len(samples),receipt,lock)


if __name__ == '__main__':
  parser = ArgumentParser()
  parser.add_argument('output',type=Path)
  parser.add_argument('--source',type=Path,default=SOURCE)
  args = parser.parse_args()
  build(args.source,args.output)
