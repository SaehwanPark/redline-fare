"""Produce the independent source sheets and two plate removal approaches."""
from pathlib import Path
from subprocess import run
from PIL import Image, ImageOps, ImageDraw
from io import BytesIO

ROOT = Path('artifacts/av/63b')
CHOICES = [('south', 112, 'r32', 0, 2), ('down', 180, 'evo', 1, 5),
           ('practice', 193, 'rr_classic', 0, 6), ('up', 186, 'evo', 0, 9)]


def pairing(path):
  im = Image.open(path)
  background = Image.new('L', im.size, 243)
  background.paste(im.convert('L'), mask=im.getchannel('A'))
  outline = Image.new('L', im.size, 243)
  outline.paste(15, mask=im.getchannel('A'))
  result = Image.new('L', (1200, 840), 243)
  result.paste(background.crop((0, 90, 1200, 510)))
  result.paste(outline.crop((0, 90, 1200, 510)), (0,420))
  return result


def single(path):
  im = Image.open(path).convert('RGBA')
  backdrop = Image.new('RGBA', im.size, (243,243,243,255))
  return Image.alpha_composite(backdrop, im).convert('L')


def rectangle(scene, index):
  source = Path('docs/data/av/63a') / (scene+'.mp4')
  data = run(['ffmpeg','-v','error','-i',source,'-vf',f'select=eq(n\\,{index})',
              '-frames:v','1','-c:v','png','-f','image2pipe','-'],capture_output=True,check=True)
  im = Image.open(BytesIO(data.stdout)).convert('L')
  ImageDraw.Draw(im).rectangle((677,564,763,746),fill=121)
  return im.crop((288, 147, 1152, 784))


def texture(scene, index):
  return ImageOps.grayscale(Image.open(ROOT/'texture'/scene/f'{index}.jpg')).crop((288, 147, 1152, 784))


def record(stage, candidates, output=ROOT):
  args = []
  for n,(scene,index,car,uma,fh) in enumerate(CHOICES):
    paths = []
    for method in candidates:
      folder = output/stage/method.__name__
      folder.mkdir(exist_ok=True,parents=True)
      path = folder/(scene+'.png')
      if stage == 'design':
        view = ['rear','front','side','rear'][n]
        img = method(ROOT/'booth'/car/(view+'.png'))
      else:
        img = method(scene,index)
      img.save(path)
      paths.append(path)
    args.extend([str(uma),str(fh),*paths])
  run(['node','--import','tsx','dev/av/boards.ts',output/stage,*args], check=True)


def full(scene,index):
  return ImageOps.grayscale(Image.open(ROOT/'texture'/scene/f'{index}.jpg')).crop((0,0,1440,786))


def close(scene,index):
  return ImageOps.grayscale(Image.open(ROOT/'texture'/scene/f'{index}.jpg')).crop((430,286,1010,786))


if __name__ == '__main__':
  record('design', [pairing, single])
  record('implementation', [rectangle, texture])
  CHOICES[-1] = ('up',186,'evo',0,3)
  record('integration',[full,close])
