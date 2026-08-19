#!/usr/bin/env python3
"""Precompute team-variant sprite sheets ("-teams.png": row 1 = base,
row 2 = Nod/enemy recolor) replicating the engine's runtime pixel work.
This lets the game run from file:// (double-click index.html) where canvas
getImageData is blocked for local images."""
import os
from PIL import Image

ROOT = os.path.join(os.path.dirname(__file__), '..', 'images')

COLORMAP = {
    (198,170,93):(218,0,0), (178,149,80):(191,26,7), (97,76,36):(108,0,0),
    (145,137,76):(169,27,26), (125,117,64):(133,39,30), (109,101,56):(125,1,0),
    (89,85,44):(96,41,24), (170,153,85):(190,26,7), (194,174,97):(220,0,0),
    (246,214,121):(255,0,1), (222,190,105):(246,1,0),
}
NOD_TINT = {'flame-tank':(1.15,0.45,0.38), 'buggy':(1.1,0.55,0.5)}

def mode_for(dirpath, name):
    d = dirpath.replace('\\','/')
    if '/buildings' in d or '/turrets' in d: return 'map'
    if '/units/vehicles' in d:
        return 'map' if name in ('mcv','harvester') else 'gray'
    if '/units/infantry' in d: return 'gray'
    return 'none'   # overlay tiles: second row kept identical

def process(path, name, mode):
    src = Image.open(path).convert('RGBA')
    w, h = src.size
    out = Image.new('RGBA', (w, h*2), (0,0,0,0))
    out.paste(src, (0,0))
    out.paste(src, (0,h))
    px = out.load()
    tint = NOD_TINT.get(name, (1,1,1))
    for y in range(h, h*2):           # enemy recolor on row 2
        for x in range(w):
            r,g,b,a = px[x,y]
            if a == 0: continue
            if mode == 'map':
                m = COLORMAP.get((r,g,b))
                if m: px[x,y] = (m[0],m[1],m[2],a)
            elif mode == 'gray':
                avg = (r+g+b)//3
                px[x,y] = (min(255,int(avg*tint[0])),
                           min(255,int(avg*tint[1])),
                           min(255,int(avg*tint[2])), a)
    # green-screen shadow pass on ALL pixels (engine behaviour, both rows)
    for y in range(h*2):
        for x in range(w):
            r,g,b,a = px[x,y]
            if g == 255 and b in (96,89,85) and r in (0,85):
                px[x,y] = (0,0,0,1)
    out.save(path.replace('-sprite-sheet.png','-sprite-sheet-teams.png'))

count = 0
for sub in ('buildings','turrets','units/vehicles','units/infantry','tiles/temperate'):
    d = os.path.join(ROOT, sub)
    for f in sorted(os.listdir(d)):
        if f.endswith('-sprite-sheet.png') and not f.endswith('-teams.png'):
            name = f.replace('-sprite-sheet.png','')
            process(os.path.join(d,f), name, mode_for(d, name))
            count += 1
            print('teams:', sub+'/'+f)
print('done,', count, 'sheets')
