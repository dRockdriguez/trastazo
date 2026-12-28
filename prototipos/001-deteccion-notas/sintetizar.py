"""Genera versiones artificiales de las tomas, con la verdad exacta conocida.

Fuentes:
  cuerda    cuerda pulsada simulada (Karplus-Strong), no necesita descargas
  muestras  notas sueltas grabadas de instrumentos reales (ver descargar_muestras.sh)

Sirve para probar el evaluador y descartar ideas. No demuestra que funcione con
una guitarra real: eso solo lo dicen las grabaciones de David.
"""
import re
from functools import lru_cache
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy.signal import butter, lfilter, sosfilt

FS = 48000
MUESTRAS = Path(__file__).parent / "muestras"
_NOTA = dict(C=0, D=2, E=4, F=5, G=7, A=9, B=11)


def hz(m):
    return 440 * 2 ** ((m - 69) / 12)


def cuerda(m, seg, rng):
    f = hz(m)
    n = int(seg * FS)
    periodo = FS / f
    N = int(periodo - 0.5)
    frac = periodo - 0.5 - N
    exc = rng.uniform(-1, 1, N)
    pulsacion = max(1, int(N * rng.uniform(0.1, 0.3)))
    exc = exc - np.roll(exc, pulsacion)
    x = np.zeros(n)
    x[:min(N, n)] = exc[:n]
    # y[n] = x[n] + r * paso-bajo(y[n-N]), con retardo fraccionario lineal
    r = 0.5 ** (1 / (f * rng.uniform(0.6, 1.2)))
    h = np.convolve([0.5, 0.5], [1 - frac, frac]) * r
    a = np.zeros(N + 3)
    a[0] = 1
    a[N:N + 3] = -h
    y = lfilter([1], a, x)
    y = sosfilt(butter(2, 4500, fs=FS, output="sos"), y)
    return y / (np.abs(y).max() + 1e-9)


@lru_cache
def _banco(instrumento):
    out = {}
    for p in sorted((MUESTRAS / instrumento).glob("*.wav")):
        g = re.fullmatch(r"([A-G])(s?)(\d)", p.stem)
        if not g:
            continue
        y, fs = sf.read(p)
        y = y if y.ndim == 1 else y.mean(1)
        ini = np.argmax(np.abs(y) > 0.05 * np.abs(y).max())
        m = _NOTA[g[1]] + bool(g[2]) + 12 * (int(g[3]) + 1)
        out[m] = (y[ini:], fs)
    if not out:
        raise SystemExit("Faltan las muestras: ejecuta ./descargar_muestras.sh")
    return out


def muestra(m, seg, rng, instrumento):
    banco = _banco(instrumento)
    base = min(banco, key=lambda k: abs(k - m))
    y, fs = banco[base]
    paso = 2 ** ((m - base) / 12) * fs / FS
    t = np.arange(0, min(len(y) - 1, seg * FS * paso), paso)
    y = np.interp(t, np.arange(len(y)), y)
    out = np.zeros(int(seg * FS))
    out[:len(y)] = y[:len(out)]
    return out / (np.abs(out).max() + 1e-9)


def ruido(toma, rng):
    """Zumbido, roces y golpes apagados: nada de esto es una nota."""
    n = int(toma.duracion * FS)
    t = np.arange(n) / FS
    y = 0.002 * rng.standard_normal(n)
    y += 0.003 * sum(np.sin(2 * np.pi * 50 * k * t) / k for k in (1, 3, 5))
    for p in np.arange(8, 24, 0.5):
        i = int(toma.segundos(p) * FS)
        L = int(0.12 * FS)
        banda = (150, 900) if p >= 16 else (1500, 5000)
        g = sosfilt(butter(2, banda, "band", fs=FS, output="sos"), rng.standard_normal(L))
        y[i:i + L] += rng.uniform(0.1, 0.3) * g * np.exp(-np.arange(L) / (0.025 * FS))
    return y


def generar(toma, fuente, semilla=0, dispersion=0.012):
    """Devuelve (audio, instantes reales de cada evento)."""
    rng = np.random.default_rng([semilla, sum(toma.id.encode())])
    y = np.zeros(int(toma.duracion * FS) + FS)
    if toma.grupo == "ruido":
        return ruido(toma, rng), []
    inicio, pistas = [], {}
    for e in toma.eventos:
        t0 = toma.segundos(e.pulso) + rng.normal(0, dispersion)
        inicio.append(t0)
        paso = rng.uniform(0.004, 0.012)
        for k, ((c, _), m) in enumerate(zip(e.pos, toma.midi(e))):
            # entre cuerdas distintas casi siempre se apaga la anterior; una de cada cuatro queda sonando
            larga = toma.grupo == "acordes" or rng.random() < 0.25
            dur = 4.0 if larga else e.dur * 60 / toma.bpm * rng.uniform(0.85, 1.15)
            pistas.setdefault(c, []).append((t0 + k * paso, m + rng.normal(0, 0.05), rng.uniform(0.5, 1), dur))
    for notas in pistas.values():  # en cada cuerda, una nota corta la anterior
        for i, (t0, m, vol, dur) in enumerate(notas):
            fin = notas[i + 1][0] if i + 1 < len(notas) else np.inf
            seg = min(fin - t0, dur)
            x = cuerda(m, seg, rng) if fuente == "cuerda" else muestra(m, seg, rng, toma.instrumento)
            f = min(len(x), int(0.008 * FS))
            x[-f:] *= np.linspace(1, 0, f)
            a = int(t0 * FS)
            x = x[:len(y) - a]
            y[a:a + len(x)] += vol * x
    y *= 0.4 / np.abs(y).max()
    y += 0.0005 * rng.standard_normal(len(y))
    return y, inicio
