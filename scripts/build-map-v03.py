"""Build map v0.3 from the v0.2 art and region mask.

v0.3 crops the board tighter around Japan so the land takes up more of the map,
rebuilds the two open-ocean strips (S1 west, S5 east) at the new edges, makes
S5 reach up to S7, moves the sea labels / title / legend that the crop cut,
recomputes sea-zone anchors (where ship stacks are drawn) and writes the new
coordinates into data/map.json.

    python3 scripts/build-map-v03.py

Needs Pillow and NumPy. Reads art/tenka_map_v02*.png (the source art, not shipped), writes
assets/tenka_map_v03*.png and updates data/map.json in place (from the v0.2
coordinates it keeps under board.source, so it can be re-run).
"""

import json
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
rng = np.random.default_rng(3)

# Crop window in v0.2 pixels.
X0, Y0, X1, Y1 = 130, 130, 1160, 1400
W, H = X1 - X0, Y1 - Y0
SEA = np.array([27, 57, 91])
STRIP = np.array([24, 50, 79])
STRIP_W = 74
# Strip rows in v0.2 pixels: S1 spans S8..S2, S5 starts inside S7 and runs past the S6/S4 line.
S1_ROWS = (361, 1180)
S5_ROWS = (330, 1120)

# Boxes in v0.2 pixels (x0, y0, x1, y1).
LABEL = {
    'S1': (14, 718, 68, 812), 'S2': (93, 1274, 207, 1355), 'S5': (1138, 840, 1190, 922),
    'S6': (1000, 590, 1100, 656), 'S10': (137, 974, 283, 1036),
}
TITLE = (36, 30, 331, 161)
LEGEND = (904, 1194, 1182, 1484)
LEGEND_SCALE = 0.85
# New homes (top-left, v0.2 pixels) for labels the crop or strips would cut.
MOVE_TO = {'S2': (150, 1300), 'S6': (958, 430), 'S10': (214, 840)}
# Legend symbol centres in v0.2 pixels.
ICONS = {'castle': (934, 1247), 'port': (934, 1272), 'rice': (934, 1297), 'money': (934, 1322), 'kyoto': (934, 1347)}
# Line profile across an open-ocean strip edge (outside → inside), from the v0.2 art.
EDGE = [(10, 37, 67), (115, 138, 158), (216, 236, 246), (216, 235, 245), (117, 142, 164), (15, 45, 81)]


def sea_fill(shape, color):
    return np.clip(color + rng.normal(0, 0.7, shape[:2] + (1,)), 0, 255)


def main():
    meta = json.loads((ROOT / 'data/map.json').read_text())
    src = meta['board'].get('source') or {
        'image': meta['board']['image'], 'regionMask': meta['board']['regionMask'],
        'provinceAnchors': {p['id']: p['anchor'] for p in meta['provinces']},
    }
    art = np.array(Image.open(ROOT / 'art' / src['image']).convert('RGB')).astype(float)
    mask = np.array(Image.open(ROOT / 'art' / src['regionMask']).convert('RGB'))
    original = Image.open(ROOT / 'art' / src['image']).convert('RGB')

    patches = {k: original.crop(b) for k, b in LABEL.items()}
    title = original.crop(TITLE)
    legend = original.crop(LEGEND)
    legend = legend.resize((round(legend.width * LEGEND_SCALE), round(legend.height * LEGEND_SCALE)), Image.LANCZOS)

    # Erase what moves: labels, title, legend (all sit on plain sea).
    for b in [LABEL['S2'], LABEL['S6'], LABEL['S10'], TITLE, LEGEND]:
        x0, y0, x1, y1 = b
        art[y0:y1, x0:x1] = sea_fill((y1 - y0, x1 - x0), SEA)
    # The old S5 strip below the new one becomes plain S4 sea.
    art[S5_ROWS[1]:1265, X1 - STRIP_W:X1] = sea_fill((1265 - S5_ROWS[1], STRIP_W), SEA)
    g = mask[:, :, 1]
    land = mask[:, :, 0] > 0
    old5 = (g == 5) | ((mask.sum(2) == 0) & ~land & (np.arange(1200)[None, :] >= 1118) & (np.arange(1500)[:, None] >= 460) & (np.arange(1500)[:, None] <= 1260))
    ys = np.arange(1500)[:, None].repeat(1200, 1)
    mask[old5 & (ys < 810), 1] = 6
    mask[old5 & (ys >= 810), 1] = 4

    # Crop.
    art = art[Y0:Y1, X0:X1]
    mask = mask[Y0:Y1, X0:X1].copy()
    land = mask[:, :, 0] > 0

    # New open-ocean strips.
    def strip(code, x0, x1, rows, inner_x):
        r0, r1 = rows[0] - Y0, rows[1] - Y0
        region = np.zeros(land.shape, bool)
        region[r0:r1, x0:x1] = True
        assert not (region & land).any(), f'strip S{code} would cover land'
        art[region] = STRIP + rng.normal(0, 0.7, (int(region.sum()), 1))
        mask[region] = (0, code, 0)
        # Edges: vertical on the inner side, caps top and bottom.
        prof = EDGE if inner_x > x0 else EDGE[::-1]
        for i, c in enumerate(prof):
            xi = inner_x - 3 + i if inner_x > x0 else inner_x - 2 + i
            art[r0 - 3:r1 + 3, xi] = c
        for (yy, down) in ((r0, True), (r1, False)):
            for i, c in enumerate(EDGE[1:5]):
                y = yy - 2 + i
                xs = slice(x0, inner_x + 2) if inner_x > x0 else slice(inner_x - 2, x1)
                art[y, xs] = c
        mask[r0 - 2:r0 + 2, x0:x1] = 0
        mask[r1 - 2:r1 + 2, x0:x1] = 0
        mask[r0 - 2:r1 + 2, inner_x - 2:inner_x + 2] = 0
        return r0, r1

    s1 = strip(1, 0, STRIP_W, S1_ROWS, STRIP_W)
    s5 = strip(5, W - STRIP_W, W, S5_ROWS, W - STRIP_W)

    out = Image.fromarray(art.round().astype(np.uint8))

    def paste(img, x, y):
        out.paste(img, (int(x), int(y)))

    # Labels: moved ones, and the strip labels centred in their strips.
    boxes = {}
    for k, (x, y) in MOVE_TO.items():
        paste(patches[k], x - X0, y - Y0)
        boxes[k] = (x - X0, y - Y0, x - X0 + patches[k].width, y - Y0 + patches[k].height)
    for k, (x0, (r0, r1)) in (('S1', (0, s1)), ('S5', (W - STRIP_W, s5))):
        p = patches[k]
        px, py = x0 + (STRIP_W - p.width) // 2 + (2 if k == 'S5' else -2), (r0 + r1) // 2 - p.height // 2
        paste(p, px, py)
        boxes[k] = (px, py, px + p.width, py + p.height)
    for k, (x0, y0, x1, y1) in {
        'S3': (513, 1204, 688, 1285), 'S4': (879, 1064, 982, 1123), 'S7': (949, 144, 1071, 203),
        'S8': (362, 302, 478, 364), 'S9': (274, 622, 396, 706),
    }.items():
        boxes[k] = (x0 - X0, y0 - Y0, x1 - X0, y1 - Y0)
    paste(title, 10, 10)
    lx, ly = W - legend.width - 10, H - legend.height - 10
    paste(legend, lx, ly)
    obstacles = list(boxes.values()) + [(10, 10, 10 + title.width, 10 + title.height), (lx, ly, lx + legend.width, ly + legend.height)]

    out.save(ROOT / 'assets/tenka_map_v03.png', optimize=True)
    Image.fromarray(mask).save(ROOT / 'assets/tenka_map_v03_regions.png', optimize=True)

    # Sea anchors: the open-water point farthest from the zone's edges, labels, title and legend.
    def anchor(code):
        f = 4
        zone = (mask[:, :, 0] == 0) & (mask[:, :, 1] == code)
        for (x0, y0, x1, y1) in obstacles:
            zone[max(0, y0 - 8):y1 + 8, max(0, x0 - 8):x1 + 8] = False
        small = zone[::f, ::f]
        h, w = small.shape
        INF = 10**9
        d = np.where(small, INF, 0).astype(np.int64)
        for y in range(h):
            for x in range(w):
                if d[y, x]:
                    up = d[y - 1, x] + 1 if y else 0
                    left = d[y, x - 1] + 1 if x else 0
                    d[y, x] = min(d[y, x], up, left)
        for y in range(h - 1, -1, -1):
            for x in range(w - 1, -1, -1):
                if d[y, x]:
                    down = d[y + 1, x] + 1 if y < h - 1 else 0
                    right = d[y, x + 1] + 1 if x < w - 1 else 0
                    d[y, x] = min(d[y, x], down, right)
        # Among the roomiest spots (ties are common in the strips), take the one nearest the zone's middle.
        cy, cx = np.argwhere(small).mean(0)
        cand = np.argwhere(d >= d.max() * 0.85)
        y, x = min(cand.tolist(), key=lambda c: (c[0] - cy) ** 2 + (c[1] - cx) ** 2)
        return [int(x * f + f // 2), int(y * f + f // 2)]

    # Which sea zones touch (across the thin border lines)?
    def touching():
        sea = np.where(mask[:, :, 0] == 0, mask[:, :, 1], 0).astype(int)
        pairs = set()
        for dy, dx in ((0, 6), (6, 0)):
            a = sea[: H - dy, : W - dx]
            b = sea[dy:, dx:]
            m = (a > 0) & (b > 0) & (a != b)
            for p, q in set(zip(a[m].tolist(), b[m].tolist())):
                pairs.add((min(p, q), max(p, q)))
        return pairs

    neighbors = {z['id']: set(z['neighbors']) for z in meta['seaZones']}
    neighbors['S5'] |= {'S7'}
    neighbors['S7'] |= {'S5'}
    found = {(f'S{a}', f'S{b}') for a, b in touching()}
    for z, ns in neighbors.items():
        for n in ns:
            if (min(z, n, key=lambda s: int(s[1:])), max(z, n, key=lambda s: int(s[1:]))) not in found:
                print(f'WARNING: {z}–{n} listed as neighbours but they do not touch on the map')
    for a, b in sorted(found):
        if b not in neighbors[a]:
            print(f'WARNING: {a} and {b} touch on the map but are not neighbours')

    for z in meta['seaZones']:
        z['neighbors'] = sorted(neighbors[z['id']], key=lambda s: int(s[1:]))
        z['anchor'] = anchor(int(z['id'][1:]))
    for p in meta['provinces']:
        ax, ay = src['provinceAnchors'][p['id']]
        p['anchor'] = [ax - X0, ay - Y0]
    sx = lambda v: round(lx + (v - LEGEND[0]) * LEGEND_SCALE)
    sy = lambda v: round(ly + (v - LEGEND[1]) * LEGEND_SCALE)
    meta['board'] = {
        'width': W, 'height': H, 'image': 'tenka_map_v03.png', 'regionMask': 'tenka_map_v03_regions.png',
        'maskEncoding': meta['board']['maskEncoding'],
        'legend': {
            'box': [lx, ly, lx + legend.width, ly + legend.height],
            'iconSize': round(24 * LEGEND_SCALE),
            'icons': {k: [sx(x), sy(y)] for k, (x, y) in ICONS.items()},
        },
        'source': src,
    }
    text = json.dumps(meta, indent=1, ensure_ascii=False)
    (ROOT / 'data/map.json').write_text(text + '\n')
    land_share = (mask[:, :, 0] > 0).mean()
    print(f'board {W}x{H}, land {land_share:.1%} of the map; touching: {sorted(found)}')
    for z in meta['seaZones']:
        print(z['id'], 'anchor', z['anchor'], 'neighbours', z['neighbors'])


if __name__ == '__main__':
    main()
