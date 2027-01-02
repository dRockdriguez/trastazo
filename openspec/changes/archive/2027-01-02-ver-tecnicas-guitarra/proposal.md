## Why

Issue: https://github.com/dRockdriguez/trastazo/issues/80

La partitura dice cómo tocar cada nota, pero la autopista solo muestra cuerda, traste y duración. Además, la app da por fallados bendings bien tocados porque espera el tono del traste sin estirar.

## What Changes

- Con guitarra o bajo, la autopista dibuja bending (con lo que se estira y con flecha si es previo), vibrato, slide, hammer-on, pull-off, tapping, palm mute y armónicos.
- Las notas cortas con bending, vibrato o slide también llevan estela.
- Las notas con bending dejan de contar en los porcentajes y de dar destello. En un acorde cuentan las demás.
- La leyenda explica los símbolos nuevos.

Quedan fuera: comprobar o puntuar las técnicas, que la canción suene con ellas, la palanca, los trinos, el trémolo y la dirección de la púa.

## Capabilities

### New Capabilities

Ninguna.

### Modified Capabilities

- `autopista-notas`: símbolos de las técnicas, estela de las notas cortas con técnica y leyenda.
- `reconocimiento-notas`: las notas con bending no se comprueban ni dan destello.

## Impact

- `ui/src/`: lectura (`note-reader`, `score-reader`), `timeline`, `scene`, un módulo nuevo de formas, `highway`, `stage`, `marks` y `legend`.
- `ui/tests/`: partituras de prueba nuevas en los cinco formatos.
- El motor de audio (`desktop/`), el detector y los datos guardados no cambian. No hay dependencias nuevas en la app.
