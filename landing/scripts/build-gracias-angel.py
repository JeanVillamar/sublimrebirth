"""Build the /gracias thank-you mascot from the 6-pose sprite sheet.

Run from the landing/ folder, i.e. `cd landing` first (Docker, no host deps):
  docker run --rm -v "$PWD":/w -w /w python:3.12-slim sh -c \
    "pip -q install pillow && python scripts/build-gracias-angel.py design/gracias-sprites.png public/img"

Aligns every pose on the shared feet baseline and the halo top star, then
exports an animated WebP (with alpha) and a still frame for reduced motion.
"""
import sys
from PIL import Image
src, out = sys.argv[1], sys.argv[2]
im = Image.open(src).convert('RGBA')
segs=[(17,206),(218,387),(402,568),(582,745),(757,937),(946,1135)]
anchors=[110.5,301.5,484.5,662.5,847.0,1040.5]  # halo top star x
TOP, BASE = 280, 591          # shared rows; feet already share baseline 590
W, H = 200, 320
frames=[]
for (x0,x1),ax in zip(segs,anchors):
    spr = im.crop((x0, TOP, x1, BASE))
    c = Image.new('RGBA',(W,H),(0,0,0,0))
    dx = round(W/2 - (ax - x0)); dy = H - (BASE-TOP) - 4
    c.alpha_composite(spr,(dx,dy))
    frames.append(c)
dur=[320,220,220,420,260,1300]
frames[0].save(f'{out}/gracias-angel.webp', save_all=True, append_images=frames[1:], duration=dur, loop=0, quality=92, method=6, alpha_quality=100)
frames[5].save(f'{out}/gracias-angel-still.webp', quality=92, method=6, alpha_quality=100)
