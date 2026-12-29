# Proposal

Issue: https://github.com/dRockdriguez/trastazo/issues/35

## Why

Desde «Oír la canción» (issue 26), cada pista suena de principio a fin con un solo instrumento. Una guitarra que pasa de limpia a distorsión se oye siempre limpia.

## What Changes

- Cada pista cambia de sonido donde lo marca la partitura.
- La primera nota tras el cambio ya suena con el sonido nuevo. Las que venían sonando terminan con el anterior.
- Al saltar o repetir un trozo, suena el sonido que toca en ese punto.
- Una pista sin cambios suena igual que ahora.

**Queda fuera:**

- Imitar los amplis y pedales de Guitar Pro: la distorsión es la sencilla del banco de sonidos.
- La guitarra del usuario: que ToneGrid cambie solo de limpio a distorsión.

## Capabilities

### New Capabilities

Ninguna.

### Modified Capabilities

- `sonido-cancion`: se añaden los cambios de sonido dentro de una pista. La capacidad nace en `oir-la-cancion`, implementado y sin archivar: hay que archivarlo antes que este.

## Impact

- `ui/src`: la lectura de notas, la línea de tiempo y el envío de la canción.
- `desktop/protocol` y `desktop/src/SoundProtocol`: cada nota de `loadSong` lleva su programa MIDI, que deja de ir en la pista.
- `desktop/src`: `SongSynth`, `BankSynth` y `SongPlayer`.
- Sin dependencias nuevas. No toca la detección ni los datos que se guardan.
