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

from detector import BAJO, GUITARRA, ataques, comprobar, suena_acorde, suena_nota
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


def alinear(y, fs, toma, ini, det, aj):
    """Desfase constante de la grabación: retardo de la interfaz y costumbre del músico."""
    dif = []
    for e, t in zip(toma.eventos, ini):
        p, o = comprobar(y, fs, det, t, aj, toma.midi(e), 0.25)
        if p >= ACORDE_OK:
            dif.append(o - t)
    return float(np.median(dif)) if dif else 0.0


def medir(toma, y, fs, ini, real, res):
    aj = GUITARRA if toma.instrumento == "guitarra" else BAJO
    det = ataques(y, fs, aj)
    if toma.grupo == "ruido":
        notas = [m + t for m in AFINACION[toma.instrumento].values() for t in range(13)]
        for t in det:
            if t + aj.ventana_acorde > len(y) / fs:
                continue
            falsas = [suena_nota(y, fs, t, aj, m) for m in notas]
            if toma.instrumento == "guitarra":
                falsas += [np.mean(suena_acorde(y, fs, t, aj, midi_acorde(a))) >= ACORDE_OK for a in ACORDES]
            res["ruido_falso"] += [bool(f) for f in falsas]
        return
    ini = np.asarray(ini)
    if real:
        d = alinear(y, fs, toma, ini, det, aj)
        res["desfase", toma.id].append(d)
        ini = ini + d
    for e, t in zip(toma.eventos, ini):
        notas = toma.midi(e)
        p, ataque = comprobar(y, fs, det, t, aj, notas, TOLERANCIA)
        ok = p >= ACORDE_OK
        if ok:
            res["tiempo"].append(ataque - t)
        if toma.grupo == "acordes":
            res["acorde"].append(ok)
            res["por_acorde", e.nombre].append(p)
            for otro in ACORDES:
                pedido = midi_acorde(otro)
                if not es_subconjunto(pedido, notas):
                    f = comprobar(y, fs, det, t, aj, pedido, TOLERANCIA)[0] >= ACORDE_OK
                    res["acorde_falso"].append(f)
                    res["confusion", f"suena {e.nombre}, se pide {otro}"].append(f)
            continue
        if toma.grupo == "tecnicas":
            res["tecnicas"].append(ok)
            continue
        res["nota"].append(ok)
        res["por_toma", toma.id].append(ok)
        res["por_cuerda", f"{toma.instrumento} cuerda {e.pos[0][0]}"].append(ok)
        if e.dur >= 1:  # a mitad de la nota no hay ningún ataque nuevo
            mitad = t + e.dur * 30 / toma.bpm
            res["no_repetida"].append(comprobar(y, fs, det, mitad, aj, notas, TOLERANCIA)[0] > 0)
        for k in ERRADAS:
            f = comprobar(y, fs, det, t, aj, (notas[0] + k,), TOLERANCIA)[0] > 0
            res["nota_falsa"].append(f)
            res["por_error", f"{k:+d} semitonos"].append(f)
    res["ataques_de_mas"].append(len(det) / len(ini) - 1)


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
    print(f"Retraso hasta decidir: guitarra {GUITARRA.ventana * 1000:.0f} ms, acordes {GUITARRA.ventana_acorde * 1000:.0f} ms, bajo {BAJO.ventana * 1000:.0f} ms")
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
            f = next((p for p in sorted(a.carpeta.glob(f"{toma.id}.*")) if p.suffix in (".wav", ".mp3", ".flac")), None)
            if f is None:
                print(f"falta {toma.id}")
                continue
            y, fs = sf.read(f)
            y = y if y.ndim == 1 else y.mean(1)
            if np.abs(y).max() > 0.99:
                print(f"aviso: {f.name} satura")
            medir(toma, y, fs, [toma.segundos(e.pulso) for e in toma.eventos], True, res)
    return 0 if informe(res) else 1


if __name__ == "__main__":
    raise SystemExit(main())
