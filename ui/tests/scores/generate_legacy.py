"""Genera las partituras de prueba .gp3, .gp4 y .gp5 con PyGuitarPro (LGPL-3.0).

Solo hace falta para volver a crearlas; la app no usa PyGuitarPro:

    uv run --with pyguitarpro==0.11 python generate_legacy.py

Son ejercicios inventados: no contienen canciones.
"""

from __future__ import annotations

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


# Números MIDI de todas las piezas, tres compases de corcheas. Los mismos que DRUM_KIT de generate.mjs.
PIECES = [35, 36, 37, 38, 40, 42, 44, 46, 50, 48, 47, 45, 43, 41, 49, 57, 52, 55, 51, 53, 59]


def create_drum_kit() -> gp.Song:
    """Un compás de charles, bombo y caja, y después cada pieza en una corchea."""
    song = gp.Song(title="Batería completa", artist="Trastazo", tempo=120)
    song.measureHeaders = [gp.MeasureHeader(number=n + 1, start=960 * (1 + 4 * n)) for n in range(4)]
    track = gp.Track(song, number=1, name="Batería")
    track.strings = [gp.GuitarString(i, 0) for i in range(1, 7)]
    track.channel = gp.MidiChannel(channel=9, effectChannel=9, instrument=0)
    track.isPercussionTrack = True
    track.measures = [gp.Measure(track, c) for c in song.measureHeaders]
    song.tracks = [track]

    rhythm = [[42, 35], [42], [42, 38], [42]] * 2
    eighths = rhythm + [[sound] for sound in PIECES] + [[]] * 3
    for index, sounds in enumerate(eighths):
        voice = track.measures[index // 8].voices[0]
        beat = gp.Beat(voice, status=gp.BeatStatus.normal if sounds else gp.BeatStatus.rest)
        beat.duration = gp.Duration(value=8)
        beat.notes = [
            gp.Note(beat, value=sound, string=string, type=gp.NoteType.normal)
            for string, sound in enumerate(sounds, start=1)
        ]
        voice.beats.append(beat)
    return song


def create_orphan_ties() -> gp.Song:
    """Un compás de batería en negras: caja, ligada sin origen en otra cuerda, caja y silencio."""
    song = gp.Song(title="Ligadas sin origen", artist="Trastazo", tempo=120)
    track = gp.Track(song, number=1, name="Batería")
    track.strings = [gp.GuitarString(i, 0) for i in range(1, 7)]
    track.channel = gp.MidiChannel(channel=9, effectChannel=9, instrument=0)
    track.isPercussionTrack = True
    track.measures = [gp.Measure(track, header) for header in song.measureHeaders]
    song.tracks = [track]
    voice = track.measures[0].voices[0]
    for string, note_type in [(1, gp.NoteType.normal), (2, gp.NoteType.tie), (1, gp.NoteType.normal)]:
        beat = gp.Beat(voice, status=gp.BeatStatus.normal)
        beat.notes = [gp.Note(beat, value=38, string=string, type=note_type)]
        voice.beats.append(beat)
    voice.beats.append(gp.Beat(voice, status=gp.BeatStatus.rest))
    return song


# (compás, negra dentro del compás): programa
SOUND_CHANGES = {(1, 2): 30, (2, 0): 27, (3, 0): 30}


def create_sound_changes() -> gp.Song:
    """Cuatro compases de guitarra en negras, con los cambios de instrumento en la tabla de mezcla."""
    song = gp.Song(title="Cambios de sonido", artist="Trastazo", tempo=120)
    song.measureHeaders = [gp.MeasureHeader(number=n + 1, start=960 * (1 + 4 * n)) for n in range(4)]
    track = gp.Track(song, number=1, name="Guitarra")
    track.strings = [gp.GuitarString(i, v) for i, v in enumerate([64, 59, 55, 50, 45, 40], start=1)]
    track.channel = gp.MidiChannel(channel=0, effectChannel=0, instrument=27)
    track.measures = [gp.Measure(track, header) for header in song.measureHeaders]
    song.tracks = [track]
    for bar in track.measures:
        voice = bar.voices[0]
        for quarter in range(4):
            beat = gp.Beat(voice, status=gp.BeatStatus.normal)
            beat.notes = [gp.Note(beat, value=1, string=1, type=gp.NoteType.normal)]
            program = SOUND_CHANGES.get((bar.header.number, quarter))
            if program is not None:
                beat.effect.mixTableChange = gp.MixTableChange(instrument=gp.MixTableItem(value=program))
            voice.beats.append(beat)
    return song


def fx(**effects):
    """Las técnicas de una nota."""
    return gp.NoteEffect(**effects)


def bend(*points: tuple[int, int]) -> gp.NoteEffect:
    """Puntos (posición de 0 a 12, cuartos de tono)."""
    kind = gp.BendType.prebendRelease if points[0][1] else gp.BendType.bend
    value = max(value for _, value in points)
    return fx(bend=gp.BendEffect(type=kind, value=value, points=[gp.BendPoint(p, v) for p, v in points]))


def note(fret: int, string: int = 3, effect: gp.NoteEffect | None = None, tie: bool = False):
    return (fret, string, effect or fx(), tie)


def tie(fret: int, string: int = 3, effect: gp.NoteEffect | None = None):
    return note(fret, string, effect, tie=True)


def beat(*notes, value: int = 4, **effects):
    return (value, list(notes), effects)


REST = beat()
WHOLE_REST = [beat(value=1)]


def slide(kind: str) -> gp.NoteEffect:
    return fx(slides=[getattr(gp.SlideType, kind)])


BEND_AND_RELEASE = ((0, 0), (6, 4), (12, 0))
HOLD_UP = ((0, 0), (12, 4))
UP = fx(vibrato=True)
TAPPING = {"slapEffect": gp.SlapEffect.tapping}

# Las mismas pistas, en el mismo orden, que ARTICULATIONS de generate.mjs. Lo que estos formatos no pueden guardar
# (vibrato amplio, ligado con la mano izquierda y pick slides) queda como vibrato normal o sin nada.
ARTICULATIONS = [
    ("Bending", [WHOLE_REST, [beat(note(5, effect=bend(*BEND_AND_RELEASE))), beat(note(7))]]),
    ("Previo", [[beat(note(5, effect=bend((0, 4), (12, 0))))]]),
    (
        "Bending ligado",
        [
            [],
            [beat(note(5, effect=bend(*HOLD_UP))), beat(tie(5))],
            [beat(note(5, effect=bend(*HOLD_UP))), beat(tie(5, effect=bend((0, 4), (12, 0))))],
        ],
    ),
    ("Bending al final", [[beat(note(5)), beat(tie(5, effect=bend(*HOLD_UP)))]]),
    (
        "Vibrato",
        [
            [beat(note(5, effect=UP)), beat(note(7, effect=UP))],
            [beat(note(5)), beat(tie(5, effect=UP))],
            [beat(note(5, effect=UP)), beat(tie(5))],
            [beat(note(5, effect=UP)), beat(tie(5, effect=UP))],
            [beat(note(5, effect=UP))],
            [beat(note(7), vibrato=True)],
        ],
    ),
    (
        "Slide",
        [
            [
                beat(note(5, effect=slide("legatoSlideTo"))),
                beat(note(8)),
                beat(note(5, effect=slide("shiftSlideTo"))),
                beat(note(8)),
            ],
            [beat(note(5)), beat(tie(5, effect=slide("legatoSlideTo"))), beat(note(9))],
        ],
    ),
    (
        "Slide suelto",
        [
            [beat(note(5, effect=slide(kind))) for kind in ["intoFromBelow", "intoFromAbove", "outUpwards", "outDownwards"]],
            [beat(note(5)), beat(note(5))],
            [REST, REST, REST, beat(note(5, effect=slide("legatoSlideTo")))],
        ],
    ),
    (
        "Letras",
        [
            [beat(note(5, effect=fx(hammer=True))), beat(note(7, effect=fx(hammer=True))), beat(note(5))],
            [beat(note(12), **TAPPING), beat(note(7)), beat(note(5, effect=slide("legatoSlideTo"))), beat(note(8))],
        ],
    ),
    (
        "Palm mute y armónicos",
        [
            [
                beat(note(5, 6, fx(palmMute=True))),
                beat(note(12, 1, fx(harmonic=gp.NaturalHarmonic()))),
                beat(note(5, 6, fx(harmonic=gp.ArtificialHarmonic(gp.PitchClass(9), gp.Octave.ottava)))),
                beat(note(5, 6)),
            ]
        ],
    ),
    (
        "Combinadas",
        [
            [
                beat(note(5, effect=gp.NoteEffect(bend=bend(*HOLD_UP).bend, vibrato=True, palmMute=True))),
                beat(note(7, 3, bend(*HOLD_UP)), note(7, 4, UP), note(5, 5)),
                beat(note(12, 2), note(12, 3), **TAPPING),
            ]
        ],
    ),
    (
        "Tiempos",
        [
            [],
            [beat(note(5, effect=bend(*BEND_AND_RELEASE)))],
            [beat(note(5)), beat(tie(5, effect=UP))],
            [beat(note(5)), beat(tie(5, effect=slide("legatoSlideTo"))), beat(note(8))],
        ],
    ),
    (
        "Comprobación",
        [
            [
                beat(note(5, effect=bend(*HOLD_UP))),
                beat(note(5, 4)),
                beat(note(3, 6, bend(*HOLD_UP)), note(5, 5), note(7, 4)),
            ]
        ],
    ),
]


def create_articulations() -> gp.Song:
    """Las técnicas que dibuja la autopista, una pista por cosa."""
    bars = max(len(content) for _, content in ARTICULATIONS)
    song = gp.Song(title="Articulaciones", artist="Trastazo", tempo=120)
    song.measureHeaders = [gp.MeasureHeader(number=n + 1, start=960 * (1 + 4 * n)) for n in range(bars)]
    song.tracks = []
    for number, (name, content) in enumerate(ARTICULATIONS, start=1):
        track = gp.Track(song, number=number, name=name)
        track.strings = [gp.GuitarString(i, v) for i, v in enumerate([64, 59, 55, 50, 45, 40], start=1)]
        channel = number - 1 if number < 10 else number  # El canal 9 es de percusión.
        track.channel = gp.MidiChannel(channel=channel, effectChannel=channel, instrument=29)
        track.measures = [gp.Measure(track, header) for header in song.measureHeaders]
        for index, bar in enumerate(track.measures):
            beats = list(content[index]) if index < len(content) else []
            if not beats:
                beats = list(WHOLE_REST)
            else:
                beats += [REST] * (4 - sum(4 // value for value, _, _ in beats))
            voice = bar.voices[0]
            for value, notes, effects in beats:
                current = gp.Beat(voice, status=gp.BeatStatus.normal if notes else gp.BeatStatus.rest)
                current.duration = gp.Duration(value=value)
                current.effect = gp.BeatEffect(**effects)
                current.notes = [
                    gp.Note(
                        current,
                        value=fret,
                        string=string,
                        effect=effect,
                        type=gp.NoteType.tie if tied else gp.NoteType.normal,
                    )
                    for fret, string, effect, tied in notes
                ]
                voice.beats.append(current)
        song.tracks.append(track)
    return song


for extension, version in {"gp3": (3, 0, 0), "gp4": (4, 0, 6), "gp5": (5, 1, 0)}.items():
    gp.write(create(CHANGES), str(FOLDER / f"quintet.{extension}"), version=version)
    gp.write(create(TRICKY_CHANGES), str(FOLDER / f"tricky-tempos.{extension}"), version=version)
    gp.write(create_drum_kit(), str(FOLDER / f"drum-kit.{extension}"), version=version)
    gp.write(create_orphan_ties(), str(FOLDER / f"orphan-ties.{extension}"), version=version)
    gp.write(create_sound_changes(), str(FOLDER / f"sound-changes.{extension}"), version=version)
    gp.write(create_articulations(), str(FOLDER / f"articulations.{extension}"), version=version)
