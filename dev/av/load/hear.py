"""Blind the two intake paths. Levels and deltas are computed on the raw bus."""
import json
from hashlib import sha256
from pathlib import Path
from secrets import randbelow
from sys import argv
import numpy as np
import pyloudnorm as pyln
from scipy.io.wavfile import write, read

folder = Path(argv[1])
rate = 48_000
meter = pyln.Meter(rate)
base = np.fromfile(folder / 'base.f32', dtype='<f4').astype(float)
assert len(base) == 400 * 268
index = randbelow(2)
data = {'xy': [index, 1-index], 'yx': [1-index, index], 'takes': []}
for i, name in enumerate(('edge', 'response')):
  raw = (folder / f'{name}.f32').read_bytes()
  take = np.frombuffer(raw, dtype='<f4').astype(float)
  assert np.isfinite(take).all() and abs(take).max() < 1
  loudness = meter.integrated_loudness(take)
  match = take * 10 ** ((-23 - loudness) / 20)
  target = folder / ('X.wav' if i == index else 'Y.wav')
  write(target, rate, np.rint(32767 * match).astype(np.int16))
  normalized = meter.integrated_loudness(read(target)[1] / 32768.0)
  assert abs(normalized + 23) < 0.05
  delta = take - base
  def rms(x):
    return np.sqrt(np.mean(x ** 2))
  windows = [[a,b,rms(delta[a*400:b*400]),rms(take[a*400:b*400])] for a,b in
    ((0,24), (120,252), (252,268))]
  data['takes'].append(dict(raw=sha256(raw).hexdigest(), signal=sha256(target.read_bytes()).hexdigest(),
    windows=windows, peak=abs(take).max(), lufs=loudness, matched=normalized))
(folder/'listening.json').write_text(json.dumps(data,indent=2)+'\n')
