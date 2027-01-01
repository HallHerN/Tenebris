"""Gera os efeitos sonoros originais do Tenebris (public/sons).
Precisa de numpy, scipy, ffmpeg e do pacote espeakng-loader (voz sussurrada)."""
import ctypes, subprocess
from pathlib import Path
import numpy as np
import espeakng_loader
from scipy.signal import butter, sosfilt, resample_poly, fftconvolve

SR = 44100
OUT = Path(__file__).resolve().parent.parent / "public" / "sons"
rng = np.random.default_rng(7)


def whisper(text):
    lib = ctypes.CDLL(str(espeakng_loader.get_library_path()))
    rate = lib.espeak_Initialize(2, 0, str(Path(espeakng_loader.get_data_path())).encode(), 0)
    chunks = []
    callback_type = ctypes.CFUNCTYPE(ctypes.c_int, ctypes.POINTER(ctypes.c_short), ctypes.c_int, ctypes.c_void_p)

    @callback_type
    def collect(wav, count, _events):
        if wav and count > 0:
            chunks.append(np.ctypeslib.as_array(wav, shape=(count,)).copy())
        return 0

    lib.espeak_SetSynthCallback(collect)
    assert lib.espeak_SetVoiceByName(b"pt-br+whisper") == 0
    lib.espeak_SetParameter(1, 105, 0)  # velocidade
    data = text.encode() + b"\0"
    lib.espeak_Synth(data, len(data), 0, 0, 0, 1, None, None)
    voice = np.concatenate(chunks).astype(float) / 32768
    voice = resample_poly(voice, SR, rate)
    return voice / np.abs(voice).max()


def t(seconds):
    return np.arange(int(SR * seconds)) / SR


def band(x, low, high):
    return sosfilt(butter(3, [low, high], "bandpass", fs=SR, output="sos"), x)


def put(track, sound, at, gain=1.0):
    start = int(at * SR)
    end = min(len(track), start + len(sound))
    track[start:end] += sound[: end - start] * gain


def echo(x, delay=0.17, decay=0.45, times=6):
    out = np.concatenate([x, np.zeros(int(SR * delay * times))])
    for i in range(1, times + 1):
        put(out, x, delay * i, decay**i)
    return out


def fade(x, start=0.05, end=0.8):
    a, b = int(SR * start), int(SR * end)
    x[:a] *= np.linspace(0, 1, a)
    x[-b:] *= np.linspace(1, 0, b)
    return x


def save(name, x, peak=0.9):
    x = fade(x)
    x = (x / np.abs(x).max() * peak).astype(np.float32)
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "f32le", "-ar", str(SR), "-ac", "1",
                    "-i", "-", "-b:a", "96k", str(OUT / f"{name}.mp3")], input=x.tobytes(), check=True)


def chirp(f0, f1, length):
    x = t(length)
    phase = 2 * np.pi * (f0 * x + (f1 - f0) * x**2 / (2 * length))
    return np.sin(phase + 1.5 * np.sin(2 * np.pi * 38 * x)) * np.sin(np.pi * x / length) ** 2


def brass(freq, length):
    x = t(length)
    wave = sum(np.sin(2 * np.pi * freq * n * x * (1 + 0.003 * np.sin(2 * np.pi * 5 * x))) / n**0.9
               for n in range(1, 14) if freq * n < 9000)
    env = np.minimum(1, x / 0.035) * np.minimum(1, (length - x) / 0.09)
    return wave * env


def reverb(x, seconds=1.4, wet=0.35):
    """Cauda contínua, sem repetições separadas que soem como gagueira."""
    y = t(seconds)
    tail = band(rng.standard_normal(len(y)), 300, 5000) * np.exp(-y * 4.5) * np.minimum(1, y / 0.03)
    wash = fftconvolve(x, tail)
    dry = np.concatenate([x, np.zeros(len(wash) - len(x))])
    return dry + wash / np.abs(wash).max() * wet


def clean(x):
    """Tira o silêncio e os estalos das pontas da voz sintética."""
    loud = np.flatnonzero(np.abs(x) > 0.02)
    x = x[loud[0]: loud[-1] + 1].copy()
    edge = int(SR * 0.04)
    x[:edge] *= np.linspace(0, 1, edge)
    x[-edge * 3:] *= np.linspace(1, 0, edge * 3)
    return x


voice = reverb(clean(whisper("Ténebris")))

night = np.zeros(int(SR * 4.5))
wind = band(rng.standard_normal(len(night)), 120, 500) * (0.6 + 0.4 * np.sin(2 * np.pi * 0.35 * t(4.5)))
put(night, wind, 0, 0.35)
put(night, np.sin(2 * np.pi * 55 * t(4.5)) + np.sin(2 * np.pi * 58 * t(4.5)), 0, 0.07)
put(night, voice, 0.9, 0.9)
save("noite", night)

day = np.zeros(int(SR * 4.8))
put(day, voice, 0.2, 0.8)
for at in (0.9, 1.7, 2.3, 2.9, 3.5, 4.0):
    base = rng.uniform(2600, 4200)
    for i in range(int(rng.integers(2, 5))):
        put(day, chirp(base, base * rng.uniform(1.15, 1.5), rng.uniform(0.06, 0.12)), at + i * 0.13, rng.uniform(0.18, 0.4))
save("dia", day)

dark = np.zeros(int(SR * 5))
x = t(5)
drone = sum(np.sin(2 * np.pi * f * x) for f in (55, 55.7, 77.8, 110.4, 155.6))
put(dark, drone * np.minimum(1, x / 1.2), 0, 0.16)
for at in (0.1, 1.6, 3.1):
    y = t(1.9)
    bell = sum(np.sin(2 * np.pi * 98 * r * y) * np.exp(-y * (1.2 + r * 0.4)) for r in (1, 2.0, 2.76, 3.8, 5.4))
    put(dark, bell, at, 0.35)
put(dark, band(rng.standard_normal(len(x)), 300, 1400) * (x / 5) ** 2, 0, 0.5)
save("diabo", dark)

notes = [(392, 0.18), (392, 0.18), (392, 0.18), (523.25, 0.55), (392, 0.18), (523.25, 0.18), (659.25, 1.5)]
fanfare = np.zeros(int(SR * 3.9))
at = 0.05
for freq, length in notes:
    put(fanfare, brass(freq, length), at, 0.5)
    put(fanfare, brass(freq * 0.75, length), at, 0.25)
    at += length + 0.05
save("vila", echo(fanfare, 0.09, 0.25, 3))
