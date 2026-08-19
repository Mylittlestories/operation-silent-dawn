#!/usr/bin/env python3
"""Generate expansion assets for the C&C HTML5 campaign:
- New vehicle sprite sheets derived from light-tank / harvester sheets
- Procedural infantry sprite sheets (32 rotation frames, 16px)
- Extra campaign maps (transforms of map01)
- Icon aliases
Sheet format: single row, N frames of SIZExSIZE px, RGBA. Frame i faces
"up" rotated i*11.25 deg counter-clockwise (matches engine direction 0=up).
"""
import os
from PIL import Image, ImageDraw

ROOT = os.path.join(os.path.dirname(__file__), '..')
VEH = os.path.join(ROOT, 'images/units/vehicles')
INF = os.path.join(ROOT, 'images/units/infantry')
MAPS = os.path.join(ROOT, 'images/maps/gdi')
ICONS = os.path.join(ROOT, 'images/sidebar/icons')
os.makedirs(INF, exist_ok=True)

def frames_of(sheet, size, start, count):
    return [sheet.crop((i*size, 0, (i+1)*size, size)) for i in range(start, start+count)]

def tint(im, fr, fg, fb):
    r, g, b, a = im.split()
    r = r.point(lambda v: min(255, int(v*fr)))
    g = g.point(lambda v: min(255, int(v*fg)))
    b = b.point(lambda v: min(255, int(v*fb)))
    return Image.merge('RGBA', (r, g, b, a))

def resize(im, size):
    out = im.resize((size, size), Image.LANCZOS)
    # crisp alpha (avoid halo fringes on the game canvas)
    r, g, b, a = out.split()
    a = a.point(lambda v: 255 if v > 110 else 0)
    return Image.merge('RGBA', (r, g, b, a))

def build_sheet(frames, size, path):
    sheet = Image.new('RGBA', (size*len(frames), size), (0, 0, 0, 0))
    for i, f in enumerate(frames):
        sheet.paste(f, (i*size, 0), f)
    sheet.save(path)
    print('wrote', os.path.relpath(path, ROOT), sheet.size)

# ---------------- derived vehicles ----------------
lt = Image.open(os.path.join(VEH, 'light-tank-sprite-sheet.png')).convert('RGBA')
hv = Image.open(os.path.join(VEH, 'harvester-sprite-sheet.png')).convert('RGBA')
lt_hull  = frames_of(lt, 24, 0, 32)
lt_turr  = frames_of(lt, 24, 32, 32)
hv_move  = frames_of(hv, 48, 0, 32)

def derived_tank(name, size, fr, fg, fb):
    frames = [resize(tint(f, fr, fg, fb), size) for f in lt_hull]
    frames += [resize(tint(f, fr, fg, fb), size) for f in lt_turr]
    build_sheet(frames, size, os.path.join(VEH, name + '-sprite-sheet.png'))

# GDI armor
derived_tank('medium-tank', 24, 0.66, 0.86, 0.72)   # olive green
derived_tank('mammoth-tank', 32, 0.55, 0.62, 0.60)  # heavy gunmetal
derived_tank('jeep', 18, 1.06, 1.00, 0.86)          # sand scout
# Nod armor (engine adds team recolor on 2nd row; base tint = their GDI look)
derived_tank('flame-tank', 24, 1.05, 0.52, 0.40)    # rust red
derived_tank('buggy', 16, 0.60, 0.58, 0.62)         # dark raider

# APC from harvester hull (move frames only)
apc = [resize(tint(f, 0.72, 0.78, 0.88), 28) for f in hv_move]
build_sheet(apc, 28, os.path.join(VEH, 'apc-sprite-sheet.png'))

# ---------------- infantry ----------------
def soldier(body, helmet, gun, gun_len=30, gun_w=4, tube=False, chest=None):
    """Draw a top-down soldier facing up on 64x64."""
    im = Image.new('RGBA', (64, 64), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    # shadow
    d.ellipse((22, 30, 42, 50), fill=(0, 0, 0, 60))
    # weapon (before body so it reads as shouldered)
    gx = 38 if not tube else 40
    d.rectangle((gx, 34-gun_len, gx+gun_w, 34), fill=gun)
    if tube:
        d.rectangle((gx-1, 34-gun_len, gx+gun_w+1, 34-gun_len+6), fill=(160, 40, 30, 255))
    # body / shoulders
    d.ellipse((21, 25, 43, 47), fill=body)
    d.ellipse((17, 29, 25, 39), fill=helmet)   # left arm
    d.ellipse((39, 29, 47, 39), fill=helmet)   # right arm
    if chest:
        d.ellipse((27, 32, 37, 42), fill=chest)
    # helmet
    d.ellipse((25, 18, 39, 32), fill=helmet)
    d.ellipse((28, 21, 34, 26), fill=tuple(min(255, c+35) for c in helmet[:3]) + (255,))
    return im

def infantry_sheet(name, base):
    frames = []
    for i in range(32):
        rot = base.rotate(i*11.25, resample=Image.BICUBIC)
        frames.append(resize(rot, 16))
    build_sheet(frames, 16, os.path.join(INF, name + '-sprite-sheet.png'))

infantry_sheet('minigunner',
    soldier((196, 168, 96, 255), (150, 130, 70, 255), (35, 35, 35, 255)))
infantry_sheet('grenadier',
    soldier((196, 168, 96, 255), (150, 130, 70, 255), (60, 60, 60, 255),
            gun_len=18, gun_w=6, chest=(205, 95, 35, 255)))
infantry_sheet('rocket-soldier',
    soldier((122, 132, 100, 255), (92, 98, 76, 255), (70, 70, 78, 255),
            gun_len=34, gun_w=6, tube=True))

# ---------------- maps ----------------
m1 = Image.open(os.path.join(MAPS, 'map01.jpeg'))
m1.transpose(Image.FLIP_LEFT_RIGHT).save(os.path.join(MAPS, 'map02.jpeg'), quality=90)
m1.transpose(Image.FLIP_TOP_BOTTOM).save(os.path.join(MAPS, 'map03.jpeg'), quality=90)
m1.transpose(Image.ROTATE_180).save(os.path.join(MAPS, 'map04.jpeg'), quality=90)
print('wrote map02-04')

# ---------------- icons ----------------
src = os.path.join(ICONS, 'rocket_soldier-icon.png')
dst = os.path.join(ICONS, 'rocket-soldier-icon.png')
Image.open(src).save(dst)
print('wrote rocket-soldier icon alias')
