"""Genera las partituras de prueba .gp3, .gp4 y .gp5 con PyGuitarPro (LGPL-3.0).

Solo hace falta para volver a crearlas; la app no usa PyGuitarPro:

    uv run --with pyguitarpro==0.11 python generar_antiguos.py

Son ejercicios inventados: no contienen canciones.
"""

from pathlib import Path

import guitarpro as gp

COMPASES = 8
CARPETA = Path(__file__).parent
PISTAS = [
    # nombre, programa MIDI desde 0, canal, cuerdas de aguda a grave
    ("Guitarra solista", 29, 0, [64, 59, 55, 50, 45, 40]),
    ("Bajo", 33, 1, [43, 38, 33, 28]),
    ("Batería", 0, 9, [0, 0, 0, 0, 0, 0]),
    ("Voz", 52, 2, [64, 59, 55, 50, 45, 40]),
    ("Teclado", 4, 3, [64, 59, 55, 50, 45, 40]),
]
# (compás, negra dentro del compás): tempo
CAMBIOS = {(3, 0): 90, (5, 2): 140}
# La cabecera dice 120 y la primera nota lo cambia; en el compás 4 se vuelve a un tempo ya usado.
CAMBIOS_DIFICILES = {(1, 0): 90, (4, 0): 100, (4, 1): 80, (4, 2): 100}


def crear(cambios: dict[tuple[int, int], int]) -> gp.Song:
    cancion = gp.Song(title="Ejercicio de prueba", artist="Trastazo", tempo=120)
    cancion.measureHeaders = [
        gp.MeasureHeader(number=n + 1, start=960 * (1 + 4 * n)) for n in range(COMPASES)
    ]
    cancion.tracks = []
    for numero, (nombre, programa, canal, cuerdas) in enumerate(PISTAS, start=1):
        pista = gp.Track(cancion, number=numero, name=nombre)
        pista.strings = [gp.GuitarString(i, v) for i, v in enumerate(cuerdas, start=1)]
        pista.channel = gp.MidiChannel(channel=canal, effectChannel=canal, instrument=programa)
        pista.isPercussionTrack = canal == 9
        pista.measures = [gp.Measure(pista, c) for c in cancion.measureHeaders]
        for compas in pista.measures:
            voz = compas.voices[0]
            for negra in range(4):
                pulso = gp.Beat(voz, status=gp.BeatStatus.normal)
                traste = 36 if canal == 9 else 1
                pulso.notes = [gp.Note(pulso, value=traste, string=1, type=gp.NoteType.normal)]
                tempo = cambios.get((compas.header.number, negra))
                if numero == 1 and tempo:
                    pulso.effect.mixTableChange = gp.MixTableChange(tempo=gp.MixTableItem(value=tempo))
                voz.beats.append(pulso)
        cancion.tracks.append(pista)
    return cancion


for extension, version in {"gp3": (3, 0, 0), "gp4": (4, 0, 6), "gp5": (5, 1, 0)}.items():
    gp.write(crear(CAMBIOS), str(CARPETA / f"quinteto.{extension}"), version=version)
    gp.write(crear(CAMBIOS_DIFICILES), str(CARPETA / f"tempos-dificiles.{extension}"), version=version)
