"""Small distance, height and plan previews. A menu never loads the full collider packs."""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def write_index():
    data = {}
    for path in sorted((ROOT / 'public/circuits').glob('*.json')):
        pack = json.loads(path.read_text())
        points = pack['points']
        def bounds(k):
            values = [p[k] for p in points]
            return min(values), max(values)
        a, b = bounds(1)
        low, high = bounds(2)
        c, d = bounds(3)
        scale = min(540 / (b-a), 300 / (d-c))
        dots = [[round((x-(a+b)/2)*scale+300, 1), round((z-(c+d)/2)*scale+180, 1)]
                for _,x,_,z,*_ in points[:-1:max(3,len(points)//450)]]
        heights = [round((p[2]-low)/(high-low)*48) for p in points[::len(points)//140]]
        sectors = [points[i][0] for i in pack['sectors']]
        data[pack['id']] = dict(sectors=sectors,version=pack['version'], length=points[-1][0], relief=round(high-low),
                                x=(a+b)/2,z=(c+d)/2,scale=scale,dots=dots,heights=heights)
    (ROOT / 'src/data/generated/circuit-index.json').write_text(json.dumps(data,separators=(',',':'))+'\n')
