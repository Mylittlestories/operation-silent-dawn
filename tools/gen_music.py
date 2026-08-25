#!/usr/bin/env python3
"""Synthesize the Operation Silent Dawn soundtrack (Engine v3, sax edition).

All material is generated procedurally here - no sampled/copyrighted audio.
Three tracks, each with a synthesized tenor-sax lead over an industrial
rhythm section:

  steel-horizon.ogg     GDI battle theme   (118 bpm, A minor, heroic-industrial)
  serpents-march.ogg    Nod battle theme   ( 96 bpm, D phrygian, dark march)
  silent-dawn-theme.ogg menu theme         ( 70 bpm, A major, lyrical dawn)

The sax voice is phase-continuous additive synthesis with:
  - per-note vibrato (slow onset, rate/depth varied per note)
  - a ~1.9 kHz "straw peak" in the harmonic stack + detuned doubling
  - reed/air band-passed noise, breath bursts between phrases
  - legato portamento inside phrases, soft tonguing dips on reattacks
  - accent "chucks" (slap-tongue noise transients)

Outputs .ogg (libvorbis) via ffmpeg (system, or the imageio-ffmpeg wheel).

Usage:  python3 tools/gen_music.py
"""
import os, subprocess, sys, wave
import numpy as np
from scipy.signal import lfilter, butter, sosfilt

SR = 22050
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
MUS = os.path.join(ROOT, 'audio/music')
os.makedirs(MUS, exist_ok=True)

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

def _encode_wav_to_ogg(wav, out, q=4):
    subprocess.run([FF, '-y', '-loglevel', 'error', '-i', wav, '-c:a', 'libvorbis',
                    '-q:a', str(q), out], check=True)

def save(name, data, target=0.98):
    """Encode with adaptive headroom: vorbis decode rings hard transients up
    ~50-70% above the source peak, so we encode, decode, measure, and re-encode
    at a gain that keeps the *decoded* peak under `target`."""
    data = np.asarray(data, dtype=np.float64)
    ch = 1 if data.ndim == 1 else int(data.shape[1])
    if ch == 2:
        data = data.reshape(-1, 2)
    m = np.max(np.abs(data)) or 1.0
    wav = '/tmp/_gen_music_%s.wav' % name
    out = os.path.join(MUS, name + '.ogg')
    gain = 0.62
    for attempt in range(3):
        pcm = (data / m * gain * 32767).astype(np.int16)
        w = wave.open(wav, 'wb'); w.setnchannels(ch); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes(pcm.tobytes()); w.close()
        _encode_wav_to_ogg(wav, out)
        try:
            import soundfile as sf
            dec, _ = sf.read(out)
            dec_peak = float(np.max(np.abs(dec)))
        except Exception:
            break
        if dec_peak <= target:
            break
        gain *= target / dec_peak
    os.remove(wav)
    print('wrote %s  %.1fs  %dKB  (decode peak %.2f, gain %.2f)'
          % (os.path.relpath(out, ROOT), len(data)/SR, os.path.getsize(out)//1024, dec_peak, gain))

NOTE = lambda semi: 55.0 * (2 ** (semi / 12.0))   # A1 = 55 Hz base

def lowpass1(x, k):
    return lfilter([k], [1.0, -(1.0 - k)], x)

def bandpass(x, f1, f2, order=2):
    sos = butter(order, [f1, f2], btype='band', fs=SR, output='sos')
    return sosfilt(sos, x)

def env_adsr(n, a=0.005, r=0.1, sr=SR):
    t = np.arange(n) / sr
    d = n / sr
    e = np.minimum(t / max(a, 1e-4), 1.0)
    e *= np.minimum(1.0, np.maximum((d - t) / max(r, 1e-4), 0.0))
    return e

def fade(x, fi=0.008, fo=0.06):
    x = np.copy(x)
    ni, no = int(fi*SR), int(fo*SR)
    x[:ni] *= np.linspace(0, 1, ni)
    x[-no:] *= np.linspace(1, 0, no)
    return x

# ----------------------------------------------------------------- drums ---
def kick(dur=0.38, punch=1.0):
    n = int(dur*SR); t = np.arange(n)/SR
    f = 130*np.exp(-t*26) + 48
    body = np.sin(2*np.pi*np.cumsum(f)/SR) * np.exp(-t*11)
    click = bandpass(np.random.uniform(-1, 1, n), 2500, 6000) * np.exp(-t*900) * 0.5
    return (body*1.2 + click) * punch

def snare(dur=0.22, vel=1.0, ghost=False):
    n = int(dur*SR)
    noise = bandpass(np.random.uniform(-1, 1, n), 1400, 6500)
    body = np.sin(2*np.pi*195*np.arange(n)/SR) * np.exp(-np.arange(n)/SR*30)
    x = (noise*0.9 + body*0.6) * env_adsr(n, 0.001, 0.06)
    if ghost: x *= 0.35
    return x * vel

def hat(dur=0.05, vel=1.0, open_=False):
    d = dur if not open_ else 0.22
    n = int(d*SR)
    x = bandpass(np.random.uniform(-1, 1, n), 6500, 10000)
    x = (x - np.concatenate(([0.0], x[:-1])))
    return x * env_adsr(n, 0.0005, 0.015 if not open_ else 0.08) * vel

def shaker(vel=1.0):
    n = int(0.09*SR)
    x = bandpass(np.random.uniform(-1, 1, n), 5000, 9500)
    return x * env_adsr(n, 0.004, 0.03) * vel

def snare_fill(beat, put, steps=8, g0=0.35, w=0.5):
    for i in range(steps):
        put(snare(0.16, 0.5 + 0.75*i/steps), i*beat/steps*2,
            w=w, sdir=1 if i % 2 == 0 else -1)

# ------------------------------------------------------------- rhythm bed ---
def bassnote(f, dur, bright=0.12):
    n = int(dur*SR)
    t = np.arange(n)/SR
    x = lowpass1(2*((f*t) % 1.0) - 1, bright)
    x += lowpass1(2*((f*1.004*t) % 1.0) - 1, bright)
    x += np.sin(2*np.pi*f*t) * 0.30                    # sub layer
    return x * env_adsr(n, 0.004, 0.06)

def padchord(freqs, dur, bright=0.045, sub=True):
    n = int(dur*SR); t = np.arange(n)/SR
    out = np.zeros(n)
    for f in freqs:
        for det in (0.998, 1.0, 1.002):
            out += 2*((f*det*t) % 1.0) - 1
    out = lowpass1(out, bright) / (3*len(freqs))
    a = np.minimum(t/1.6, 1) * np.minimum(np.maximum(dur-t, 0)/1.8, 1)
    if sub:
        out += np.sin(2*np.pi*freqs[0]*0.5*t) * 0.25 * a
    return out * a

# ------------------------------------------------------------- saxophone ---
def sax_phrase(events, bpm, seed=0, amp=1.0, tail=0.35):
    """events: list of (beat_start, beat_dur, semitone, {opts}).
    Returns a numpy signal covering beat 0 .. phrase end + tail."""
    rng = np.random.default_rng(seed)
    beat = 60.0 / bpm
    total_beats = max((e[0] + e[1]) for e in events)
    n = int((total_beats * beat + tail) * SR)
    t = np.arange(n) / SR
    f = np.zeros(n)          # instantaneous frequency (Hz)
    env = np.zeros(n)        # amplitude
    attack_burst = np.zeros(n)

    prev_f0 = None           # (freq, end_time)
    for i, (bs, bd, semi, opts) in enumerate(events):
        a = bs * beat; b = (bs + bd) * beat
        i0, i1 = int(a*SR), int(b*SR)
        if i1 <= i0 + SR//100:
            continue
        f0 = NOTE(semi)
        tn = t[i0:i1]
        vel = opts.get('vel', 1.0)
        accent = opts.get('accent', False)

        # amplitude: fast attack, slow breathing swell, soft release
        e = 1 - np.exp(-tn / (0.009 if accent else 0.015))
        e *= 1 + 0.11 * np.sin(2*np.pi*0.48*tn + rng.uniform(0, 6.28)) * np.minimum(1, tn/0.4)
        rel = opts.get('rel', 0.09 if (i == len(events)-1) else 0.02)
        e *= np.minimum(1.0, np.maximum((bd*beat - tn)/max(rel, 1e-4), 0.0))
        if accent:
            e *= 1 + 0.45*np.exp(-tn/0.05)
        env[i0:i1] += e * vel

        # pitch: vibrato with slow onset + human micro-jitter
        vr = opts.get('vrate', rng.uniform(5.3, 6.3))
        vd = opts.get('vdepth', 0.0055 + 0.0035*np.minimum(bd, 2.0))
        vib_on = np.clip((tn - 0.16) / 0.38, 0, 1); vib_on = vib_on*vib_on*(3-2*vib_on)
        jitter = 0.0016 * np.sin(2*np.pi*rng.uniform(0.15, 0.4)*tn + rng.uniform(0, 6.28))
        traj = f0 * (1 + vd*vib_on*np.sin(2*np.pi*vr*tn + rng.uniform(0, 6.28)) + jitter)

        # legato portamento from the previous note's pitch
        if prev_f0 is not None and (a - prev_f0[1]) <= 0.02 and not accent:
            gt = np.clip(tn / 0.075, 0, 1)
            glide = prev_f0[0] + (f0 - prev_f0[0]) * (1 - np.exp(-gt*9))
            traj = np.where(tn < 0.075, glide, traj)

        f[i0:i1] += traj
        prev_f0 = (f0, b)

        # reed "chuck" transient on the attack
        if accent or i == 0:
            nb = int(0.03*SR)
            burst = bandpass(np.random.uniform(-1, 1, nb), 2000, 7000)
            burst *= np.exp(-np.arange(nb)/SR/0.008)
            attack_burst[i0:i0+nb] += burst * (0.5 if i == 0 else 0.8)

    # breath before the first note (a little air, then the tone)
    breath = np.zeros(0)
    if len(events):
        first_a = events[0][0] * beat
        if first_a >= 0.06:
            nb = int(0.05*SR)
            air_pre = bandpass(np.random.uniform(-1, 1, nb), 900, 4500)
            air_pre *= env_adsr(nb, 0.02, 0.03) * 0.22
            breath = air_pre

    # phase-continuous harmonic stack (portamento glides every partial)
    phase = 2*np.pi*np.cumsum(f) / SR
    fm = np.maximum(f, 1.0)
    out = np.zeros(n)
    for h in range(1, 13):
        fh = h * fm
        amp_h = (1.0 / h**1.12) * (1 + 0.95*np.exp(-((fh - 1900)/650)**2))
        out += amp_h * np.sin(h*phase)
    out *= env
    out += 0.22 * np.sin(phase*0.9985) * env          # detuned doubling
    out += 0.06 * np.sin(0.5*phase) * env             # warm reed sub
    noise = bandpass(np.random.uniform(-1, 1, n), 2400, 5200)
    out += noise * (0.10 + 0.16*np.exp(-t/0.25)) * env  # breathy air
    if len(breath):
        j0 = int(events[0][0]*beat*SR) - len(breath)
        out[max(0, j0):max(0, j0)+len(breath)] += breath
    out += attack_burst * 0.5
    return out * amp

def sax_line(put, t0, bpm, events, seed=0, amp=1.0, w=0.25, sdir=1, echo=0.09):
    """Render a phrase and place it at t0 (seconds), with a light
    double-tap room echo (140/280ms) sitting slightly wider and opposite
    to the direct line - gives the sax space without a reverb tail that
    would smear the loop point."""
    sig = sax_phrase(events, bpm, seed=seed, amp=amp)
    put(sig, t0, 1.0, w=w, sdir=sdir)
    if echo <= 0:
        return
    for dt, lev in ((0.14, echo), (0.28, echo*0.5)):
        d = int(dt*SR)
        e = np.zeros(len(sig) + d)
        e[d:] = sig[:len(e)-d]*lev
        put(e, t0, 1.0, w=min(1.0, w*1.6), sdir=-sdir)

# ---------------------------------------------------------------- tracks ---
class Mix:
    """Mid/side mix: every source splits into a center share (both
    channels) and an optional width share sent opposite in L/R after a
    ~9ms Haas delay, so the mono sum (L+R)/2 stays the old mono mix and
    the track is fully mono-compatible (phones, car speakers)."""
    def __init__(self, bars, bpm):
        self.beat = 60.0/bpm; self.bar = self.beat*4
        self.total = int(bars*self.bar*SR) + int(1.0*SR)
        self.mid = np.zeros(self.total)
        self.side = np.zeros(self.total)
    def put(self, sig, tsec, g=1.0, w=0.0, sdir=0):
        # w: fraction 0..1 of the energy sent to the width (side) layer
        # sdir: -1 push left, +1 push right (0 = plain center)
        w = min(max(w, 0.0), 1.0)
        i = int(tsec*SR); j = min(self.total, i+len(sig))
        if j <= i or g == 0:
            return
        seg = np.asarray(sig, dtype=np.float64)[:j-i]*g
        self.mid[i:j] += seg*(1.0 - w)
        if w:
            self.side[i:j] += seg*(w*sdir)
    def master(self):
        m = self.mid
        # high-pass the side layer so lows stay dead-center / mono-safe
        s = sosfilt(butter(2, 500, btype='high', fs=SR, output='sos'), self.side)
        d = int(0.009*SR)
        sd = np.zeros_like(s); sd[d:] = s[:-d]
        L, R = m + sd, m - sd
        sos = butter(2, 38, btype='high', fs=SR, output='sos')
        L = np.tanh(sosfilt(sos, L)*1.12)
        R = np.tanh(sosfilt(sos, R)*1.12)
        return np.stack((L, R), axis=1)

def render(name, mix, bars):
    # slice to the loop length, then apply the loop-point fades (so the
    # wraparound in audio.loop is click-free)
    x = mix.master()[:int(bars*mix.bar*SR)]
    ni, no = int(0.005*SR), int(0.04*SR)
    x[:ni] *= np.linspace(0, 1, ni)[:, None]
    x[-no:] *= np.linspace(1, 0, no)[:, None]
    save(name, x)

# ============ STEEL HORIZON (GDI, 118 bpm, A minor, 33 bars) ================
SH_CH = {0: [12, 15, 19, 22],      # A:  A2 C#3 E3 G3 (A9)
         -2: [10, 14, 17, 22],     # G:  G2 B2 D3 G3 (G)
         3: [3, 8, 10, 15]}        # Bb: Bb1 D2 F2 Bb2 (Bb)
SH_THEME = [
    (0,1.5,24), (1.5,1,26), (2.5,1,27),
    (4,1.5,31), (5.5,.5,29), (6,2,27),
    (8,1,26), (9,1,24), (10,1.5,22), (11.5,.5,24),
    (12,2.5,24), (14.5,1,26),
    (16,2,27), (18,1,31), (19,1,34),
    (20,2,36), (22,1.5,34), (23.5,.5,31),
    (24,1.5,29), (25.5,.5,27), (26,2,26),
    (28,2,24), (30,1.5,24),
]
SH_THEME_O = [(bs, bd, s,
               dict(acc=(i in (12, 20)), vel=0.95,
                    rel=0.14 if i == len(SH_THEME)-1 else 0.02))
              for i, (bs, bd, s) in enumerate(SH_THEME)]
def sh_riff(upt):
    base = [0,0,3,5, 7,5,3,0] if upt == 0 else [0,0,3,5, 7,8,10,7]
    return [(i*0.5, 0.42, 36 + s + 12*upt,
             dict(acc=(i % 4 == 0), vel=1.0 if i % 4 == 0 else 0.8)) for i, s in enumerate(base)]

def steel_horizon():
    bpm = 118
    M = Mix(33, bpm)
    beat, bar = M.beat, M.bar
    prog = [0, 0, -2, 3]          # Am | Am | Gm | Bb
    def root(b): return prog[b % 4]

    for b in range(33):
        t0 = b*bar
        in_intro = b < 4
        in_riff = 12 <= b < 20
        # drums
        if not (in_intro and b < 2):
            for q in range(4):
                M.put(kick(1.05 if q == 0 else 0.9), t0+q*beat, 1.0)
            if not in_intro:
                M.put(snare(0.8), t0+beat, 0.9); M.put(snare(0.9), t0+3*beat, 1.0)
                M.put(snare(0.5, ghost=True), t0+2.75*beat, 0.5)
            for e in range(8):
                M.put(hat(open_=(e == 7 and in_riff), vel=0.55 if e % 2 else 0.85),
                      t0+e*beat/2, 1.0, 0.6, 1 if e % 2 == 0 else -1)
        if in_riff:
            for e in range(16):
                if e % 2: M.put(hat(0.03, 0.35), t0+e*beat/4, 1.0, 0.5,
                                 1 if (e // 2) % 2 == 0 else -1)
        if b in (11, 19, 27):
            snare_fill(beat, M.put)
        # bass
        seq = [0,0,0,0, 0,0,-2,0] if not in_riff else [0,0,3,0, 0,0,5,3]
        for e in range(8):
            M.put(bassnote(NOTE(seq[e]+root(b)), beat*0.42), t0+e*beat/2, 0.75)
        # pads
        if b % 4 == 0:
            M.put(padchord([NOTE(s) for s in SH_CH[root(b)]], bar*2.05, bright=0.05),
                  t0, 0.45, 0.5, 1 if (b // 4) % 2 == 0 else -1)
        # sax
        if 4 <= b < 12:
            lo, hi = (b-4)*4, (b-4)*4+4
            ev = [(e[0]-lo, e[1], e[2], e[3]) for e in SH_THEME_O if lo <= e[0] < hi]
            if ev: sax_line(M.put, t0, bpm, ev, seed=100+b, amp=1.3,
                            sdir=1 if (b - 4) % 2 == 0 else -1)
        elif in_riff:
            ev = [(e[0] + (b % 4)*4, e[1], e[2], e[3]) for e in sh_riff(0 if b < 16 else 1)]
            sax_line(M.put, t0, bpm, ev, seed=200+b, amp=1.15,
                     sdir=1 if (b - 12) % 2 == 0 else -1, echo=0.05)
        elif 20 <= b < 28:
            lo, hi = (b-20)*4, (b-20)*4+4
            ev = [(e[0]-lo, e[1], e[2], e[3]) for e in SH_THEME_O if lo <= e[0] < hi]
            if ev:
                sd1 = 1 if (b - 20) % 2 == 0 else -1
                sax_line(M.put, t0, bpm, ev, seed=300+b, amp=1.2, sdir=sd1)
                if b >= 24:
                    evd = [(e[0], e[1], e[2]-12, dict(e[3], vel=0.3)) for e in ev]
                    sax_line(M.put, t0 + 0.03, bpm, evd, seed=301+b, amp=0.5,
                             w=0.35, sdir=-sd1, echo=0.04)
        if b == 28:
            sax_line(M.put, t0, bpm, [(0,3,34,dict(acc=True, vdepth=0.012)), (3,1,31,dict(vel=0.8)),
                                      (4,2,29,dict(vel=0.85)), (6,1.5,27,dict(vel=0.8)), (7.5,.5,24,dict(rel=0.2))],
                     seed=901, amp=1.25, sdir=1, echo=0.10)
        if b == 31:
            snare_fill(beat, M.put, steps=8, g0=0.3)
        if b == 32:
            M.put(padchord([NOTE(s) for s in SH_CH[0]], bar*0.9), t0, 0.6)
            M.put(kick(1.3), t0, 1.1)
    render('steel-horizon', M, 33)

# ============ SERPENT'S MARCH (Nod, 96 bpm, D phrygian, 33 bars) ============
# D phrygian: D(2) Eb(3) F(5) G(7) A(9) Bb(10) C(12)
SM_CH = {2: [14, 17, 21, 26],      # D:  D3 F3 A3 D4 (Dm)
         12: [12, 15, 19, 24],     # C:  C3 Eb3 G3 C4 (Cm)
         13: [13, 16, 20, 25]}     # C#: C#3 E3 G#3 C#4 (C#m - phrygian lift)
SM_THEME = [
    (0,1,36), (1,1,37), (2,1.5,38), (3.5,.5,36),
    (4,2,37), (6,2,36),
    (8,1,35), (9,1,36), (10,1,37), (11,1,36),
    (12,2.5,36), (14.5,.5,35),
    (16,1,38), (17,1,40), (18,1.5,42), (19.5,.5,40),
    (20,2,38), (22,2,37),
    (24,1,36), (25,1,35), (26,2,36),
    (28,3,36), (31,.5,34),
]
SM_THEME_O = [(bs, bd, s, dict(acc=(i in (0, 8, 16, 24)), vel=0.95,
                               rel=0.16 if i == len(SM_THEME)-1 else 0.02))
              for i, (bs, bd, s) in enumerate(SM_THEME)]
def sm_riff(upt):
    seq = [0, 0, -1, 0, 2, 1, 0, -2] if upt == 0 else [7, 7, 6, 7, 3, 2, 0, -1]
    return [(i*0.5, 0.4, 36 + s + 12*upt,
             dict(acc=(i % 4 == 0), vel=1.0 if i % 4 == 0 else 0.75)) for i, s in enumerate(seq)]

def serpents_march():
    bpm = 96
    M = Mix(33, bpm)
    beat, bar = M.beat, M.bar
    prog = [2, 2, 12, 13]          # D | D | C | C#  (chromatic menace -> D)
    def root(b): return prog[b % 4]

    for b in range(33):
        t0 = b*bar
        in_intro = b < 4
        in_riff = 12 <= b < 20
        if not (in_intro and b < 3):
            for q in range(4):
                M.put(kick(1.0 if q == 0 else 0.85), t0+q*beat, 1.0)
            M.put(snare(0.75), t0+beat, 0.95); M.put(snare(0.85), t0+3*beat, 1.0)
            if in_riff: M.put(snare(0.6, ghost=True), t0+3.5*beat, 0.55)
            for e in range(16):
                if e % 4 != 2:
                    M.put(hat(0.035, 0.25+0.25*(e % 2)), t0+e*beat/4,
                          1.0, 0.5, 1 if (e // 2) % 2 == 0 else -1)
        if b in (3, 11, 19, 27):
            snare_fill(beat, M.put, steps=4 if b == 3 else 8, g0=0.25)
        # bass: grinding march
        seq = [0,0,1,0, 0,1,0,-1] if not in_riff else [0,0,3,1, 0,3,1,-2]
        for e in range(4):
            M.put(bassnote(NOTE(seq[2*e]+root(b)), beat*0.5, bright=0.09), t0+e*beat, 1.0)
        # drone pad
        if b % 4 == 0:
            M.put(padchord([NOTE(s) for s in SM_CH[root(b)]], bar*2.05, bright=0.04),
                  t0, 0.45, 0.5, 1 if (b // 4) % 2 == 0 else -1)
        # sax
        if 4 <= b < 12:
            lo, hi = (b-4)*4, (b-4)*4+4
            ev = [(e[0]-lo, e[1], e[2], e[3]) for e in SM_THEME_O if lo <= e[0] < hi]
            if ev: sax_line(M.put, t0, bpm, ev, seed=400+b, amp=1.2)
        elif in_riff:
            ev = [(e[0] + (b % 4)*4, e[1], e[2], e[3]) for e in sm_riff(0 if b < 16 else 1)]
            sax_line(M.put, t0, bpm, ev, seed=500+b, amp=1.15)
        elif 20 <= b < 28:
            lo, hi = (b-20)*4, (b-20)*4+4
            ev = [(e[0]-lo, e[1], e[2], e[3]) for e in SM_THEME_O if lo <= e[0] < hi]
            if ev:
                sax_line(M.put, t0, bpm, ev, seed=600+b, amp=1.2)
                if b >= 24:
                    evd = [(e[0], e[1], e[2]+12, dict(e[3], vel=0.3)) for e in ev]
                    sax_line(M.put, t0 + 0.03, bpm, evd, seed=601+b, amp=0.5)
        if b == 28:
            sax_line(M.put, t0, bpm, [(0,2,35,dict(vel=0.9)), (2,2,34,dict(vdepth=0.011)),
                                      (4,2,32,dict(vel=0.85)), (6,3,30,dict(rel=0.22))],
                     seed=902, amp=1.25)
        if b == 32:
            M.put(padchord([NOTE(s) for s in SM_CH[2]], bar*0.9), t0, 0.55)
            M.put(kick(1.3), t0, 1.1)
    render('serpents-march', M, 33)

# ============ SILENT DAWN THEME (menu, 70 bpm, A major, 17 bars) ============
# Hallelujah chain A - G - F - E, sax sings an 8-bar head twice + outro
SD_THEME = [
    (0,3,36), (3,1,40),                        # A chord: A3 - C#4
    (4,2,38), (6,1.5,41), (7.5,.5,38),         # G chord: B3 - D4 - B3
    (8,3,40), (11,1,43),                       # F chord: C4 - E4
    (12,2,43), (14,2,47),                      # E chord: E4 - G#4
    (16,3,36), (19,1,40),                      # A: A3 - C#4
    (20,2,41), (22,1.5,43), (23.5,.5,41),      # G: D4 - E4 - D4
    (24,3,43), (27,1,47),                      # F: E4 - G#4
    (28,2,43), (30,1,41), (31,1,38),           # E: E4 - D4 - B3 (resolve)
]
SD_THEME_O = [(bs, bd, s, dict(vel=0.95,
                               vdepth=0.009 if bd >= 2 else 0.006,
                               rel=0.18 if i == len(SD_THEME)-1 else 0.03))
              for i, (bs, bd, s) in enumerate(SD_THEME)]
SD_OUTRO = [
    (0,2,36,dict()), (2,2,31,dict()), (4,2,29,dict()), (6,3,24,dict(rel=0.3, vdepth=0.012)),
]

def silent_dawn_theme():
    bpm = 70
    M = Mix(17, bpm)
    beat, bar = M.beat, M.bar
    chords = [[0, 3, 7, 12], [-2, 2, 5, 10], [-4, 0, 3, 8], [-5, -1, 2, 7]]  # A G F E
    def root(b): return chords[b % 4][0]

    for b in range(17):
        t0 = b*bar
        in_intro = b < 2
        in_outro = b >= 14
        # drums: sparse dawn pulse, growing
        if not in_intro:
            M.put(kick(0.75), t0, 0.5)
            M.put(kick(0.6), t0+2*beat, 0.4)
            for e in range(8):
                M.put(shaker(0.4 if e % 2 else 0.55), t0+e*beat/2 + (0.04 if e % 2 else 0.0),
                      1.0, 0.6, 1 if e % 2 == 0 else -1)
            if b >= 10 and not in_outro:
                M.put(snare(0.45), t0+2*beat, 0.4)
        # bass: root + fifth bloom
        M.put(bassnote(NOTE(root(b)+12), bar*0.48, bright=0.07), t0, 0.6)
        M.put(bassnote(NOTE(root(b)+12)*1.5, bar*0.2, bright=0.07), t0+2*beat, 0.4)
        # pad: the chain body, 6th voicing
        M.put(padchord([NOTE(s) for s in chords[b % 4]] + [NOTE(root(b)+14)], bar*1.05, bright=0.05),
              t0, 0.68, 0.55, 1 if (b // 4) % 2 == 0 else -1)
        # sax: head (bars 2-9), repeat (10-13), outro (14-15)
        if 2 <= b < 14:
            off = b - 2 if b < 10 else b - 10
            lo, hi = off*4, off*4 + 4
            ev = [(e[0]-lo, e[1], e[2], e[3]) for e in SD_THEME_O if lo <= e[0] < hi]
            if ev:
                sd1 = 1 if off % 2 == 0 else -1
                sax_line(M.put, t0, bpm, ev, seed=700+b, amp=1.25 if b < 10 else 1.15,
                         sdir=sd1)
                if b >= 6:
                    evd = [(e[0], e[1], e[2]-12, dict(e[3], vel=0.25)) for e in ev]
                    sax_line(M.put, t0 + 0.04, bpm, evd, seed=701+b, amp=0.42,
                             w=0.35, sdir=-sd1, echo=0.04)
        elif b == 14 or b == 15:
            lo, hi = (b-14)*4, (b-14)*4+4
            ev = [(e[0]-lo, e[1], e[2], e[3]) for e in SD_OUTRO if lo <= e[0] < hi]
            if ev: sax_line(M.put, t0, bpm, ev, seed=903+b, amp=1.25,
                            sdir=1 if b == 14 else -1, echo=0.10)
        if b == 16:   # loop point: soft return to the opening pad
            M.put(padchord([NOTE(0), NOTE(3), NOTE(7), NOTE(12), NOTE(14)], bar*0.95, bright=0.05),
                  t0, 0.7, 0.55, -1)
    render('silent-dawn-theme', M, 17)

if __name__ == '__main__':
    np.random.seed(7)
    silent_dawn_theme()
    steel_horizon()
    serpents_march()
    print('music done')
