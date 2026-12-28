# Proposal

## Why

La canción solo se puede tocar entera y a su velocidad. Para aprender un pasaje difícil hay que ir a él, repetirlo, tocarlo más despacio y tener tiempo de prepararse.

## What Changes

- **Saltar:** al pulsar en el minimapa, la canción va al principio de ese compás. Si estaba sonando, sigue desde ahí.
- **Repetir un trozo:** al arrastrar sobre el minimapa se marca de qué compás a qué compás. Al llegar al final, la canción vuelve al principio del trozo hasta que se quite.
- **Velocidad:** del 50 al 100 %, en pasos de 5, sin perder el punto de la canción.
- **Cuenta atrás:** un compás con los pulsos en pantalla antes de empezar y en cada vuelta del trozo. Está activada al principio y se puede quitar.

**Queda fuera:**

- El sonido. El acompañamiento y el metrónomo irán en otra spec.
- Marcar el trozo con el teclado. Las flechas solo saltan de compás.
- Usar el minimapa con la batería elegida: sigue sin verse.
- Recordar el trozo, la velocidad o la cuenta atrás al cerrar la app.

## Capabilities

### New Capabilities

Ninguna.

### Modified Capabilities

- `reproduccion`: se añaden saltar, repetir un trozo, velocidad y cuenta atrás. Cambian reproducir y pausar, volver al principio y pararse al final.
- `autopista-notas`: el minimapa deja de ser solo informativo.

## Impact

- `interfaz/src`: `lector.ts`, `linea-de-tiempo.ts`, `reproductor.ts`, `minimapa.ts`, `panel-de-reproduccion.ts` y `estilo.css`.
- Los tests de pantalla que reproducen tienen que contar con la cuenta atrás, que ahora está activada al principio.
- Sin dependencias nuevas. No toca audio, detección ni JUCE.
