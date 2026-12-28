# Proposal

Issue: https://github.com/dRockdriguez/trastazo/issues/21

## Why

Se puede elegir una pista de batería, pero en lugar de su autopista solo hay un aviso. Quien toca la batería no ve qué golpear ni cuándo.

## What Changes

- **Autopista de batería:** sustituye al aviso. Tiene siete carriles fijos, de izquierda a derecha: charles, crash, caja, tom agudo, tom medio, tom de suelo y ride, cada uno con su color y su nombre.
- **Bombo:** es una barra que cruza toda la carretera, sin carril propio.
- **Formas:** platos redondos; caja y toms rectangulares. El charles abierto es un aro hueco, el cerrado va relleno y el pisado lleva una «P».
- **Carriles en uso:** brillan los que se tocan enseguida y los demás quedan transparentes, como las cuerdas.
- **Sonidos que faltan:** los que no son de una batería normal no se dibujan, y un aviso dice cuáles son.
- **Minimapa:** se ve también con la batería. Saltar, repetir un trozo, la velocidad y la cuenta atrás funcionan igual que con la guitarra.
- **Orden de las cuerdas:** su botón no aparece con la batería.

**Queda fuera:**

- Sonido, conexión de la batería por MIDI y puntuación.
- Cambiar el orden de los carriles o ponerlos para zurdos.
- Distinguir golpes flojos, acentos, golpes en el aro o en la campana del ride.

## Capabilities

### New Capabilities

Ninguna.

### Modified Capabilities

- `autopista-notas`: se añade la autopista de batería y se elimina el aviso de que no existe. Cambian el minimapa y el orden de las cuerdas.
- `reproduccion`: cambiar de pista sin perder el punto incluye pasar a la batería y volver.

## Impact

- `ui/src`: `score-reader.ts`, `note-reader.ts`, `timeline.ts`, `scene.ts`, `minimap.ts`, `playback-panel.ts`, `highway.ts`, `stage.ts` y `style.css`; nuevos `drum-scene.ts` y `drum-stage.ts`.
- Partituras de prueba inventadas con una batería completa, en los cinco formatos.
- Sin dependencias nuevas. No toca audio, detección ni JUCE.
