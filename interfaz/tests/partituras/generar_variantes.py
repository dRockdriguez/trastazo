"""Genera variantes de los .gp de esta carpeta, sin dependencias: python3 generar_variantes.py

- quinteto.gpx y quinteto-comprimido.gpx: Guitar Pro 6 guarda un XML parecido (score.gpif) en un
  contenedor propio, BCFS, dividido en sectores de 4096 bytes, normalmente comprimido (BCFZ).
- congas.gp: parecidos.gp con el tipo de instrumento de las congas cambiado de batería a congas.
- partitura.mxl: MusicXML comprimido. Es un ZIP como los .gp, pero no es de Guitar Pro.

Los .gpx no los ha escrito Guitar Pro 6: prueban que sabemos abrir el formato, no todas sus variantes.
"""

import struct
import zipfile
from pathlib import Path

SECTOR = 4096
CARPETA = Path(__file__).parent


def crear_zip(archivo: str, entradas: dict[str, bytes]) -> None:
    with zipfile.ZipFile(CARPETA / archivo, "w", zipfile.ZIP_DEFLATED) as destino:
        for nombre, datos in entradas.items():
            # Fecha fija para que el archivo salga siempre igual.
            destino.writestr(zipfile.ZipInfo(nombre), datos, zipfile.ZIP_DEFLATED)


def contenedor_bcfs(xml: bytes) -> bytes:
    trozos = [xml[i : i + SECTOR] for i in range(0, len(xml), SECTOR)]
    # Sector 0: cabecera. Sector 1: ficha del archivo. Del 2 en adelante: su contenido.
    ficha = bytearray(SECTOR)
    struct.pack_into("<i", ficha, 0, 2)
    ficha[4 : 4 + len(b"score.gpif")] = b"score.gpif"
    struct.pack_into("<i", ficha, 140, len(xml))
    struct.pack_into(f"<{len(trozos)}i", ficha, 148, *range(2, 2 + len(trozos)))
    return b"BCFS" + bytes(SECTOR) + bytes(ficha) + b"".join(t.ljust(SECTOR, b"\0") for t in trozos)


def comprimir_bcfz(datos: bytes) -> bytes:
    """Alterna bytes sueltos (bit 0) con copias de algo ya escrito (bit 1), como el formato original."""
    bits: list[str] = []
    vistos: dict[bytes, int] = {}
    i = 0
    while i < len(datos):
        origen = vistos.get(datos[i : i + 6])
        distancia = i - origen if origen is not None else 0
        largo = 0
        if 0 < distancia < 2**15:
            tope = min(distancia, 2**15 - 1, len(datos) - i)
            while largo < tope and datos[origen + largo] == datos[i + largo]:
                largo += 1
        if largo >= 6:
            ancho = max(distancia, largo).bit_length()
            bits += ["1", f"{ancho:04b}", f"{distancia:0{ancho}b}"[::-1], f"{largo:0{ancho}b}"[::-1]]
        else:
            largo = min(3, len(datos) - i)
            bits += ["0", f"{largo:02b}"[::-1], *(f"{b:08b}" for b in datos[i : i + largo])]
        for j in range(i, i + largo):
            vistos[datos[j : j + 6]] = j
        i += largo
    texto = "".join(bits)
    texto += "0" * (-len(texto) % 8)
    return b"BCFZ" + struct.pack("<i", len(datos)) + int(texto, 2).to_bytes(len(texto) // 8, "big")


gpif = zipfile.ZipFile(CARPETA / "quinteto.gp").read("Content/score.gpif")
bcfs = contenedor_bcfs(gpif)
(CARPETA / "quinteto.gpx").write_bytes(bcfs)
(CARPETA / "quinteto-comprimido.gpx").write_bytes(comprimir_bcfz(bcfs))

with zipfile.ZipFile(CARPETA / "parecidos.gp") as original:
    entradas = {nombre: original.read(nombre) for nombre in original.namelist()}
bateria = b"<Type>drumKit</Type>"
assert entradas["Content/score.gpif"].count(bateria) == 1
entradas["Content/score.gpif"] = entradas["Content/score.gpif"].replace(bateria, b"<Type>congas</Type>")
crear_zip("congas.gp", entradas)

crear_zip(
    "partitura.mxl",
    {
        "META-INF/container.xml": b'<container><rootfiles><rootfile full-path="p.xml"/></rootfiles></container>',
        "p.xml": b'<?xml version="1.0"?><score-partwise version="3.0"><part-list><score-part id="P1">'
        b"<part-name>Guitarra</part-name></score-part></part-list><part id=\"P1\"><measure number=\"1\">"
        b"<attributes><divisions>1</divisions></attributes><note><pitch><step>E</step><octave>4</octave></pitch>"
        b"<duration>4</duration></note></measure></part></score-partwise>",
    },
)
