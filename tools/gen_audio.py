#!/usr/bin/env python3
"""Synthesize weapon SFX + announcer-style blips for Operation Silent Dawn.
All material generated procedurally here - no sampled/copyrighted audio.
Outputs .ogg via ffmpeg into audio/sounds.

(The soundtrack itself lives in tools/gen_music.py - sax leads + rhythm beds.)"""
import os, subprocess, sys, wave
import numpy as np

SR = 22050
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
SND = os.path.join(ROOT, 'audio/sounds')
os.makedirs(SND, exist_ok=True)

def find_ffmpeg():
    try:
        r = subprocess.run(['ffmpeg', '-version'], capture_output=True)
        if r.returncode == 0:
            return 'ffmpeg'
    except OSError:
        pass
    try:
        import imageio_ffmpeg
        return imageio_ffmpeg.get_ffmpeg_exe()
    except Exception:
        sys.exit('ffmpeg not found (pip install imageio-ffmpeg)')

FF = find_ffmpeg()

def save(name, data, folder, gain=0.9):
    data = np.asarray(data, dtype=np.float64)
    m = np.max(np.abs(data)) or 1.0
    pcm = (data / m * gain * 32767).astype(np.int16)
    wav = '/tmp/_gen_audio_%s.wav' % name
    w = wave.open(wav, 'wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
    w.writeframes(pcm.tobytes()); w.close()
    out = os.path.join(folder, name + '.ogg')
    subprocess.run([FF, '-y', '-loglevel', 'error', '-i', wav, '-c:a', 'libvorbis',
                    '-q:a', '3', out], check=True)
    os.remove(wav)
    print('wrote', os.path.relpath(out, ROOT), f'{os.path.getsize(out)//1024}KB')

def env(n, a=0.005, d=0.2, sr=SR):
    t = np.arange(n)/sr
    e = np.minimum(t/max(a,1e-4), 1.0) * np.exp(-np.maximum(t-a,0)/d)
    return e

def sine(f, n): return np.sin(2*np.pi*f*np.arange(n)/SR)
def noise(n):   return np.random.uniform(-1,1,n)

def lowpass(x, k=0.15):
    y = np.empty_like(x); acc = 0.0
    for i in range(len(x)):
        acc += k*(x[i]-acc); y[i] = acc
    return y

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

print('sfx done')
