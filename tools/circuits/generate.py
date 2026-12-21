"""Offline circuit compiler. Run with uv run tools/circuits/generate.py."""
import json
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def lab():
    radius = 100
    straight = 500
    arc = math.pi * radius
    length = 2 * (straight + arc)
    rows = []
    # Each straight returns to datum with zero grade at the joins.
    for i in range(480):
        d = i * length / 480
        sign = 1 if d < length / 2 else -1
        u = d % (length / 2)
        turn = max(0, (u - straight) / radius)
        x = -sign * radius * math.cos(turn)
        z = sign * (straight / 2 - min(u, straight) - radius * math.sin(turn))
        grade = .17 if sign == 1 else .10
        y = grade * straight / (2 * math.pi) * (1 - math.cos(2 * math.pi * min(u, straight) / straight))
        bank = -.16 * math.sin(turn) ** 2
        rows.append([x, y, z, 6, 6, bank, 6, int(turn > 0), 0])
    return rows, [('Summit', 0), ('Bank', 155), ('Compression', 350)]


def compile_pack(name, rows, landmarks, reference=None):
    if len(rows) < 100 or any(len(row) != 9 or not all(map(math.isfinite, row)) for row in rows):
        raise ValueError("invalid station")
    rows = [[round(n, 4) for n in row] for row in rows]
    distances = [0]
    for a, b in zip(rows, rows[1:] + rows[:1]):
        step = math.dist(a[:3], b[:3])
        if not .5 < step < 8 or abs(a[1] - b[1]) > step * .30:
            raise ValueError((name, len(distances), a, b))
        distances.append(distances[-1] + step)
    scale = (reference or distances[-1]) / distances[-1]
    points = [[round(s * scale, 3), *(round(v * scale, 3) for v in row[:3]), *row[3:]]
              for s, row in zip(distances, rows + rows[:1])]
    pack = dict(id=name, version=1, points=points, landmarks=landmarks,
                sectors=[len(rows) // 3, 2 * len(rows) // 3],
                gates=list(range(0, len(rows), 16)), recovery=list(range(0, len(rows), 8)))
    folder = ROOT / ('dev/circuit' if name == 'lab' else 'public/circuits')
    folder.mkdir(exist_ok=True, parents=True)
    (folder / f'{name}.json').write_text(json.dumps(pack, separators=(',', ':'), ensure_ascii=False) + '\n')
    print(name, len(rows), round(distances[-1], 3), '->', points[-1][0])


if __name__ == '__main__':
    compile_pack('lab', *lab())
    import courses
    compile_pack('gp', *courses.gp(), reference=5148)
    compile_pack('north', *courses.north(), reference=20832)
    compile_pack('south', *courses.south(), reference=7747)
    import preview
    preview.write_index()
