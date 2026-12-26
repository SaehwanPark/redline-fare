"""Inject actual content faults into an isolated duplicate, never the take."""
from argparse import ArgumentParser
from io import BytesIO
import json
from pathlib import Path
from shutil import copytree
from tempfile import TemporaryDirectory

from PIL import Image, ImageDraw, PngImagePlugin
import numpy as np
from protocol import (UNKNOWN, freeze, inspect, normalize, require, same_source,
                      score, seal)
from session import FLEET, save


def reject(log, name, action, expected):
  try:
    action()
  except (ValueError, FileExistsError) as error:
    require(expected in str(error), f'unexpected cause for {name}: {error}')
    log[name]=expected
    return
  raise AssertionError('accepted '+name)


def checks(master, temp):
  receipts = json.loads((master/'receipts.json').read_bytes())
  receipt, lock = receipts['receipt'],receipts['lock']
  root = temp/'copy'
  copytree(master,root)
  issues={}
  table = inspect(root,receipt)
  media = root/'questions'
  answers = root/'private/locked.json'
  valid = score(root,receipt,lock)
  locked = answers.read_bytes()
  ballot = json.loads(locked)['answers']

  def probe(name,reason):
    reject(issues,name,lambda:score(root,receipt,lock),reason)

  def recovery():
    require(score(root,receipt,lock)==valid,'failed recovery')

  def file(channel,car):
    return media/next(k for k,v in table['register'].items()
                      if k.startswith(channel+'/') and v['spec']==car)

  answers.unlink()
  probe('early-reveal','answers not locked')
  key = next(iter(ballot))
  first = ballot[key].copy()
  ballot[key]['free'] = 'NSX NA1'
  filled = freeze(root,receipt,ballot)
  require(score(root,receipt,filled)[1][0][-1]=='nsx','separate alias')
  reject(issues,'rewrite', lambda:freeze(root,receipt,ballot),'File exists')
  probe('changed-answer','changed answers')
  answers.write_bytes(locked)
  ballot[key]=first
  recovery()

  rear=file('rear','r32')
  other=file('rear','nsx')
  renamed=rear.with_name('R32.png')
  rear.rename(renamed)
  probe('filename','file name or caption')
  renamed.rename(rear)
  recovery()
  caption=rear.with_suffix('.vtt')
  caption.write_text('WEBVTT\n\n00:00.000 --> 00:03.000\nSkyline\n')
  probe('caption','file name or caption')
  caption.unlink()
  recovery()
  original=rear.read_bytes()
  im=Image.open(BytesIO(original))
  metadata=PngImagePlugin.PngInfo()
  metadata.add_text('Title','R32')
  im.save(rear,pnginfo=metadata)
  probe('metadata','changed media .png')
  rear.write_bytes(original)
  recovery()
  draw=ImageDraw.Draw(im)
  draw.rectangle((792,296,899,339),fill=252)
  draw.text((811,302),'R32',fill=0,font_size=27)
  im.save(rear)
  probe('plate','changed media .png')
  rear.write_bytes(original)
  recovery()
  rear.write_bytes(other.read_bytes())
  probe('duplicate-frame','duplicate content')
  rear.write_bytes(original)
  recovery()
  reject(issues,'duplicate-model',lambda:seal(temp/'clone',FLEET,[
    ('rear','r32','studio','png',original),
    ('rear','r32','studio','png',other.read_bytes())]),'duplicate model')

  left,right=file('pull','r32'),file('pull','nsx')
  a,b=left.read_bytes(),right.read_bytes()
  left.write_bytes(b)
  right.write_bytes(a)
  probe('engine-swap','swapped source')
  left.write_bytes(a)
  right.write_bytes(b)
  recovery()
  pcm = np.frombuffer(a[44:],'<i2').reshape(-1,2).astype(float)/32768
  different = np.frombuffer(b[44:],'<i2').reshape(-1,2).astype(float)/32768
  require(not same_source(pcm,different),'false gain-only alert')
  raised = np.rint(1.45 * pcm * 32768).astype('<i2')
  require(same_source(pcm,raised.astype(float)/32768),'missed gain change')
  left.write_bytes(a[:44]+raised.tobytes())
  probe('gain-only','changed media .wav')
  left.write_bytes(a)
  recovery()
  reject(issues,'silence',lambda:normalize(np.zeros_like(pcm)),'silence')
  register=root/'private/register.json'
  data=register.read_bytes()
  register.write_bytes(data.replace(b'"r32"',b'"nsx"',1))
  probe('changed-key','register changed')
  register.write_bytes(data)
  recovery()
  return issues


if __name__=='__main__':
  parser=ArgumentParser()
  parser.add_argument('root',type=Path)
  args=parser.parse_args()
  with TemporaryDirectory() as temp:
    results=checks(args.root,Path(temp))
  save(args.root/'faults.json',results)
  print(len(results),'rejected and clean ballot restored')
