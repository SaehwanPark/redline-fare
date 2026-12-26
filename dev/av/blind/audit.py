"""Verify the archived proof or a full local run. Uses only the standard library."""
from argparse import ArgumentParser
import csv
import gzip
from hashlib import sha256
import json
from pathlib import Path
import re
from subprocess import run


def check(ok, reason):
  if not ok:
    raise ValueError(reason)


def digest(data):
  return sha256(data).hexdigest()


def load(path):
  return json.loads(gzip.decompress(path.read_bytes()))


def check_media(path):
  log = run(['ffmpeg','-hide_banner','-i',path,'-filter:a','ebur128=peak=true',
             '-f','null','-'],check=True,capture_output=True,text=True).stderr
  values = re.findall(r'I:\s+(-?[\d.]+) LUFS',log)
  check(values and abs(float(values[-1])+23) <= .5, 'independent loudness check')
  return float(values[-1])


def audit(root):
  here = Path(__file__).resolve().parent
  receipt = json.loads((root/'receipts.json').read_bytes())
  proof = load(root/'proof.json.gz')
  fields = {'receipt':'register','lock':'locked'}
  for key,file in fields.items():
    check(digest(gzip.decompress((root/(file+'.json.gz')).read_bytes()))==proof[key]==receipt[key],key)
  register = load(root/'register.json.gz')
  key = register['key']
  check(len(key)==18 and key==json.loads((here/'key.json').read_bytes()),'key')
  check(proof['key']==digest((here/'key.json').read_bytes()),'pinned key')
  policy = json.loads((here/'standards.json').read_bytes())
  check(proof['standards']==digest(json.dumps(policy,sort_keys=True,separators=(',',':')).encode()),'standards')
  ballot = load(root/'locked.json.gz')
  media = register['register']
  answers = ballot['answers']
  check(ballot['receipt']==receipt['receipt'] and len(media)==104 and answers.keys()==media.keys(),'answers')
  check(len({v['sha256'] for v in media.values()})==len(media),'duplicate')
  counts = load(root/'confusion.json.gz')
  check(counts['rows']==sorted(key) and counts['columns']==sorted(key)+['?'],'axes')
  expected, cases, records = {},set(),[]
  metered = {}
  for name,v in media.items():
    channel = name.split('/')[0]
    case = (channel,v['spec'],v['case'])
    check(case not in cases and re.fullmatch('[a-z]+/[0-9a-f]{32}\\.(wav|png|mp4)',name),'case')
    cases.add(case)
    records.append([*case,v['sha256']])
    choice = answers[name]['choice']
    check(answers[name]['free'] is None and (channel in proof['judged'] or choice=='?'),'invented score')
    if channel not in expected:
      expected[channel] = [[0]*19 for _ in range(18)]
    expected[channel][counts['rows'].index(v['spec'])][counts['columns'].index(choice)]+=1
    if (root/'questions').exists():
      path = root/'questions'/name
      check(digest(path.read_bytes())==v['sha256'],'corrupt question')
      if path.suffix=='.wav':
        metered[v['sha256']] = check_media(path)
  check(expected==counts['matrix'] and proof['media']==sorted(records),'table')
  check(sorted([[p.split('/')[0],v['case'],v['spec'],answers[p]['choice']] for p,v in media.items()])
        ==counts['trials'],'trial log')
  check(json.loads((root/'free.json').read_bytes())==dict(status='unmeasured',answers=[]),'free')
  check(set(proof['cars'])==set(key) and len(proof['scenes'])==7,'sets')
  for name, report in proof['scenes'].items():
    base = load(Path('docs/data/av/63a')/(name+'.json.gz'))
    check(report['car']==base['roster'][0] and report['input']==base['input'] and
          report['ticks']==[base['start']+121,base['start']+480] and report['peakError']<=1 and
          report['plates']>0,'scene')
  for take in list(proof['scenes'].values())+list(proof['cars'].values()):
    level = take['levels']
    check(abs(level['luFS']+23)<=.5 and 0 < level['peak4x'] < 1 and
          len(level['rmsPeak50ms'])==60 and all(0<=a<=b<1 for a,b in level['rmsPeak50ms']),'levels')
  matrix = []
  for ch in proof['judged']:
    matrix.append([ch,*counts['columns']])
    matrix.extend([[name,*map(str,row)] for name,row in zip(counts['rows'],expected[ch],strict=True)])
  csv_file = root/'matrix.csv'
  if metered:
    with csv_file.open('w') as fp:
      csv.writer(fp,lineterminator='\n').writerows(matrix)
  with csv_file.open() as fp:
    check(list(csv.reader(fp))==matrix,'published matrix')
  file = root/'ebur128.json'
  if metered:
    file.write_text(json.dumps(metered,sort_keys=True,indent=2)+'\n')
  measured = json.loads(file.read_bytes())
  check(set(measured)=={v['sha256'] for n,v in media.items() if n.endswith('.wav')} and
        len(measured)==25 and all(abs(v+23)<=.5 for v in measured.values()),'independent meter')
  faults = json.loads((root/'faults.json').read_bytes())
  check(set(faults)==set('early-reveal rewrite changed-answer filename caption metadata plate duplicate-frame duplicate-model engine-swap gain-only silence changed-key'.split()),'controls')
  for p in (root/'examples').glob('*'):
    check(digest(p.read_bytes()) in {v['sha256'] for v in media.values()},'bad example')
  print(len(media),'media,',len(measured),'LUFS',min(measured.values()),max(measured.values()),
        '18x19 per channel,',len(faults),'faults')


if __name__ == '__main__':
  args=ArgumentParser()
  args.add_argument('root',nargs='?',type=Path,default=Path('docs/data/av/63b'))
  audit(args.parse_args().root)
