"""Independent side-view diagnostic. The only inputs are pixels and a shuffled
list of real length/height pairs in mm. No file names or game metadata."""
from io import BytesIO
from math import hypot
from sys import stdin
import base64
import json
from PIL import Image


def rank(data, rows):
  im = Image.open(BytesIO(base64.b64decode(data)))
  if im.mode != 'L' or im.size != (1200,600):
    raise ValueError('expected calibrated monochrome projection')
  box = im.point(lambda value: 255 if value < 224 else 0).getbbox()
  if box is None:
    return None
  left,top,right,bottom = box
  sizes = ((right-left)*5, (bottom-top)*5)
  distances = sorted((hypot((sizes[0]-w)/100, (sizes[1]-h)/50),i) for i,(w,h) in enumerate(rows))
  if distances[0][0] > 4 or distances[1][0]-distances[0][0] < 0.1:
    return None
  return distances[0][1]


if __name__ == '__main__':
  samples, candidates = json.load(stdin)
  print(json.dumps([rank(data,candidates) for data in samples]))
