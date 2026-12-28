"""Detector candidato. Comprueba si suenan las notas que pide la partitura.

1. ataques(): encuentra cuándo empieza algo nuevo.
2. pesos(): explica el espectro tras el ataque como suma de notas (NNLS) y dice
   cuánta energía corresponde a cada una.
3. aperiodicidad(): cuánto se repite la señal en el periodo de cada nota (YIN).
4. suena_nota() y suena_acorde(): deciden si está presente lo que pide la partitura.
5. comprobar(): prueba todos los ataques cercanos al momento esperado. Al tocar de verdad
   suele haber un roce de púa o de dedo justo antes de la nota, y ese no es el bueno.

Solo usa audio hasta `ataque + ventana` (`ventana_acorde` en acordes), así que ese es el
retraso con el que la app podría mostrar el resultado.
"""
from dataclasses import dataclass
from functools import lru_cache

import numpy as np
from scipy.optimize import nnls

SALTO = 128


@dataclass(frozen=True)
class Ajustes:
    ventana: float = 0.12  # s de audio tras el ataque
    espera: float = 0.008  # s que se saltan: el golpe de púa no tiene tono
    grave: int = 38  # nota más grave que se tiene en cuenta, dos semitonos bajo la cuerda al aire
    ventana_acorde: float = 0.16  # un rasgueo tarda más en completarse que una nota
    espera_acorde: float = 0.03
    umbral: float = 0.12  # acordes: peso mínimo respecto a la nota más fuerte
    dominio: float = 0.2  # acordes: parte del peso total que debe ser de las notas pedidas
    ap_clara: float = 0.35  # nota suelta: aperiodicidad con la que se acepta sin más
    ap_dudosa: float = 0.6  # nota suelta: a partir de aquí se rechaza sin más
    margen_octava: float = 0.1
    peso_nota: float = 0.8  # nota suelta dudosa: peso mínimo respecto a la más fuerte
    flujo_min: float = 0.1  # sensibilidad del detector de ataques
    fondo: float = 0.03  # nivel, respecto a lo más fuerte reciente, que se trata como ruido
    nivel_min: float = 0.004  # RMS por debajo del cual no hay nota


GUITARRA = Ajustes()
BAJO = Ajustes(grave=26, ventana=0.15, fondo=0.02)


def ataques(y, fs, aj):
    """Instantes de ataque, en segundos."""
    N = 1024
    marcos = np.lib.stride_tricks.sliding_window_view(np.pad(y, (N - SALTO, 0)), N)[::SALTO]
    S = np.abs(np.fft.rfft(marcos * np.hanning(N), axis=1))[:, 1:int(5000 * N / fs)] / (N / 4)
    # el nivel se mide respecto a lo más fuerte del último segundo: un roce no cuenta como una nota
    ref = np.empty(len(S))
    tope = 1e-3
    for i, pico in enumerate(S.max(1)):
        tope = max(pico, tope * np.exp(-SALTO / fs), 1e-3)
        ref[i] = aj.fondo * tope
    atras = 4
    flujo = np.zeros(len(S))
    r = ref[atras:, None]
    flujo[atras:] = np.maximum(np.log1p(S[atras:] / r) - np.log1p(S[:-atras] / r), 0).mean(1)
    out, ultimo = [], -1.0
    antes, despues = int(0.1 * fs / SALTO), int(0.016 * fs / SALTO)
    for i in range(antes, len(flujo) - despues):
        zona = flujo[i - antes:i]
        if (flujo[i] == flujo[i - despues:i + despues + 1].max()
                and flujo[i] > np.median(zona) * 1.5 + aj.flujo_min
                and i * SALTO / fs - ultimo > 0.06):
            # el ataque empieza donde el flujo comienza a subir
            j = i
            while j > i - despues and flujo[j - 1] > 0.3 * flujo[i]:
                j -= 1
            ultimo = i * SALTO / fs
            out.append(max(0.0, j * SALTO / fs))
    return np.array(out)


@lru_cache(maxsize=16)
def _plantillas(fs, n, nfft, notas):
    """Una columna por nota: sus armónicos con la forma de la ventana."""
    f = np.arange(nfft // 2 + 1) * fs / nfft
    sel = (f > 35) & (f < 3500)
    f = f[sel]
    ancho = fs / n
    A = np.zeros((len(f), len(notas)))
    for k, m in enumerate(notas):
        f0 = 440 * 2 ** ((m - 69) / 12)
        for h in range(1, 21):
            fh = h * f0 * np.sqrt(1 + 6e-5 * h * h)
            if fh > 3500:
                break
            x = np.abs(f - fh) / max(ancho, 0.006 * fh)
            A[:, k] += h ** -0.6 * np.where(x < 2, 0.5 + 0.5 * np.cos(np.pi * x / 2), 0)
    return sel, A / np.linalg.norm(A, axis=0)


def pesos(y, fs, t, aj, espera, ventana, agudo=88):
    """(peso por nota MIDI, parte del espectro explicada)."""
    a = int((t + espera) * fs)
    b = int((t + ventana) * fs)
    x = y[a:b]
    notas = tuple(range(26, agudo + 1))
    if len(x) < (b - a) or np.sqrt(np.mean(x ** 2)) < aj.nivel_min:
        return dict.fromkeys(notas, 0.0), 0.0
    nfft = 16384
    X = np.abs(np.fft.rfft(x * np.hanning(len(x)), nfft))
    sel, A = _plantillas(fs, len(x), nfft, notas)
    X = np.sqrt(X[sel])  # comprime para que un armónico fuerte no lo tape todo
    w, resto = nnls(np.sqrt(A), X)
    # las notas más graves que el instrumento recogen golpes y retumbes: se calculan y se descartan
    return {m: v for m, v in zip(notas, w) if m >= aj.grave}, 1 - (resto / np.linalg.norm(X)) ** 2


def aperiodicidad(y, fs, t, aj, notas):
    """Diferencia normalizada de YIN en el periodo de cada nota: 0 es periódica, 1 no lo es."""
    x = y[int((t + aj.espera) * fs):int((t + aj.ventana) * fs)]
    maxlag = int(fs / 27)
    W = len(x) - maxlag
    if W < maxlag // 2:
        raise ValueError("ventana demasiado corta para la nota más grave")
    n = 2 ** int(np.ceil(np.log2(len(x) + W)))
    cruz = np.fft.irfft(np.conj(np.fft.rfft(x[:W], n)) * np.fft.rfft(x, n), n)[:maxlag + 1]
    e = np.concatenate([[0], np.cumsum(x ** 2)])
    d = e[W] + (e[W:W + maxlag + 1] - e[:maxlag + 1]) - 2 * cruz
    d = np.maximum(d, 0)
    dn = np.ones_like(d)
    dn[1:] = d[1:] * np.arange(1, len(d)) / (np.cumsum(d[1:]) + 1e-12)
    out = {}
    for m in notas:
        tau = fs / (440 * 2 ** ((m - 69) / 12))
        a, b = int(np.floor(tau * 2 ** (-0.45 / 12))), int(np.ceil(tau * 2 ** (0.45 / 12)))
        out[m] = dn[a:b + 1].min() if b < len(dn) else 1.0
    return out


def suena_nota(y, fs, t, aj, m):
    """¿Suena la nota suelta `m`?"""
    ap = aperiodicidad(y, fs, t, aj, (m - 1, m, m + 1, m + 12, m + 19))
    if ap[m] >= aj.ap_dudosa or ap[m] >= min(ap[m - 1], ap[m + 1]):
        return False  # sin tono, o el tono está más cerca del semitono vecino
    if min(ap[m + 12], ap[m + 19]) < ap[m] + aj.margen_octava:
        return False  # también encaja la octava (o la doceava): suena esa, más aguda
    if ap[m] < aj.ap_clara:
        return True
    w, _ = pesos(y, fs, t, aj, aj.espera, aj.ventana)  # otra cuerda sigue sonando: que decida el espectro
    peso = w.get(m, 0)
    return bool(peso > 0 and peso >= aj.peso_nota * max(w.values()))


def suena_acorde(y, fs, t, aj, notas):
    """Para cada nota del acorde, si está presente."""
    w, _ = pesos(y, fs, t, aj, aj.espera_acorde, aj.ventana_acorde)
    tope = max(w.values())
    total = sum(w.values())
    if tope <= 0 or sum(w[m] for m in notas) < aj.dominio * total:
        return [False] * len(notas)
    return [bool(w[m] >= aj.umbral * tope) for m in notas]


def comprobar(y, fs, det, t, aj, notas, tolerancia):
    """(parte de `notas` que suena, instante del ataque) para lo que se espera en `t`."""
    mejor = (0.0, None)
    for o in sorted(det, key=lambda o: abs(o - t)):
        if abs(o - t) > tolerancia:
            break
        p = float(suena_nota(y, fs, o, aj, notas[0])) if len(notas) == 1 else float(np.mean(suena_acorde(y, fs, o, aj, notas)))
        if p > mejor[0]:
            mejor = (p, o)
    return mejor
