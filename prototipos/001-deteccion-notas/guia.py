"""Genera un metrónomo por toma y la guía para grabarlas: python guia.py SALIDA"""
import sys
from pathlib import Path

import numpy as np
import soundfile as sf

from tomas import AFINACION, CUENTA_ATRAS, TOMAS

FS = 48000
NOMBRES = {"guitarra": {6: "E", 5: "A", 4: "D", 3: "G", 2: "B", 1: "e"},
           "bajo": {4: "E", 3: "A", 2: "D", 1: "G"}}


def metronomo(toma):
    y = np.zeros(int(toma.duracion * FS))
    pulsos = int((toma.duracion - 2) * toma.bpm / 60 + 0.5)
    t = np.arange(int(0.04 * FS)) / FS
    for p in range(pulsos):
        f = 1000 if p < CUENTA_ATRAS else (1600 if (p - CUENTA_ATRAS) % 4 == 0 else 1250)
        i = int(p * 60 / toma.bpm * FS)
        y[i:i + len(t)] += 0.5 * np.sin(2 * np.pi * f * t) * np.exp(-t / 0.01)
    return y


def tablatura(toma, por_linea=16):
    nombres = NOMBRES[toma.instrumento]
    bloques = []
    for i in range(0, len(toma.eventos), por_linea):
        grupo = toma.eventos[i:i + por_linea]
        lineas = []
        for c in sorted(AFINACION[toma.instrumento]):
            celdas = [str(dict(e.pos).get(c, "")).ljust(3, "-") for e in grupo]
            lineas.append(f"{nombres[c]}|-{''.join(celdas)}|")
        bloques.append("\n".join(lineas))
    return "\n\n".join(bloques)


def guia():
    out = []
    for t in TOMAS:
        out += [f"## {t.id}: {t.titulo} ({t.instrumento}, {t.bpm} bpm, {t.duracion:.0f} s)", "", t.instrucciones, ""]
        if t.eventos:
            out += ["```", tablatura(t), "```", ""]
    return "\n".join(out)


if __name__ == "__main__":
    salida = Path(sys.argv[1])
    salida.mkdir(parents=True, exist_ok=True)
    for toma in TOMAS:
        sf.write(salida / f"clic-{toma.id}.wav", metronomo(toma), FS, subtype="PCM_16")
    (salida / "tablaturas.md").write_text(guia(), encoding="utf-8")
