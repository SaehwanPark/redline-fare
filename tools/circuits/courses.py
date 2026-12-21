"""Compile frozen 3.2 m centerline samples. CSV columns are east, DGM height and south."""
import math
from pathlib import Path


def smooth(values, sigma):
    radius = math.ceil(3 * sigma)
    weights = [math.exp(-.5 * (d / sigma)**2) for d in range(-radius, radius+1)]
    total = sum(weights)
    return [sum(w * values[(i+j-radius) % len(values)] for j, w in enumerate(weights)) / total
            for i in range(len(values))]


def survey(name, gaps):
    data = (Path(__file__).parent / f'{name}.csv').read_text().splitlines()
    rows = [list(map(float, line.split(','))) for line in data if not line.startswith('#')]
    x, y, z = map(list, zip(*rows))
    for start, end in gaps:
        for i in range(start+1, end):
            y[i] = y[start]+(y[end]-y[start])*(i-start)/(end-start)
    y = smooth(y, 3.5)
    datum = min(y) - 10
    n = len(x)
    turns = []
    for i in range(n):
        j = (i+2) % n
        u, v = x[i]-x[i-2], z[i]-z[i-2]
        a, b = x[j]-x[i], z[j]-z[i]
        turns.append(math.atan2(u*b-v*a, u*a+v*b) / (math.hypot(u,v)*.5 + math.hypot(a,b)*.5))
    return list(zip(x,[h-datum for h in y],z)), smooth(turns, 1.2)


def gp():
    path, turns = survey('gp', [(141,159),(443,468),(1022,1046)])
    rows = []
    bank = smooth([max(-.07, min(.07, -2.5*k)) for k in turns], 5)
    runoff = smooth([min(12, max(3,.8/max(.01, abs(k))-7)) for k in turns], 2)
    for i, (pos,k) in enumerate(zip(path,turns)):
        width = 6.4 + 1.1 * max(0, 1 - max(0,min(i, len(path)-i)-108)/30)
        rows.append([*pos, width, width, bank[i], runoff[i], int(abs(k)>.005), 0])
    return rows,[('Start / Finish',0),('Arena',190),('Ford',564),('Goodyear',732),
                 ('Schumacher S',878),('Schikane',1409),('Zielkurve',1490)]
