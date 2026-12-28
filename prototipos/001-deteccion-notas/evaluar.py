"""Mide el detector contra las tomas.

  python evaluar.py --sintetico cuerda|muestras [--semillas 5]
  python evaluar.py CARPETA      grabaciones llamadas como la toma: g1-notas.wav...

Además de los aciertos mide las aceptaciones falsas: se repite la comprobación
pidiendo a propósito notas o acordes que NO se han tocado, o repeticiones de una
nota que solo sigue sonando. Sin esto, un detector
que siempre dijera que sí sacaría un 100 %.
"""
import argparse
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
import soundfile as sf

from detector import BAJO, GUITARRA, ataques, suena_acorde, suena_nota
from sintetizar import FS, generar
from tomas import ACORDES, AFINACION, TOMAS

TOLERANCIA = 0.1  # s, la ventana de "Bien" del diseño
ACORDE_OK = 0.7  # parte de las notas que da un acorde por bueno
ERRADAS = (-12, -7, -5, -2, -1, 1, 2, 5, 7, 12)

LIMITES = [  # clave, texto, límite, sentido
    ("nota", "Notas sueltas reconocidas", 0.95, ">="),
    ("acorde", "Acordes de 3 o más notas reconocidos", 0.85, ">="),
    ("nota_falsa", "Notas equivocadas dadas por buenas", 0.05, "<="),
    ("acorde_falso", "Acordes equivocados dados por buenos", 0.10, "<="),
    ("no_repetida", "Notas no repetidas dadas por tocadas", 0.05, "<="),
    ("ruido_falso", "Ruidos dados por nota o acorde", 0.05, "<="),
]


def midi_acorde(nombre):
    return tuple(AFINACION["guitarra"][c] + t for c, t in ACORDES[nombre])


def es_subconjunto(pedido, tocado):
    """Pedir La5 cuando suena La no es un error: todas sus notas están."""
    return np.mean([m in tocado for m in pedido]) >= ACORDE_OK


def alinear(ini, detectados):
    """Desfase constante de la grabación (retardo de la interfaz)."""
    ini = np.asarray(ini)
    if not len(detectados):
        return 0.0
    aciertos = []
    for d in np.arange(-0.2, 0.2, 0.005):
        dist = np.abs(detectados[None] - (ini + d)[:, None]).min(1)
        aciertos.append((np.sum(dist < 0.04), -abs(d), d))
    d = max(aciertos)[2]
    dif = detectados[None] - (ini + d)[:, None]
    cerca = dif[np.arange(len(ini)), np.abs(dif).argmin(1)]
    return d + float(np.median(cerca[np.abs(cerca) < 0.06]))


def medir(toma, y, fs, ini, real, res):
    aj = GUITARRA if toma.instrumento == "guitarra" else BAJO
    det = ataques(y, fs, aj)
    if toma.grupo == "ruido":
        notas = [m + t for m in AFINACION[toma.instrumento].values() for t in range(13)]
        for t in det:
            if t + aj.ventana > len(y) / fs:
                continue
            falsas = [suena_nota(y, fs, t, aj, m) for m in notas]
            if toma.instrumento == "guitarra":
                falsas += [np.mean(suena_acorde(y, fs, t, aj, midi_acorde(a))) >= ACORDE_OK for a in ACORDES]
            res["ruido_falso"] += [bool(f) for f in falsas]
        return
    ini = np.asarray(ini)
    if real:
        d = alinear(ini, det)
        res["desfase", toma.id].append(d)
        ini = ini + d
    libres = list(det)
    for e, t in zip(toma.eventos, ini):
        cand = min(libres, key=lambda o: abs(o - t), default=None)
        ataque = cand is not None and abs(cand - t) <= TOLERANCIA
        if ataque:
            libres.remove(cand)
            res["tiempo"].append(cand - t)
        notas = toma.midi(e)
        if toma.grupo == "acordes":
            p = np.mean(suena_acorde(y, fs, cand, aj, notas)) if ataque else 0.0
            res["acorde"].append(bool(p >= ACORDE_OK))
            res["por_acorde", e.nombre].append(p)
            res["acorde_notas"].append(p)
            for otro in ACORDES:
                pedido = midi_acorde(otro)
                if ataque and not es_subconjunto(pedido, notas):
                    f = bool(np.mean(suena_acorde(y, fs, cand, aj, pedido)) >= ACORDE_OK)
                    res["acorde_falso"].append(f)
                    res["confusion", f"suena {e.nombre}, se pide {otro}"].append(f)
            continue
        ok = ataque and suena_nota(y, fs, cand, aj, notas[0])
        if toma.grupo == "tecnicas":
            res["tecnicas"].append(ok)
            continue
        res["nota"].append(ok)
        if e.dur >= 1:  # a mitad de la nota no hay ningún ataque nuevo
            mitad = t + e.dur * 30 / toma.bpm
            otro = min(det, key=lambda o: abs(o - mitad), default=None)
            res["no_repetida"].append(otro is not None and abs(otro - mitad) <= TOLERANCIA
                                      and suena_nota(y, fs, otro, aj, notas[0]))
        res["por_toma", toma.id].append(ok)
        res["por_cuerda", f"{toma.instrumento} cuerda {e.pos[0][0]}"].append(ok)
        if ataque:
            for k in ERRADAS:
                f = suena_nota(y, fs, cand, aj, notas[0] + k)
                res["nota_falsa"].append(f)
                res["por_error", f"{k:+d} semitonos"].append(f)
    res["ataques_de_mas"].append(len(libres) / len(ini))


def medir_sintetica(args):
    toma, fuente, semilla = args
    res = defaultdict(list)
    y, ini = generar(toma, fuente, semilla)
    medir(toma, y, FS, ini, False, res)
    return res


def informe(res):
    pasa = True
    print(f"{'':42}{'medido':>8}{'límite':>9}")
    for clave, texto, lim, sentido in LIMITES:
        if not res[clave]:
            print(f"{texto:42}{'sin datos':>9}")
            pasa = False
            continue
        v = np.mean(res[clave])
        ok = v >= lim if sentido == ">=" else v <= lim
        pasa &= ok
        print(f"{texto:42}{v:8.1%} {sentido}{lim:4.0%}  {'bien' if ok else 'NO LLEGA'} ({len(res[clave])} casos)")
    if res["tiempo"]:
        t = 1000 * np.array(res["tiempo"])
        print(f"\nInstante del ataque: mediana {np.median(t):+.1f} ms, el 95 % a menos de "
              f"{np.percentile(np.abs(t - np.median(t)), 95):.1f} ms de ella")
    print(f"Retraso hasta decidir: guitarra {GUITARRA.ventana * 1000:.0f} ms, bajo {BAJO.ventana * 1000:.0f} ms")
    if res["tecnicas"]:
        print(f"Técnicas (sin límite): {np.mean(res['tecnicas']):.1%}")
    if res["ataques_de_mas"]:
        print(f"Ataques de más por nota: {np.mean(res['ataques_de_mas']):.1%}")
    for grupo, titulo in (("por_toma", "Por toma"), ("por_cuerda", "Por cuerda"),
                          ("por_acorde", "Notas presentes por acorde"), ("desfase", "Desfase (s)")):
        filas = [(k[1], v) for k, v in res.items() if isinstance(k, tuple) and k[0] == grupo]
        if filas:
            print(f"\n{titulo}: " + ", ".join(f"{n} {np.mean(v):.3f}" for n, v in filas))
    peores = sorted(((np.mean(v), k[1]) for k, v in res.items()
                     if isinstance(k, tuple) and k[0] in ("confusion", "por_error")), reverse=True)
    print("\nErrores más aceptados: " + ", ".join(f"{n} {v:.0%}" for v, n in peores[:8] if v))
    print("\nRESULTADO:", "cumple los límites" if pasa else "no cumple todos los límites")
    return pasa


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("carpeta", nargs="?", type=Path)
    ap.add_argument("--sintetico", choices=("cuerda", "muestras"))
    ap.add_argument("--semillas", type=int, default=5)
    ap.add_argument("--primera", type=int, default=0)
    a = ap.parse_args()
    if bool(a.carpeta) == bool(a.sintetico):
        ap.error("indica una carpeta de grabaciones o --sintetico")
    res = defaultdict(list)
    if a.sintetico:
        trabajos = [(t, a.sintetico, s) for t in TOMAS for s in range(a.primera, a.primera + a.semillas)]
        with ProcessPoolExecutor() as pool:
            for parcial in pool.map(medir_sintetica, trabajos):
                for k, v in parcial.items():
                    res[k] += v
    else:
        for toma in TOMAS:
            f = a.carpeta / f"{toma.id}.wav"
            if not f.exists():
                print(f"falta {f.name}")
                continue
            y, fs = sf.read(f)
            y = y if y.ndim == 1 else y.mean(1)
            if np.abs(y).max() > 0.99:
                print(f"aviso: {f.name} satura")
            medir(toma, y, fs, [toma.segundos(e.pulso) for e in toma.eventos], True, res)
    return 0 if informe(res) else 1


if __name__ == "__main__":
    raise SystemExit(main())
