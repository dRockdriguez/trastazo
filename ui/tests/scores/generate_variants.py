"""Genera variantes de los .gp de esta carpeta, sin dependencias: python3 generate_variants.py

- quintet.gpx y quintet-compressed.gpx: Guitar Pro 6 guarda un XML parecido (score.gpif) en un
  contenedor propio, BCFS, dividido en sectores de 4096 bytes, normalmente comprimido (BCFZ).
- drum-kit.gpx y articulations.gpx: lo mismo con drum-kit.gp y articulations.gp, sin comprimir.
- congas.gp: similar-instruments.gp con el tipo de instrumento de las congas cambiado de batería a congas.
- score.mxl: MusicXML comprimido. Es un ZIP como los .gp, pero no es de Guitar Pro.

Los .gpx no los ha escrito Guitar Pro 6: prueban que sabemos abrir el formato, no todas sus variantes.
"""

import struct
import zipfile
from pathlib import Path

SECTOR = 4096
FOLDER = Path(__file__).parent


def create_zip(file: str, entries: dict[str, bytes]) -> None:
    with zipfile.ZipFile(FOLDER / file, "w", zipfile.ZIP_DEFLATED) as target:
        for name, data in entries.items():
            # Fecha fija para que el archivo salga siempre igual.
            target.writestr(zipfile.ZipInfo(name), data, zipfile.ZIP_DEFLATED)


def bcfs_container(xml: bytes) -> bytes:
    chunks = [xml[i : i + SECTOR] for i in range(0, len(xml), SECTOR)]
    # Sector 0: cabecera. Sector 1: ficha del archivo. Del 2 en adelante: su contenido.
    record = bytearray(SECTOR)
    struct.pack_into("<i", record, 0, 2)
    record[4 : 4 + len(b"score.gpif")] = b"score.gpif"
    struct.pack_into("<i", record, 140, len(xml))
    struct.pack_into(f"<{len(chunks)}i", record, 148, *range(2, 2 + len(chunks)))
    return b"BCFS" + bytes(SECTOR) + bytes(record) + b"".join(t.ljust(SECTOR, b"\0") for t in chunks)


def compress_bcfz(data: bytes) -> bytes:
    """Alterna bytes sueltos (bit 0) con copias de algo ya escrito (bit 1), como el formato original."""
    bits: list[str] = []
    seen: dict[bytes, int] = {}
    i = 0
    while i < len(data):
        source = seen.get(data[i : i + 6])
        distance = i - source if source is not None else 0
        length = 0
        if 0 < distance < 2**15:
            limit = min(distance, 2**15 - 1, len(data) - i)
            while length < limit and data[source + length] == data[i + length]:
                length += 1
        if length >= 6:
            width = max(distance, length).bit_length()
            bits += ["1", f"{width:04b}", f"{distance:0{width}b}"[::-1], f"{length:0{width}b}"[::-1]]
        else:
            length = min(3, len(data) - i)
            bits += ["0", f"{length:02b}"[::-1], *(f"{b:08b}" for b in data[i : i + length])]
        for j in range(i, i + length):
            seen[data[j : j + 6]] = j
        i += length
    text = "".join(bits)
    text += "0" * (-len(text) % 8)
    return b"BCFZ" + struct.pack("<i", len(data)) + int(text, 2).to_bytes(len(text) // 8, "big")


gpif = zipfile.ZipFile(FOLDER / "quintet.gp").read("Content/score.gpif")
bcfs = bcfs_container(gpif)
(FOLDER / "quintet.gpx").write_bytes(bcfs)
(FOLDER / "quintet-compressed.gpx").write_bytes(compress_bcfz(bcfs))

drum_kit = zipfile.ZipFile(FOLDER / "drum-kit.gp").read("Content/score.gpif")
(FOLDER / "drum-kit.gpx").write_bytes(bcfs_container(drum_kit))

articulations = zipfile.ZipFile(FOLDER / "articulations.gp").read("Content/score.gpif")
(FOLDER / "articulations.gpx").write_bytes(bcfs_container(articulations))

with zipfile.ZipFile(FOLDER / "similar-instruments.gp") as original:
    entries = {name: original.read(name) for name in original.namelist()}
drums = b"<Type>drumKit</Type>"
assert entries["Content/score.gpif"].count(drums) == 1
entries["Content/score.gpif"] = entries["Content/score.gpif"].replace(drums, b"<Type>congas</Type>")
create_zip("congas.gp", entries)

create_zip(
    "score.mxl",
    {
        "META-INF/container.xml": b'<container><rootfiles><rootfile full-path="p.xml"/></rootfiles></container>',
        "p.xml": b'<?xml version="1.0"?><score-partwise version="3.0"><part-list><score-part id="P1">'
        b"<part-name>Guitarra</part-name></score-part></part-list><part id=\"P1\"><measure number=\"1\">"
        b"<attributes><divisions>1</divisions></attributes><note><pitch><step>E</step><octave>4</octave></pitch>"
        b"<duration>4</duration></note></measure></part></score-partwise>",
    },
)
