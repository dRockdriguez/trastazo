"""Genera quinteto.gpx a partir de quinteto.gp, sin dependencias.

    python3 generar_gpx.py

Guitar Pro 6 guarda el mismo XML (score.gpif) dentro de un contenedor propio, BCFS, dividido
en sectores de 4096 bytes. Aquí se crea ese contenedor sin comprimir. No es un archivo escrito
por Guitar Pro 6: prueba que sabemos abrir el formato, no todas sus variantes.
"""

import struct
import zipfile
from pathlib import Path

SECTOR = 4096
CARPETA = Path(__file__).parent

xml = zipfile.ZipFile(CARPETA / "quinteto.gp").read("Content/score.gpif")
trozos = [xml[i : i + SECTOR] for i in range(0, len(xml), SECTOR)]

# Sector 0: cabecera. Sector 1: ficha del archivo. Del 2 en adelante: su contenido.
ficha = bytearray(SECTOR)
struct.pack_into("<i", ficha, 0, 2)
ficha[4 : 4 + len(b"score.gpif")] = b"score.gpif"
struct.pack_into("<i", ficha, 140, len(xml))
struct.pack_into(f"<{len(trozos)}i", ficha, 148, *range(2, 2 + len(trozos)))

datos = bytes(SECTOR) + bytes(ficha) + b"".join(t.ljust(SECTOR, b"\0") for t in trozos)
(CARPETA / "quinteto.gpx").write_bytes(b"BCFS" + datos)
