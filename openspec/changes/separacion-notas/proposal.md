# Proposal

Issue: https://github.com/dRockdriguez/trastazo/issues/46

## Why

En canciones rápidas, las notas siguientes se ven muy juntas y cuesta leerlas a tiempo. Además, todas las de los próximos 0,6 segundos se ven igual de intensas y ninguna destaca.

## What Changes

- **Separación:** un control nuevo en el juego, junto a «Velocidad», del 100 al 200 % en pasos de 10. El 100 % es la separación de ahora y la app empieza en el 150 %. Solo cambia el dibujo.
- **Más autopista por delante:** la carretera se alarga un tercio. Una nota aparece 4 s antes al 100 %, 2,7 al 150 % y 2 al 200 %; ahora son 3.
- **Siguiente nota resaltada:** la próxima nota, el acorde entero o todos los golpes del mismo instante llevan un borde blanco y más brillo. Las posteriores se apagan con la distancia.
- Las luces de cuerdas, carriles, huecos y trastes de la mano se encienden con la misma antelación que ahora.
- La leyenda explica el resalte, y la app de escritorio recuerda la separación.

**Queda fuera:**

- Ajustar la separación sola según el tempo o la canción.
- Una separación distinta para cada canción o pista.
- Cambiar la cámara, el tamaño de las notas o los colores de las cuerdas.
- Mostrar la partitura o la tablatura mientras se toca.

## Capabilities

### New Capabilities

Ninguna.

### Modified Capabilities

- `autopista-notas`: separación, antelación, siguiente nota resaltada, intensidad y leyenda. El ejemplo de las rayas de compás pasa a decir con qué separación se cumple.
- `app-escritorio`: la separación se añade a lo que recuerda la app.
- `pantallas`: el control nuevo también se ve sin desplazar la página.

## Impact

- `ui/src`: escenas de cuerdas y batería, su dibujo, controles del juego, leyenda y puente con la app.
- `desktop/protocol` y `desktop/src`: un ajuste más en el estado y en el archivo de ajustes, y una orden nueva.
- Sin dependencias nuevas. No toca el hilo de audio, el reproductor, la detección ni la puntuación.
