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


def north():
    gaps = [(34,54),(575,601),(2485,2505),(5567,5589),(6456,6476)]
    path, turns = survey('north', gaps)
    bank = smooth([max(-.085, min(.085, -3.5*k)) for k in turns], 5)
    rows = []
    for i, (pos,k) in enumerate(zip(path, turns)):
        # Ramp cant through the transitions instead of stepping the wheels at a join.
        bowl = max(0, min(1, (i-3727)/25, (3807-i)/25))
        mix = bowl*bowl*(3-2*bowl)
        width = 5.1+.9*max(0,1-min(i,len(path)-i)/50)
        rows.append([*pos,width,width,bank[i]*(1-mix)+.34*mix,3.65+max(0,1-abs(k)*110)*1.4,
                     int(abs(k)>.004 and not bowl),int(3743<=i<3790)])
    return rows,[('T13',0),('Hatzenbach',229),('Hocheichen',414),('Flugplatz',705),
                 ('Schwedenkreuz',923),('Aremberg',1159),('Fuchsröhre',1279),
                 ('Adenauer Forst',1548),('Metzgesfeld',1705),('Kallenhard',1927),
                 ('Wehrseifen',2252),('Breidscheid',2377),('Exmühle',2531),('Bergwerk',2767),
                 ('Kesselchen',3102),('Klostertal',3466),('Karussell',3742),('Hohe Acht',3790),
                 ('Wippermann',4188),('Brünnchen',4419),('Pflanzgarten',4629),
                 ('Sprunghügel',4868),('Schwalbenschwanz',5086),('Galgenkopf',5359),
                 ('Döttinger Höhe',5583),('Tiergarten',6252),('Hohenrain',6343)]


def south():
    # Grade through the modern GP earthworks, road crossings and access ramps.
    gaps = [(108,202),(213,245),(250,316),(1076,1139),(1244,1290),
            (1696,1708),(1729,2009),(2012,2065),(2175,2359)]
    path, turns = survey('south', gaps)
    bank = smooth([max(-.072,min(.072,-2.7*k)) for k in turns], 5)
    rows = []
    for i, (pos,k) in enumerate(zip(path, turns)):
        # Broad start apron blends back into the narrow tree-lined road.
        apron = max(0, min(1, (165-i)/67 if i<500 else (i-2329)/65))
        width = 4+6*apron
        bowl = max(0,min(1,(i-2272)/21,(2333-i)/20))
        rows.append([*pos,width,width,bank[i]-.064*bowl,2.65+1.35*apron,
                     0,int(2284<=i<=2321)])
    return rows,[('Start / Ziel',0),('Südkehre',168),('Bränkekopf',279),
                 ('Aschenschlag',625),('Seifgen',793),('Bocksberg',1095),
                 ('Müllenbach',1212),('Rassrück',1486),('Scharfer Kopf',1748),
                 ('Gegengerade',1876),('Nordkehre',2241),('Betonkurve',2297)]
