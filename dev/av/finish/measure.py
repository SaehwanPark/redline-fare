"""Read actual RGB, with the lamp switch as the sole counterfactual."""

from pathlib import Path
from PIL import Image
import numpy as np
import json
import sys


def read(p):
  meta = json.loads((p / 'meta.json').read_text())
  report = []
  frames = []
  for phase in meta['phases']:
    x, y, name = phase['x'], phase['y'], phase['name']
    view = (x - 82, y - 45, x + 82, y + 63)
    pair = []
    for variant in ['', '-control']:
      shot = Image.open(p / (name + variant + '.png')).convert('RGB')
      if shot.size == (1440, 900):
        shot = shot.crop(view)
      assert shot.size == (164, 108)
      pair.append(np.array(shot, dtype='int16'))
    frames.append(pair[0])
    bright, dim = pair if phase['braking'] else reversed(pair)
    delta = bright - dim
    # A white highlight inside the vehicle silhouette is a separate
    # diagnostic from motion, cabin lights or a specular cue in the road.
    center = pair[0][34:78, 41:123]
    white = center.min(axis=2) >= 245
    response = []
    for j, light in enumerate(phase['lights']):
      if light is None:
        left, top, right, bottom = (36 + 46 * j, 49, 82 + 46 * j, 81)
      else:
        u, v = round(light[0]) - view[0], round(light[1]) - view[1]
        left, top, right, bottom = u - 10, v - 5, u + 10, v + 5
      patch = np.s_[top:bottom, left:right]
      change = delta[patch]
      increased = change[:, :, 0] >= 6
      contrast = np.max(abs(change), axis=2) >= 6
      red = bright[patch][:, :, 0] - bright[patch][:, :, 1]
      roi = contrast & (red >= 30)

      def med(a):
        return np.round(np.median(a[patch][roi], axis=0), 2).tolist() if np.any(roi) else [0] * 3

      response.append(
        dict(
          roi=[left, top, right, bottom],
          up=int(increased.sum()),
          pixels=int(roi.sum()),
          dim=med(dim),
          lit=med(bright),
        )
      )
    report.append(dict(t=phase['tick'], white=int(white.sum()), responses=response))
  return report, frames


def main():
  for path in sys.argv[1:]:
    for p in sorted(Path(path).glob('*/*/*/meta.json')):
      data, frames = read(p.parent)
      out = Image.fromarray(np.hstack(frames).astype('uint8')).resize((1476, 324), Image.Resampling.NEAREST)
      out.save(p.parent / 'strip.png')
      a = data[1]
      lens = a['responses'][0]
      print(
        '/'.join(p.parts[-4:-1]),
        [r['white'] for r in data],
        *[r['pixels'] for r in a['responses']],
        lens['dim'],
        lens['lit'],
      )


if __name__ == '__main__':
  main()
