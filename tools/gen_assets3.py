#!/usr/bin/env python3
"""Round 3 assets: aircraft + gunboat sprites (procedural, drawn facing UP
for canvas rotation), rotor SFX."""
import os, subprocess
import numpy as np
from PIL import Image, ImageDraw

ROOT = os.path.join(os.path.dirname(__file__), '..')
AIR = os.path.join(ROOT, 'images/units/air'); os.makedirs(AIR, exist_ok=True)
SND = os.path.join(ROOT, 'audio/sounds')
SR = 22050

def crisp(im, size):
    out = im.resize(size, Image.LANCZOS)
    r,g,b,a = out.split()
    a = a.point(lambda v: 255 if v>100 else 0)
    return Image.merge('RGBA',(r,g,b,a))

# ---------------- ORCA (GDI VTOL, faces up) ----------------
def orca(rotor_phase):
    im = Image.new('RGBA',(96,96),(0,0,0,0))
    d = ImageDraw.Draw(im)
    body=(200,172,96,255); dark=(150,128,70,255); glass=(70,110,140,255)
    # fuselage
    d.polygon([(48,14),(56,30),(56,62),(48,76),(40,62),(40,30)], fill=body)
    d.polygon([(48,20),(53,32),(48,44),(43,32)], fill=glass)        # canopy
    d.rectangle((30,40,66,50), fill=dark)                            # wing
    # twin rotor pods
    for cx in (26,70):
        d.ellipse((cx-8,36,cx+8,54), fill=dark)
        # spinning rotor blades
        if rotor_phase==0:
            d.line((cx-11,45,cx+11,45), fill=(230,230,230,200), width=3)
        else:
            d.line((cx,34,cx,56), fill=(230,230,230,200), width=3)
        d.ellipse((cx-2,43,cx+2,47), fill=(40,40,40,255))
    d.polygon([(44,70,),(52,70),(48,80)], fill=dark)                # tail
    return crisp(im,(24,24))

# ---------------- APACHE (Nod attack helicopter) ----------------
def apache(rotor_phase):
    im = Image.new('RGBA',(96,96),(0,0,0,0))
    d = ImageDraw.Draw(im)
    body=(70,66,72,255); dark=(48,45,50,255); glass=(120,60,50,255)
    d.polygon([(48,10),(54,26),(54,58),(50,84),(46,84),(42,58),(42,26)], fill=body)
    d.polygon([(48,16),(52,28),(48,38),(44,28)], fill=glass)
    d.rectangle((32,44,64,50), fill=dark)                           # stub wings
    d.rectangle((30,42,36,52), fill=dark); d.rectangle((60,42,66,52), fill=dark)
    # main rotor
    if rotor_phase==0:
        d.line((20,40,76,52), fill=(220,220,220,190), width=3)
        d.line((76,40,20,52), fill=(220,220,220,120), width=2)
    else:
        d.line((48,18,48,74), fill=(220,220,220,190), width=3)
        d.line((22,46,74,46), fill=(220,220,220,120), width=2)
    d.ellipse((45,43,51,49), fill=(30,30,30,255))
    d.line((44,80,52,80), fill=(200,200,200,160), width=2)          # tail rotor
    return crisp(im,(24,24))

for name, fn in (('orca',orca),('apache',apache)):
    sheet = Image.new('RGBA',(48,24),(0,0,0,0))
    for i in range(2):
        f = fn(i); sheet.paste(f,(i*24,0),f)
    sheet.save(os.path.join(AIR, name+'.png'))
    print('wrote', name)

# ---------------- GUNBOAT (faces up) ----------------
im = Image.new('RGBA',(64,128),(0,0,0,0))
d = ImageDraw.Draw(im)
hull=(110,116,124,255); deck=(140,146,152,255); dark=(70,74,80,255)
d.polygon([(32,6),(44,34),(44,104),(36,120),(28,120),(20,104),(20,34)], fill=hull)
d.polygon([(32,14),(40,36),(40,100),(32,110),(24,100),(24,36)], fill=deck)
d.rectangle((26,52,38,74), fill=dark)                               # superstructure
d.ellipse((27,32,37,42), fill=dark)                                 # bow gun mount
d.rectangle((30,20,34,36), fill=(50,52,58,255))                     # barrel
d.rectangle((28,80,36,92), fill=dark)                               # aft house
# wake hint
boat = crisp(im,(14,28))
boat.save(os.path.join(AIR,'gunboat.png'))
print('wrote gunboat')

# ---------------- rotor SFX ----------------
def save_snd(name, data, gain=0.8):
    data = np.asarray(data,dtype=np.float64)
    m = np.max(np.abs(data)) or 1
    pcm = (data/m*gain*32767).astype(np.int16)
    import wave
    wav=f'/tmp/{name}.wav'
    w=wave.open(wav,'wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
    w.writeframes(pcm.tobytes()); w.close()
    out=os.path.join(SND,name+'.ogg')
    subprocess.run(['ffmpeg','-y','-loglevel','error','-i',wav,'-c:a','libvorbis','-q:a','3',out],check=True)
    print('wrote',name)

n = int(2.2*SR); t = np.arange(n)/SR
chop = (0.55+0.45*np.sign(np.sin(2*np.pi*13*t)))          # blade chop
body = np.random.uniform(-1,1,n)
acc=0.0; low=np.empty(n)
for i in range(n):
    acc += 0.12*(body[i]-acc); low[i]=acc
fade = np.minimum(t*4,1)*np.minimum((2.2-t)*2.5,1)
save_snd('rotor', low*chop*fade + 0.25*np.sin(2*np.pi*95*t)*chop*fade)
print('done')
