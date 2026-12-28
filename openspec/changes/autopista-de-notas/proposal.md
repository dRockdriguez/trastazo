# Proposal

## Why

La app ya abre partituras y deja elegir qué pista se toca, pero todavía no enseña qué hay que tocar. La autopista muestra cada nota en su momento y es la base de la práctica y del juego.

## What Changes

- Al elegir una pista de guitarra o bajo, se ven sus notas en una autopista en 3D: vienen desde el fondo y llegan a una línea en el momento de tocarlas.
- Cada cuerda tiene su color y cada nota muestra su traste. Las notas largas dejan una estela que dura lo mismo que la nota.
- Las notas de un acorde llegan juntas y se ven como un grupo.
- Las repeticiones se tocan: si un trozo se repite, sus notas vuelven a pasar.
- Hay botones de reproducir, pausar y volver al principio, y se ve en qué compás se está.
- El usuario decide si la cuerda más grave va abajo o arriba. Al principio va abajo.

**Queda fuera:**

- Sonido, bucles y cambio de velocidad.
- La batería, que tendrá su propia vista. Se puede elegir como hasta ahora, y un texto dice que su vista aún no existe.
- Dibujar técnicas como bends, slides o palm mute.
- Detectar lo que se toca.
- Recordar el orden de las cuerdas al cerrar la app.
- Llevarla a la ventana de JUCE.

## Capabilities

### New Capabilities

- `autopista-notas`: ver las notas de la pista elegida, con su cuerda, traste, duración y momento.
- `reproduccion`: avanzar por la canción, pausar, volver al principio y saber en qué compás se está.

### Modified Capabilities

Ninguna.

## Impact

- `interfaz/src/lector.ts`: la partitura propia incluye además las notas, la duración de los compases y el orden en que se tocan.
- `interfaz/src/pantalla.ts`: aparecen la autopista y sus controles.
- Dependencia nueva: Three.js 0.188.0 (MIT), que necesita WebGL en el navegador.
- No toca audio, detección ni JUCE.
