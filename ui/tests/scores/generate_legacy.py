"""Genera las partituras de prueba .gp3, .gp4 y .gp5 con PyGuitarPro (LGPL-3.0).

Solo hace falta para volver a crearlas; la app no usa PyGuitarPro:

    uv run --with pyguitarpro==0.11 python generate_legacy.py

Son ejercicios inventados: no contienen canciones.
"""

from pathlib import Path

import guitarpro as gp

BARS = 8
FOLDER = Path(__file__).parent
TRACKS = [
    # nombre, programa MIDI desde 0, canal, cuerdas de aguda a grave
    ("Guitarra solista", 29, 0, [64, 59, 55, 50, 45, 40]),
    ("Bajo", 33, 1, [43, 38, 33, 28]),
    ("Batería", 0, 9, [0, 0, 0, 0, 0, 0]),
    ("Voz", 52, 2, [64, 59, 55, 50, 45, 40]),
    ("Teclado", 4, 3, [64, 59, 55, 50, 45, 40]),
]
# (compás, negra dentro del compás): tempo
CHANGES = {(3, 0): 90, (5, 2): 140}
# La cabecera dice 120 y la primera nota lo cambia; en el compás 4 se vuelve a un tempo ya usado.
TRICKY_CHANGES = {(1, 0): 90, (4, 0): 100, (4, 1): 80, (4, 2): 100}


def create(changes: dict[tuple[int, int], int]) -> gp.Song:
    song = gp.Song(title="Ejercicio de prueba", artist="Trastazo", tempo=120)
    song.measureHeaders = [
        gp.MeasureHeader(number=n + 1, start=960 * (1 + 4 * n)) for n in range(BARS)
    ]
    song.tracks = []
    for number, (name, program, channel, strings) in enumerate(TRACKS, start=1):
        track = gp.Track(song, number=number, name=name)
        track.strings = [gp.GuitarString(i, v) for i, v in enumerate(strings, start=1)]
        track.channel = gp.MidiChannel(channel=channel, effectChannel=channel, instrument=program)
        track.isPercussionTrack = channel == 9
        track.measures = [gp.Measure(track, c) for c in song.measureHeaders]
        for bar in track.measures:
            voice = bar.voices[0]
            for quarter in range(4):
                beat = gp.Beat(voice, status=gp.BeatStatus.normal)
                fret = 36 if channel == 9 else 1
                beat.notes = [gp.Note(beat, value=fret, string=1, type=gp.NoteType.normal)]
                tempo = changes.get((bar.header.number, quarter))
                if number == 1 and tempo:
                    beat.effect.mixTableChange = gp.MixTableChange(tempo=gp.MixTableItem(value=tempo))
                voice.beats.append(beat)
        song.tracks.append(track)
    return song


for extension, version in {"gp3": (3, 0, 0), "gp4": (4, 0, 6), "gp5": (5, 1, 0)}.items():
    gp.write(create(CHANGES), str(FOLDER / f"quintet.{extension}"), version=version)
    gp.write(create(TRICKY_CHANGES), str(FOLDER / f"tricky-tempos.{extension}"), version=version)
