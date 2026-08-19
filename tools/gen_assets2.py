#!/usr/bin/env python3
"""Round 2 assets: maps 05/06 (transposed variants), Sarpedon tactical map
art for the briefing screen, icon aliases for Nod buildables."""
import os, math, random
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.join(os.path.dirname(__file__), '..')
MAPS = os.path.join(ROOT, 'images/maps/gdi')
ICONS = os.path.join(ROOT, 'images/sidebar/icons')
CAMP = os.path.join(ROOT, 'images/campaign')
os.makedirs(CAMP, exist_ok=True)

# ---- maps 05 (transpose + flipY) and 06 (transpose + flipX) ----
m1 = Image.open(os.path.join(MAPS, 'map01.jpeg'))
m1.transpose(Image.TRANSPOSE).transpose(Image.FLIP_TOP_BOTTOM).save(
    os.path.join(MAPS, 'map05.jpeg'), quality=90)
m1.transpose(Image.TRANSPOSE).transpose(Image.FLIP_LEFT_RIGHT).save(
    os.path.join(MAPS, 'map06.jpeg'), quality=90)
print('wrote map05, map06')

# ---- icon aliases ----
Image.open(os.path.join(ICONS, 'nod-buggy-icon.png')).save(os.path.join(ICONS, 'buggy-icon.png'))
Image.open(os.path.join(ICONS, 'turret-icon.png')).save(os.path.join(ICONS, 'gun-turret-icon.png'))
print('wrote icon aliases')

# ---- Sarpedon Peninsula tactical map (640x480) ----
random.seed(7)
W, H = 640, 480
img = Image.new('RGB', (W, H), (8, 14, 24))
d = ImageDraw.Draw(img)

# sea depth bands
for i in range(6):
    d.rectangle((0, i*H//6, W, H), fill=(8+i, 14+i*2, 24+i*3))

# peninsula landmass (hand-drawn blob, jittered coastline)
base = [(0,90),(70,70),(150,95),(210,60),(300,80),(380,50),(460,90),(530,70),
        (600,110),(640,100),(640,190),(590,230),(560,300),(520,340),(470,330),
        (430,390),(380,430),(300,410),(250,440),(180,400),(140,420),(90,360),
        (110,300),(60,260),(80,200),(30,170),(0,150)]
pts = []
for (x, y) in base:
    pts.append((x + random.randint(-8, 8), y + random.randint(-6, 6)))

# glow / shallows
glow = Image.new('RGB', (W, H), (8, 14, 24))
dg = ImageDraw.Draw(glow)
dg.polygon(pts, fill=(40, 70, 90))
glow = glow.filter(ImageFilter.GaussianBlur(14))
img = Image.blend(img, glow, 0.6)
d = ImageDraw.Draw(img)

d.polygon(pts, fill=(30, 42, 30), outline=(120, 150, 150))
# inner terrain speckle
for _ in range(2600):
    x = random.randint(0, W-1); y = random.randint(0, H-1)
    # cheap point-in-poly via mask
for _ in range(1):
    mask = Image.new('L', (W, H), 0)
    ImageDraw.Draw(mask).polygon(pts, fill=255)
    px = img.load(); mk = mask.load()
    for _ in range(9000):
        x = random.randint(0, W-1); y = random.randint(0, H-1)
        if mk[x, y]:
            r, g, b = px[x, y]
            v = random.randint(-8, 10)
            px[x, y] = (max(0, r+v), max(0, g+v+3), max(0, b+v))

# ridge lines (Iron Ridge)
for (x0, y0, n) in [(210, 180, 8), (330, 240, 6), (150, 260, 5)]:
    for i in range(n):
        x = x0 + i*14 + random.randint(-3, 3)
        y = y0 + i*6 + random.randint(-3, 3)
        d.line((x, y, x+8, y-8), fill=(85, 90, 80), width=2)
        d.line((x+8, y-8, x+14, y), fill=(60, 64, 56), width=2)

# tiberium fields glow
for (x, y) in [(480, 160), (260, 300), (170, 200)]:
    for _ in range(40):
        dx = random.randint(-16, 16); dy = random.randint(-10, 10)
        d.point((x+dx, y+dy), fill=(90, 160, 60))

# settlements
for (x, y) in [(420, 350), (120, 180), (560, 140), (250, 130)]:
    d.rectangle((x, y, x+4, y+4), fill=(160, 150, 120))
    d.rectangle((x+6, y+2, x+9, y+5), fill=(130, 120, 95))

# grid overlay
for gx in range(0, W, 40):
    d.line((gx, 0, gx, H), fill=(70, 90, 100, 30))
for gy in range(0, H, 40):
    d.line((0, gy, W, gy), fill=(70, 90, 100, 30))
img = Image.blend(img, img.filter(ImageFilter.GaussianBlur(0.6)), 0.35)

img.save(os.path.join(CAMP, 'sarpedon-map.png'))
print('wrote sarpedon-map.png')
