#!/usr/bin/env python3
"""Synthesize an original industrial-style soundtrack + weapon SFX.
All material generated procedurally here - no sampled/copyrighted audio.
Outputs .ogg via ffmpeg into audio/music and audio/sounds."""
import os, subprocess, numpy as np

SR = 22050
ROOT = os.path.join(os.path.dirname(__file__), '..')
MUS = os.path.join(ROOT, 'audio/music'); os.makedirs(MUS, exist_ok=True)
SND = os.path.join(ROOT, 'audio/sounds')

def save(name, data, folder, gain=0.9):
    data = np.asarray(data, dtype=np.float64)
    m = np.max(np.abs(data)) or 1.0
    pcm = (data / m * gain * 32767).astype(np.int16)
    wav = f'/tmp/{name}.wav'
    import wave
    w = wave.open(wav, 'wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
    w.writeframes(pcm.tobytes()); w.close()
    out = os.path.join(folder, name + '.ogg')
    subprocess.run(['ffmpeg','-y','-loglevel','error','-i',wav,'-c:a','libvorbis','-q:a','3',out],check=True)
    print('wrote', os.path.relpath(out, ROOT), f'{os.path.getsize(out)//1024}KB')

def env(n, a=0.005, d=0.2, sr=SR):
    t = np.arange(n)/sr
    e = np.minimum(t/max(a,1e-4), 1.0) * np.exp(-np.maximum(t-a,0)/d)
    return e

def sine(f, n): return np.sin(2*np.pi*f*np.arange(n)/SR)
def saw(f, n):  return 2*((f*np.arange(n)/SR) % 1.0) - 1
def square(f,n):return np.sign(sine(f,n))
def noise(n):   return np.random.uniform(-1,1,n)

def lowpass(x, k=0.15):
    y = np.empty_like(x); acc = 0.0
    for i in range(len(x)):
        acc += k*(x[i]-acc); y[i] = acc
    return y

def kick(dur=0.35):
    n = int(dur*SR); t = np.arange(n)/SR
    f = 110*np.exp(-t*22)+42
    return np.sin(2*np.pi*np.cumsum(f)/SR)*env(n,0.001,0.11)*1.6

def snare(dur=0.25):
    n = int(dur*SR)
    return (noise(n)*0.8 + sine(190,n)*0.4)*env(n,0.001,0.055)

def hat(dur=0.08):
    n = int(dur*SR)
    x = noise(n); return (x - np.concatenate(([0],x[:-1])))*env(n,0.0005,0.02)*0.6

def bassnote(f, dur):
    n = int(dur*SR)
    return lowpass(saw(f,n)+saw(f*1.005,n), 0.10)*env(n,0.004,dur*0.6)

def lead(f, dur, wave=square):
    n = int(dur*SR)
    return lowpass(wave(f,n), 0.25)*env(n,0.002,dur*0.5)*0.5

def padchord(freqs, dur):
    n = int(dur*SR); out = np.zeros(n)
    for f in freqs:
        out += lowpass(saw(f,n)+saw(f*1.007,n), 0.05)
    t = np.arange(n)/SR
    a = np.minimum(t/1.5,1)*np.minimum((dur-t)/1.5,1).clip(0,1)
    return out*a/len(freqs)

NOTE = lambda semi: 55.0*(2**(semi/12.0))  # A1 base

def render_track(bpm, bars, pattern, name, seed):
    np.random.seed(seed)
    beat = 60.0/bpm; bar = beat*4
    total = int(bars*bar*SR)+SR
    mix = np.zeros(total)
    def put(sig, tsec, g=1.0):
        i = int(tsec*SR)
        j = min(total, i+len(sig))
        mix[i:j] += sig[:j-i]*g
    pattern(put, beat, bar, bars)
    mix = np.tanh(mix*1.2)
    save(name, mix[:int(bars*bar*SR)], MUS, 0.85)

def gdi_pattern(put, beat, bar, bars):
    bass_line = [0,0,3,0, 0,0,-2,0]   # semitones rel root
    for b in range(bars):
        t0 = b*bar
        for q in range(4):
            put(kick(), t0+q*beat)
            if q in (1,3): put(snare(), t0+q*beat, 0.8)
        for e in range(8):
            put(hat(), t0+e*beat/2, 0.5 if e%2 else 0.8)
        root = -2 if (b%4)==3 else 0
        for e in range(8):
            f = NOTE(bass_line[e]+root)
            put(bassnote(f, beat*0.45), t0+e*beat/2, 0.9)
        if b%2==1:
            arp = [12,15,19,24,19,15]
            for i,s in enumerate(arp):
                put(lead(NOTE(s+root), beat*0.22), t0+i*beat/2, 0.35)
        if b%8==0:
            put(padchord([NOTE(0),NOTE(3),NOTE(7)], bar*2), t0, 0.5)

def nod_pattern(put, beat, bar, bars):
    for b in range(bars):
        t0 = b*bar
        put(kick(), t0); put(kick(), t0+1.5*beat); put(kick(), t0+2*beat); put(kick(), t0+3*beat)
        put(snare(), t0+beat, 0.7); put(snare(), t0+3*beat, 0.9)
        for e in range(16):
            if e%4!=2: put(hat(), t0+e*beat/4, 0.3+0.3*(e%2))
        seq = [0,0,1,0, 6,0,1,0]
        for e in range(8):
            put(bassnote(NOTE(seq[e]-5), beat*0.4), t0+e*beat/2, 1.0)
        if b%4>=2:
            mel = [7,8,7,3,1,0]
            for i,s in enumerate(mel):
                put(lead(NOTE(s+7), beat*0.4, saw), t0+i*beat*0.66, 0.3)
        if b%8==4:
            put(padchord([NOTE(-5),NOTE(-2),NOTE(2)], bar*2), t0, 0.45)

def menu_pattern(put, beat, bar, bars):
    chords = [[0,3,7,12],[-2,2,5,10],[-4,0,3,8],[-5,-1,2,7]]
    for b in range(bars):
        t0 = b*bar
        put(padchord([NOTE(s) for s in chords[b%4]], bar*1.1), t0, 0.8)
        put(kick(0.5), t0, 0.5)
        if b%2==1: put(bassnote(NOTE(chords[b%4][0]-12), bar*0.5), t0, 0.5)
        if b%4==3:
            for i,s in enumerate([12,10,7]):
                put(lead(NOTE(s), beat*0.9, sine), t0+i*beat, 0.25)

render_track(118, 16, gdi_pattern, 'steel-horizon', 11)
render_track(96, 16, nod_pattern, 'serpents-march', 23)
render_track(70, 8, menu_pattern, 'silent-dawn-theme', 5)

# ---------------- SFX ----------------
np.random.seed(3)

n = int(0.6*SR)
save('explosion-small', lowpass(noise(n),0.35)*env(n,0.002,0.16) + sine(65,n)*env(n,0.002,0.2)*0.8, SND)

n = int(1.3*SR)
save('explosion-big', lowpass(noise(n),0.2)*env(n,0.004,0.4) + sine(48,n)*env(n,0.004,0.5)*1.1, SND)

n = int(2.6*SR); t = np.arange(n)/SR
rumble = lowpass(noise(n),0.08)*env(n,0.01,1.0)
f = 55*np.exp(-t*0.8)+28
save('explosion-huge', rumble*1.2 + np.sin(2*np.pi*np.cumsum(f)/SR)*env(n,0.01,1.2), SND)

n = int(1.6*SR); t = np.arange(n)/SR
f = 180 + 1400*(t/1.6)**2
beam = np.sin(2*np.pi*np.cumsum(f)/SR)*(0.4+0.6*t/1.6)
crack_at = int(1.15*SR); crack = np.zeros(n)
cn = n-crack_at
crack[crack_at:] = lowpass(noise(cn),0.3)*env(cn,0.001,0.25)*1.6
save('ion-blast', beam*np.minimum(t*8,1)*np.exp(-np.maximum(t-1.25,0)*6) + crack, SND)

n = int(2.4*SR); t = np.arange(n)/SR
f = 640 + 90*np.sin(2*np.pi*1.4*t)
save('nuke-siren', np.sin(2*np.pi*np.cumsum(f)/SR)*np.minimum(t*6,1)*np.minimum((2.4-t)*2,1), SND, 0.6)

n = int(0.35*SR); t = np.arange(n)/SR
f = 1900*np.exp(-t*9)+250
save('laser', np.sign(np.sin(2*np.pi*np.cumsum(f)/SR))*env(n,0.001,0.09), SND, 0.55)

print('audio done')
