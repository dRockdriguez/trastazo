## Context

El recorrido actual es `note-reader.readNotes` → `Note` → `timeline.events` → `NoteEvent` → `createScene().at()` → `VisibleNote` → `highway.drawStringView`. La estela es una caja recta de 0,3 o más segundos. `marks.checkedGroups` decide qué se manda a comprobar y `scene.squaresAt` qué cuadrados destellan. `highway.ts` no se puede probar en jsdom: solo pinta. Boceto: `docs/bocetos/tecnicas-guitarra.png` (PR #81).

### Lo que da alphaTab 1.10.0

Comprobado con alphaTex y la exportación e importación de `.gp`; lo de `.gp3` a `.gp5`, leyendo su importador.

| Técnica | Dato |
| --- | --- |
| Bending | `note.bendPoints`: `offset` de 0 a 60 sobre la duración de esa nota; `value` en cuartos de tono (4 = 1 tono). Previo: primer valor mayor que 0 en la nota que ataca. `note.realValue` no incluye el estirado |
| Ligadas | Los puntos están en cada nota de la cadena `tieDestination`; una sin puntos mantiene el último valor |
| Vibrato | `note.vibrato` (1 normal, 2 amplio). `beat.vibrato` es el de la palanca: fuera. En `.gp3`, el vibrato de dedo llega como `note.vibrato` |
| Slide | `note.slideOutType`: 1 y 2 con `note.slideTarget`; 3 y 6 salen hacia arriba, 4 y 5 hacia abajo. `note.slideInType`: 1 desde abajo, 2 desde arriba. En una cadena ligada puede estar en la última |
| Hammer / pull | `note.isHammerPullDestination` y `note.hammerPullOrigin.fret` |
| Tapping | `beat.tap` (mano derecha, del acorde entero también en `.gp`) y `note.isLeftHandTapped` |
| Palm mute | `note.isPalmMute` (`.gp3` no lo guarda) |
| Armónicos | `note.harmonicType` distinto de 0 |

`whammyBarPoints` es la palanca y no se lee.

## Goals / Non-Goals

**Goals:** leer las técnicas, llevarlas hasta la escena en datos puros y probados, pintarlas sin bajar de 59 imágenes por segundo y sacar el bending de la comprobación.

**Non-Goals:** tocar `desktop/`, el detector, el sonido de la canción o los datos guardados; mover la cámara o los cuadrados mientras se estira o se desliza.

## Decisions

### Datos

El campo `techniques` es opcional y solo existe si la nota lleva alguna, para que las demás queden como ahora.

```ts
// note-reader.ts → score-reader.ts: tiempos en negras desde el inicio de la nota
export interface Techniques<Time = number> {
  bend?: { at: Time; value: number }[];               // cuartos de tono; no está si todo es 0
  vibrato?: { from: Time; to: Time; wide: boolean }[];
  slideTo?: { fret: number; from: Time; at: Time };   // desde la nota o ligada que lleva el slide hasta el inicio del destino
  slideIn?: 'below' | 'above';
  slideOut?: 'up' | 'down';                           // solo sin destino
  touch?: 'H' | 'P' | 'T';
  palmMute?: true;
  harmonic?: true;
}
```

`Note.techniques?: Techniques` en negras; `NoteEvent.techniques?: Techniques` en segundos desde `start`, convertido en `timeline` punto a punto con `secondsAt(position + at) - start`, así vale con cambios de tempo y repeticiones.

- Se recorre la cadena de ligadas: cada tramo aporta sus puntos en su posición; uno sin puntos repite el último valor hasta su final. La cuerda se mantiene como estaba hasta el primer punto del tramo siguiente: si ese punto es otra altura, quedan dos puntos en el mismo instante, que son un salto.
- La estela de un slide con destino sigue en su traste hasta que empieza la nota ligada que lo lleva (`slideTo.from`) y de ahí va al destino.
- El destino de un slide se calcula en orden escrito, como ya hacen las ligadas: en el borde de una repetición o salto apunta a la nota escrita a continuación.
- Un slide de tipo 1 o 2 sin `slideTarget` se trata como salida hacia abajo (es lo que hace alphaTab).
- Letra: `T` si hay `beat.tap`; si no, `P` o `H` según el traste de origen sea mayor o no; si no, `T` con `isLeftHandTapped`. El destino de un slide ligado no lleva letra.
- La regla `unpicked` no cambia, así que una nota con `beat.tap` se sigue comprobando como ahora.

### Escena y formas

- `scene.VisibleNote` gana `techniques?`, `elapsed` (segundos desde el inicio; negativo antes de llegar) y `long` (la de más de 0,3 s). `tail` es mayor que 0 también en las cortas con bending, vibrato o slide.
- `handZone` usa `long` para decidir si una nota ya tocada se mantiene, para no cambiar la zona de la mano con las notas cortas que ahora llevan estela.
- `squaresAt` deja fuera las notas con bending. Las muertas y las no picadas siguen como ahora.
- `checkedGroups` salta las notas con bending. Un acorde sin ninguna otra no genera grupo. No cambia el protocolo ni el motor.
- Módulo nuevo `ui/src/technique-shapes.ts`, sin Three.js:
  - `tailPoints(note, openX, until)`: puntos `{ time, x, rise }` del trozo de estela que queda, hasta donde acaba la carretera. `x` en coordenadas del mástil (`openX` es donde va una cuerda al aire); `rise` en unidades de la escena. Bending: subida suavizada entre los puntos de la partitura, que se alcanzan en su instante; en un salto hay dos puntos en el mismo instante. Vibrato: onda de 0,15 s de periodo medida desde el inicio de la nota, para que no resbale; amplitud 0,08 o 0,16. Solo está en la cuerda donde empieza o acaba de ondular: una ligadura con vibrato a los dos lados no la corta. Slide: traste interpolado de `slideTo.from` a `slideTo.at`. Paso de 0,15/8 s donde se curva.
  - `tailLabels(note)`: un texto por cada máximo local del bending, en su primer instante; el que ya pasó la línea se queda en ella mientras suena.
  - `headShape(note)`: `square` o `diamond`, escala y marcas (`H`, `P`, `T`, `PM`, `↑`).
  - `slideStrokes(note)`: los trazos cortos de entrada y salida.

### Dibujo (`highway.ts`, `stage.ts`)

- Las estelas con forma son una cinta: una `BufferGeometry` por malla del `pool`, con capacidad fija (256 tramos) y `setDrawRange`, sin crear geometrías en cada fotograma. Su material no usa luces y pinta las dos caras, porque al bajar hacia el fondo enseña la de abajo. Una llamada de dibujo por nota; las que llevan bending, tres (cinta, velo y cuerda de referencia). Las notas sin técnicas y con palm mute usan la caja actual.
- El bending lleva debajo la línea de la cuerda, como en el boceto, y un velo translúcido desde la cuerda hasta la cinta: con esta cámara, subir y alejarse se parecen. Sube siempre hacia arriba, con cualquier orden de cuerdas.
- Medidas elegidas (aspecto, no límites): 0,8 unidades de subida por tono, con tope de 3 tonos; línea de la cuerda de 0,42 de ancho, aclarada un 65 % hacia el blanco y al 70 %; velo al 45 %; cifra de 0,6 en la línea que crece 0,03 por unidad de distancia, hasta 1,8, y se pinta después que la estela de su nota; cabeza de H, P y T al 70 %; rombo de 1,3 × 1,6 veces la nota; opacidad de la estela con palm mute al 35 % de la normal.
- Rombo: geometría propia para el frente, el cuerpo y el borde blanco de la próxima.
- En cuerda al aire, las marcas y la estela con forma van en el centro de la zona visible; con H, P o T la barra baja de altura al 70 %.
- El cuadrado no se mueve del traste mientras se estira o se desliza; la estela sale de la línea en el punto que toca en ese instante.

### Pruebas

- Partitura nueva `ui/tests/scores/articulations.gp` (en `generate.mjs`, con `demo` ampliada para verla a mano). No se toca `techniques.gp`, que usan otros tests.
- `.gpx` con `generate_variants.py`; `.gp3`, `.gp4`, `.gp5` con `generate_legacy.py`, que necesita PyGuitarPro 0.11 (en un entorno temporal; no es dependencia de la app).
- Tests de `parseScore`, `createTimeline`, `createScene`, `technique-shapes`, `checkedGroups` y pantalla (leyenda, porcentajes). El dibujo se revisa a ojo en el navegador y lo prueba David.

## Risks / Trade-offs

- [Las cintas bajan las imágenes por segundo] → una llamada por nota, sin asignar memoria; lo mide David.
- [`.gp3` no guarda todo lo de la lista] → la comparación entre formatos se hace con lo que guarda cada uno.
- [PyGuitarPro no está instalado] → instalarlo en un entorno temporal para generar los tres archivos.
- [Tapping en un acorde: alphaTab lo da por acorde] → todas sus notas llevan T; recuperar el dato por nota obligaría a leer el archivo aparte.
- [El ataque de un bending queda libre y podría valer para otra nota igual a menos de 150 ms] → caso raro; se acepta.

## Migration Plan

No hay datos que migrar. Para deshacerlo basta revertir el cambio.

## Open Questions

Ninguna.
