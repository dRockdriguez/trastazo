"""Las tomas que hay que grabar. Es la única definición: de aquí salen los
metrónomos, la guía, las versiones sintéticas y la evaluación.

Una posición es (cuerda, traste); la cuerda 1 es la más aguda.
"""
from dataclasses import dataclass, field

AFINACION = {
    "guitarra": {6: 40, 5: 45, 4: 50, 3: 55, 2: 59, 1: 64},
    "bajo": {4: 28, 3: 33, 2: 38, 1: 43},
}
TRASTES = (0, 3, 5, 7, 12)
CUENTA_ATRAS = 4  # pulsos


@dataclass(frozen=True)
class Evento:
    pulso: float  # contado desde el final de la cuenta atrás
    dur: float  # en pulsos
    pos: tuple
    nombre: str = ""


@dataclass(frozen=True)
class Toma:
    id: str
    titulo: str
    instrumento: str
    bpm: int
    instrucciones: str
    eventos: tuple = field(default=())
    pulsos: int = 0
    grupo: str = "notas"  # notas | acordes | tecnicas | ruido

    def segundos(self, pulso):
        return (CUENTA_ATRAS + pulso) * 60 / self.bpm

    @property
    def duracion(self):
        fin = max((e.pulso + e.dur for e in self.eventos), default=0)
        return self.segundos(max(fin, self.pulsos)) + 2

    def midi(self, evento):
        return tuple(AFINACION[self.instrumento][c] + t for c, t in evento.pos)


def _seguidas(posiciones, dur, inicio=0.0):
    return tuple(Evento(inicio + i * dur, dur, (p,)) for i, p in enumerate(posiciones))


def _todas(instrumento):
    cuerdas = sorted(AFINACION[instrumento], reverse=True)
    return _seguidas([(c, t) for c in cuerdas for t in TRASTES], 1)


ACORDES = {
    "Mi": ((6, 0), (5, 2), (4, 2), (3, 1), (2, 0), (1, 0)),
    "La": ((5, 0), (4, 2), (3, 2), (2, 2), (1, 0)),
    "Re": ((4, 0), (3, 2), (2, 3), (1, 2)),
    "Sol": ((6, 3), (5, 2), (4, 0), (3, 0), (2, 0), (1, 3)),
    "Do": ((5, 3), (4, 2), (3, 0), (2, 1), (1, 0)),
    "Lam": ((5, 0), (4, 2), (3, 2), (2, 1), (1, 0)),
    "Mim": ((6, 0), (5, 2), (4, 2), (3, 0), (2, 0), (1, 0)),
    "Rem": ((4, 0), (3, 2), (2, 3), (1, 1)),
    "Fa con cejilla": ((6, 1), (5, 3), (4, 3), (3, 2), (2, 1), (1, 1)),
    "Mi5": ((6, 0), (5, 2), (4, 2)),
    "La5": ((5, 0), (4, 2), (3, 2)),
}


def _acordes():
    """La serie completa dos veces, un rasgueo por acorde: así la grabó David."""
    serie = list(ACORDES.items()) * 2
    return tuple(Evento(2 * i, 2, pos, nombre) for i, (nombre, pos) in enumerate(serie))


_PENTA = [(c, t) for c, ts in ((6, (5, 8)), (5, (5, 7)), (4, (5, 7)), (3, (5, 7)), (2, (5, 8)), (1, (5, 8))) for t in ts]
_BAJO = [(3, 0), (3, 0), (2, 2), (2, 2), (3, 3), (3, 3), (2, 0), (2, 0),
         (4, 0), (4, 3), (3, 0), (3, 2), (2, 0), (2, 2), (1, 0), (1, 2)]

TOMAS = (
    Toma("g1-notas", "Notas sueltas", "guitarra", 80,
         "Una nota por clic. Trastes 0, 3, 5, 7 y 12 de cada cuerda, de la 6.ª a la 1.ª.",
         _todas("guitarra")),
    Toma("g2-rapida", "Notas rápidas", "guitarra", 100,
         "Dos notas por clic. Pentatónica de La menor en el traste 5: subir, bajar, y repetirlo. "
         "Después, 8 veces la 6.ª cuerda en el traste 5.",
         _seguidas((_PENTA + _PENTA[::-1]) * 2 + [(6, 5)] * 8, 0.5)),
    Toma("g3-acordes", "Acordes", "guitarra", 80,
         "Un rasgueo hacia abajo cada dos clics, uno por acorde, dejándolos sonar. La serie completa "
         "dos veces: " + ", ".join(ACORDES) + ".", _acordes(), grupo="acordes"),
    Toma("g4-tecnicas", "Técnicas", "guitarra", 100,
         "Dos notas por clic. 8 notas de la 6.ª al aire con palm mute. Luego, en la 3.ª cuerda, "
         "5-7-5-7-5-7-5-7 picando solo la primera (ligados). Luego, en la 2.ª, 5-7-5-7-5-7-5-7 "
         "con slide, picando cada 5.",
         _seguidas([(6, 0)] * 8 + [(3, 5), (3, 7)] * 4 + [(2, 5), (2, 7)] * 4, 0.5), grupo="tecnicas"),
    Toma("g5-ruido", "Ruido, sin ninguna nota", "guitarra", 80,
         "8 clics sin tocar; 8 rozando las cuerdas y cambiando de posición; 8 rasgueando con las "
         "cuerdas apagadas. No debe sonar ninguna nota.", pulsos=24, grupo="ruido"),
    Toma("b1-notas", "Notas sueltas", "bajo", 80,
         "Una nota por clic. Trastes 0, 3, 5, 7 y 12 de cada cuerda, de la 4.ª a la 1.ª.",
         _todas("bajo")),
    Toma("b2-rapida", "Notas rápidas", "bajo", 100,
         "Dos notas por clic, según la tablatura, cuatro veces seguidas.",
         _seguidas(_BAJO * 4, 0.5)),
    Toma("b3-ruido", "Ruido, sin ninguna nota", "bajo", 80,
         "Lo mismo que en la toma de ruido de guitarra.", pulsos=24, grupo="ruido"),
)
POR_ID = {t.id: t for t in TOMAS}
