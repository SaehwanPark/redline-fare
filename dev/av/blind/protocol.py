"""An envelope for independent media tests. Keep the register, candidate names
and answer keys out of the judge process. A caller retains both receipts."""
from io import BytesIO
import json
from pathlib import Path
from secrets import token_hex, SystemRandom
from hashlib import sha256
import re
import wave

import numpy as np
import pyloudnorm as pyln
from scipy.signal import resample_poly

RATE = 48000
METER = pyln.Meter(RATE)
RANDOM = SystemRandom()
UNKNOWN = '?'
TARGET = -23


def require(ok, message):
  if not ok:
    raise ValueError(message)


def digest(data):
  return sha256(data).hexdigest()


def canonical(obj):
  return json.dumps(obj, sort_keys=True, separators=(',',':'), allow_nan=False).encode()


def same_source(a,b):
  """Allow for PCM rounding after a scalar volume change."""
  if a.shape != b.shape or np.max(abs(a)) < 1e-6:
    return False
  scale = np.sum(a*b) / np.sum(a*a)
  return scale > 0 and np.max(abs(b-scale*a)) < 2/32768


def normalize(samples):
  require(samples.shape == (3*RATE,2) and np.isfinite(samples).all(), 'invalid PCM')
  before = METER.integrated_loudness(samples)
  require(np.isfinite(before), 'silence')
  output = samples * 10 ** ((TARGET-before)/20)
  peak = np.max(abs(resample_poly(output,4,1,axis=0)))
  require(0 < peak < 1, 'true peak clipping')
  pcm = np.rint(output*32767).astype('<i2')
  actual = pcm.astype(float)/32768
  after = METER.integrated_loudness(actual)
  require(abs(after-TARGET) <= .5, 'normalization')
  # Every 50 ms, including lift and reapplication at 122/60 and 146/60 s.
  blocks = actual.reshape(-1,2400,2)
  levels = np.column_stack((np.sqrt(np.mean(blocks**2,axis=(1,2))),np.max(abs(blocks),axis=(1,2))))
  out = BytesIO()
  with wave.open(out,'wb') as wav:
    wav.setparams((2,2,RATE,0,'NONE','PCM'))
    wav.writeframes(pcm.tobytes())
  return out.getvalue(), dict(originalLUFS=round(float(before),4),luFS=round(float(after),4),
                              peak4x=round(float(peak),5), rmsPeak50ms=levels.round(6).tolist())


def seal(root, key, samples):
  """samples contains only the output of the trusted render and leveler."""
  media, vault = root/'questions',root/'private'
  media.mkdir(parents=True)
  vault.mkdir(mode=0o700)
  require(len(key) == 18 and UNKNOWN not in key, 'fleet key')
  order = list(samples)
  RANDOM.shuffle(order)
  register, seen, hashes = {}, set(), set()
  for channel, spec, case, ext, data in order:
    require(spec in key and ext in ('png','mp4','wav'), 'invalid source')
    require((channel,spec,case) not in seen, 'duplicate model')
    seen.add((channel,spec,case))
    fingerprint = digest(data)
    require(fingerprint not in hashes, 'duplicate content')
    hashes.add(fingerprint)
    folder = media/channel
    folder.mkdir(exist_ok=True)
    path = folder/(token_hex(16)+'.'+ext)
    path.write_bytes(data)
    register[str(path.relative_to(media))] = dict(spec=spec,case=case,sha256=fingerprint)
  payload = canonical(dict(key=key,register=register))
  (vault/'register.json').write_bytes(payload)
  return digest(payload)


def inspect(root, receipt):
  data = (root/'private/register.json').read_bytes()
  require(digest(data)==receipt,'source register changed')
  table = json.loads(data)
  wanted = table['register']
  base = root/'questions'
  require(not base.is_symlink(),'linked folder')
  entries = list(base.rglob('*'))
  require(all(not p.is_symlink() and (p.is_file() or p.is_dir()) for p in entries), 'linked media')
  paths = {str(p.relative_to(base)) for p in entries if p.is_file()}
  require(paths == set(wanted) and {str(p.relative_to(base)) for p in entries if p.is_dir()} ==
          {str(Path(p).parent) for p in wanted}, 'file name or caption')
  actual = {}
  for name in sorted(paths):
    require(re.fullmatch(r'[a-z]+/[a-f0-9]{32}\.(wav|mp4|png)',name), 'file name leak')
    actual[name] = digest((base/name).read_bytes())
  require(len(set(actual.values()))==len(paths),'duplicate content')
  bank = {v['sha256']:k for k,v in wanted.items()}
  for name, fingerprint in actual.items():
    if fingerprint != wanted[name]['sha256']:
      if fingerprint in bank:
        raise ValueError('swapped source')
      raise ValueError('changed media '+Path(name).suffix)
  return table


def freeze(root, receipt, answers):
  table = inspect(root,receipt)
  require(answers.keys()==table['register'].keys(),'incomplete ballot')
  for row in answers.values():
    require(set(row)=={'choice','free'} and (row['choice'] in table['key'] or row['choice']==UNKNOWN),
            'invalid ballot')
    require(row['free'] is None or isinstance(row['free'],str) and 0 < len(row['free']) <= 120,
            'invalid free answer')
  data = canonical(dict(receipt=receipt,answers=answers))
  with (root/'private/locked.json').open('xb') as f:
    f.write(data)
  return digest(data)


def score(root, receipt, lock):
  path = root/'private/locked.json'
  require(path.exists(),'answers not locked')
  payload = path.read_bytes()
  require(digest(payload)==lock,'changed answers')
  ballot = json.loads(payload)
  require(ballot['receipt']==receipt,'unrelated ballot')
  table = inspect(root,receipt)
  key = table['key']
  ids = sorted(key)
  columns = ids+[UNKNOWN]
  normalize_name = lambda name: ''.join(name.lower().split())
  aliases = {normalize_name(name):spec for spec,names in key.items() for name in names}
  require(len(aliases)==sum(map(len,key.values())), 'ambiguous alias')
  counts, free, trials = {}, [], []
  for file, row in ballot['answers'].items():
    channel = Path(file).parts[0]
    spec, case = (table['register'][file][field] for field in ('spec','case'))
    if channel not in counts:
      counts[channel] = [[0]*len(columns) for _ in ids]
    counts[channel][ids.index(spec)][columns.index(row['choice'])]+=1
    trials.append([channel,case,spec,row['choice']])
    if row['free'] is not None:
      free.append([channel,case,spec,row['free'],aliases.get(normalize_name(row['free']),UNKNOWN)])
  return dict(rows=ids,columns=columns,matrix=counts,trials=sorted(trials)), sorted(free)
