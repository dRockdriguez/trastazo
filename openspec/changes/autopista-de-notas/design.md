# Design

## Context

El lector (`lector.ts`) es el único sitio que usa alphaTab y hoy devuelve pistas, número de compases y tempos, sin notas. La pantalla es TypeScript y HTML, y sus tests usan jsdom, que no tiene WebGL. Motivación y alcance: ver `proposal.md`.

## Goals / Non-Goals

**Goals:**

- Probar casi todo sin WebGL y sin esperar tiempo real.
- Poder cambiar el reloj del navegador por el del audio sin tocar lo demás.

**Non-Goals:**

- Ejecutarla en JUCE o elegir su aspecto definitivo.

## Decisions

### Piezas

```
lector → linea-de-tiempo → escena → autopista
              reproductor ↗
```

- **`lector.ts`:** añade las notas y el recorrido a la partitura propia.
- **`linea-de-tiempo.ts`, puro:** convierte recorrido, tempos y notas en eventos con inicio y duración en segundos, y un segundo en su número de compás.
- **`reproductor.ts`:** reproduce, pausa, vuelve al principio y se para al final. Recibe la hora desde fuera: `performance.now()` en el navegador, el reloj del audio más adelante, y a mano en los tests.
- **`escena.ts`, puro:** dado un segundo, dice qué notas se ven y dónde: profundidad, altura, estela y grupo de acorde.
- **`autopista.ts`:** solo pinta la escena con Three.js.

Alternativa: calcular las posiciones al pintar. Se descarta porque casi nada se podría probar sin WebGL.

### Three.js en el navegador

Three.js 0.188.0 (MIT), con la versión exacta en `package.json`. Alternativa: WebGL directo, que obliga a escribir a mano cámara, textos y materiales. Si no se puede crear el contexto WebGL, `autopista.ts` lo comunica y la pantalla muestra el aviso.

### Notas en el modelo

Cada pista de guitarra o bajo lleva `notas`: compás escrito, posición y duración en negras, cuerda, traste y `muerta`, que marca las que Guitar Pro escribe con una X. La cuerda 1 es la más grave, como en alphaTab. Las ligadas alargan la nota anterior. Las de adorno se colocan donde las pone alphaTab: por ejemplo, quitando su duración al final de la nota anterior.

La partitura guarda también la duración de cada compás en negras. Hace falta para sumar los tiempos y no siempre sale del compás indicado: en una anacrusa es más corta.

Las posiciones y duraciones llevan ya el swing. `playbackStart` de alphaTab no lo aplica, pero su `MidiFileGenerator` sí, y deja el instante de cada pulso en `tickLookup`.

Un compás con el signo de repetir (%) no trae notas en el archivo: se le ponen las del compás que repite.

Si la canción empieza con una nota de adorno, el segundo 0 es el del adorno y el primer compás empieza justo después, en todas las pistas.

Límite conocido: si hay una nota de adorno justo detrás de dos corcheas con swing, alphaTab no las reconoce como pareja y quedan rectas.

### Orden de los compases

`MidiFileGenerator` de alphaTab rellena `tickLookup.masterBars` en orden de reproducción. El lector lo guarda como `recorrido`, una lista de compases escritos. Comprobado al preparar este cambio:

| Caso | Recorrido |
| --- | --- |
| `repeticiones.gp` | 1 2 3 4 1 2 3 4 5 6 7 8 |
| Dos casillas y un compás final | 1 2 1 3 4 |
| Da Capo al Fine | 1 2 3 1 2 |

Alternativa: interpretar nosotros repeticiones, casillas y saltos. Es más trabajo y más fácil equivocarse.

Los tempos siguen siendo los nuestros, porque los de alphaTab fallan en `.gp3` a `.gp5`. Al volver a un compás se aplica el tempo en vigor en ese punto del archivo.

### Ejes de la autopista

El eje horizontal es el traste, como en Rocksmith; una cuerda al aire ocupa todo el ancho visible. La altura es la cuerda, según el orden elegido. La profundidad es el tiempo que falta: 0 es la línea.

### Qué se conserva

El orden de las cuerdas vive fuera de la partitura abierta, así que no cambia al abrir otra. El punto de la canción vive con la partitura y no depende de la pista elegida.

### Imágenes por segundo

No hay un límite en esta spec. Se mide en el navegador en la tarea 4.4 y el resultado se anota aquí. El objetivo del diseño técnico, 60 por segundo dentro de JUCE, queda para esa prueba.

Medido el 28 de diciembre de 2026 con `demostracion.gp`, en Chromium sin tarjeta gráfica (dibuja el procesador) y a 1280 × 900: 60 por segundo, el máximo de la pantalla. Con el escenario, los halos y el carril añadidos después de la prueba de David, unas 20 en las mismas condiciones. Falta medirlo con tarjeta gráfica.

## Risks / Trade-offs

- [`tickLookup` es un detalle de alphaTab y puede cambiar] → Solo lo usa el lector, la versión es exacta y hay tests del recorrido.
- [Una nota ligada puede cruzar un salto: su continuación escrita no es entonces el compás que suena después] → La estela se calcula con el orden escrito. Se acepta; afecta al largo de la estela, no al momento de la nota.
- [jsdom no puede comprobar lo que se pinta] → `autopista.ts` no toma decisiones, y David mira el resultado en la tarea 5.1.
