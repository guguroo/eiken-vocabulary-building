#!/usr/bin/env python3
"""ことだまの部品の絵を、1体1枚の WebP にまとめて app/kd/ に置く（読みこむファイルを減らすため）。

  python3 app/tools/kotodama.py <rig39 のフォルダ> <なべの部品のフォルダ>

位置と関節は app/kd/rig.json。部品の u, v, uw, vh は、まとめた絵の中の場所。Pillow が必要。"""
import json, sys
from pathlib import Path
from PIL import Image

src, pot = Path(sys.argv[1]), Path(sys.argv[2])
out = Path(__file__).resolve().parent.parent / 'kd'
out.mkdir(exist_ok=True)
rig = json.loads((src / 'parts/rig.json').read_text())
rig['food_2'] = {'parts': json.loads((pot / 'rig.json').read_text())['pot']}
for id_, r in rig.items():
    d, name = (pot, 'pot') if id_ == 'food_2' else (src / 'parts', id_)
    ims = {n: Image.open(d / f'{name}_{n}.webp').convert('RGBA') for n in r['parts']}
    order = sorted(ims, key=lambda n: -ims[n].height)
    width = max(im.width for im in ims.values()) + 160
    x = y = row = 0
    for n in order:   # 高い順に左からならべ、入らなければ次の段へ
        w, h = ims[n].size
        if x + w > width:
            x, y, row = 0, y + row + 2, 0
        r['parts'][n].pop('src', None)
        r['parts'][n].update(u=x, v=y, uw=w, vh=h)
        x, row = x + w + 2, max(row, h)
    sheet = Image.new('RGBA', (width, y + row))
    for n, im in ims.items():
        sheet.paste(im, (r['parts'][n]['u'], r['parts'][n]['v']))
    sheet.save(out / f'{id_}.webp', quality=88, method=6)
(out / 'rig.json').write_text(json.dumps(rig, separators=(',', ':')))
print(len(rig), '体', sum(f.stat().st_size for f in out.iterdir()) // 1024, 'KB')
