# Design

## Context

Este cambio se apoya en `app-de-escritorio`, implementado y sin archivar. Hoy `player.ts` mueve la canción con el reloj de la página, y `AudioEngine` solo lleva la guitarra: entrada → plugin → volumen → salida. Sin entrada y salida a la vez, no se abre ningún aparato. Los prototipos 002 y 003 midieron ToneGrid a 44100 Hz con 64 muestras: la guitarra y la autopista usan como mucho el 25 % del tiempo de cada bloque. Ninguno midió si la autopista va a compás con el audio. Motivación y alcance: ver `proposal.md`.

## Goals / Non-Goals

**Goals:**

- Que la canción, los clics y la autopista sigan un solo reloj: el del audio que se está oyendo.
- Que página y motor calculen lo mismo, comprobado con los mismos casos.
- Que todo menos el sonido final se pruebe sin tarjeta de audio y sin banco de sonidos.

**Non-Goals:**

- Calibrar el retardo real de la interfaz: se usa el que declara el aparato.
- Mover la canción desde el motor: decide la página.

## Decisions

### Reloj

El motor lleva un reloj en segundos y pone una hora a cada muestra.

- Al abrir el aparato, la primera muestra lleva la hora del sistema más la latencia de salida. Desde ahí avanza por muestras. También avanza si el bloque sale en silencio.
- **Lo que se oye ahora** es la hora de la primera muestra del último bloque, más el tiempo del sistema transcurrido desde que se pidió, menos la latencia de salida. Se cuenta desde el principio del bloque, porque `getOutputLatencyInSamples` de JUCE ya incluye un bloque en Mac.
- Nunca va hacia atrás. Sin aparato, sigue con la hora del sistema más el desfase que hubiera al cerrarlo, para no dar un salto. Al abrirlo otra vez, continúa desde ahí.

La app manda cada 60 ms el evento `audioClock`, también sin aparato:

```ts
interface AudioClock {
  seconds: number;   // la hora de lo que se está oyendo
  lead: number;      // latencia de salida + un bloque + 0,030 s para los mensajes; 0 sin aparato
  running: boolean;  // hay una salida abierta
}
```

La página calcula el desfase entre `seconds` y `performance.now()`, y toma el máximo de los últimos 2 segundos, porque un mensaje solo puede llegar tarde. Si un desfase nuevo se adelanta más de 50 ms, empieza de cero con él. Si se atrasa más de 50 ms, espera a que dure 150 ms, para no confundirlo con mensajes que llegan tarde porque la página se ha atascado. Tras una pérdida de audio de entre 10 y 50 ms, la autopista puede ir ese tiempo por delante durante 2 segundos. La hora que da nunca retrocede: si la corrección es hacia atrás, espera quieta.

En `Environment`, `now()` pasa a ser este reloj en la app y sigue siendo `performance.now()` en el navegador. Se añaden dos funciones: `lead()`, que en el navegador da 0, y `frameNow()`, siempre `performance.now()`. La usa la medida de imágenes, para que las correcciones del reloj no cuenten como imágenes lentas.

Los límites de 1 ms en el audio y 10 ms entre el sonido y la línea son propuestas. El primero es el que ya cumple la autopista en el instante calculado. El segundo no sale de ningún prototipo: David lo juzga de oído.

### Reproductor y transporte

`player.ts` sigue siendo la única lógica de reproducción. Cada orden toma efecto en `now() + lead()`. Hasta entonces la posición sigue la orden anterior; el botón «Reproducir» o «Pausar» cambia al momento. Varias órdenes seguidas se guardan en orden, cada una calculada desde el estado que dejará la anterior, y ninguna empieza antes que la que la precede. Con `lead` 0 todo queda como hoy.

Con cada orden, la página manda el estado completo:

```ts
{ type: 'setTransport',
  startsAt: number,   // en la hora del motor
  playing: boolean,
  seconds: number,    // punto de la canción en startsAt
  countIn: CountIn,   // lo que falta de la cuenta; beats 0 si no hay
  loop: { from: number, to: number, countIn: CountIn } | null,
  speed: number }     // 1 es el 100 %
// CountIn: { beats, secondsPerBeat, total }. beats puede no ser entero; total es el de la cuenta completa
```

- El motor repite el cálculo de `advance`. Los dos lados pasan los casos de `desktop/protocol/transport-cases.json`: una lista de `{ name, duration, transport, checks }`, donde cada comprobación da una hora y el segundo de la canción, el número de la cuenta y si está en marcha.
- El hilo de mensajes pone los estados en una cola sin bloqueos y el de audio los aplica en la muestra de `startsAt`. Al abrir un aparato se vacía la cola y se manda el último, porque sin audio nadie la lee. Al cambiar de canción se descartan los de la anterior.
- **Si un estado continúa lo que ya sonaba** (mismo punto, con 1 ms de margen, y en marcha), como al cambiar la velocidad o quitar el trozo, no se corta ni se repite ninguna nota. Si no, se apaga lo que sonaba.
- **Si llega tarde**, hasta 100 ms, las notas y los clics desde su punto de partida suenan al llegar y la canción sigue en su sitio. Con más retraso, o tras un hueco sin aparato, se sigue desde el punto actual sin soltar las pasadas.
- Las notas de un trozo son las que empiezan entre `from` y `to`, con 0,5 ms de margen antes de cada extremo. Así el redondeo no quita la primera ni añade la del compás siguiente.

Alternativa: que el motor mueva la canción y la página solo la siga. Se descarta porque duplicaría la lógica de órdenes, y el navegador la necesita igual.

### Canción

Al abrir una partitura, la página manda:

```ts
{ type: 'loadSong',
  duration: number,
  tracks: { program: number, percussion: boolean, gain: number,
            notes: [start: number, duration: number, key: number, velocity: number][] }[],
  clicks: [second: number, strong: boolean][] }
```

Va antes que cualquier `setTransport` de esa canción. Al cargarse la página se manda uno vacío, y el metrónomo encendido, por si es una recarga con la canción en marcha. Deja el motor en pausa en el segundo 0, con las pistas activadas y al 100 %. La canción nueva se prepara fuera del hilo de audio y la anterior se borra también fuera.

- Los tiempos salen de `timeline.ts`, como los de la autopista, no del MIDI de alphaTab. Sus notas nuevas son de todas las pistas, así que un adorno de piano antes del primer compás también retrasa el principio de la canción, para todos a la vez.
- `Track` gana una lista de sonidos aparte de `notes` y `hits`, que siguen siendo lo que se dibuja. El tono es `realValue` de alphaTab, que incluye afinación, cejilla y armónicos; el de percusión es el número MIDI de `soundOf`.
- No suenan los pentagramas que repiten a otro ni los de guía (`staff.role`), ni las notas con intensidad 0. Una ligada no se vuelve a atacar.
- La intensidad sale de la dinámica escrita, de 15 a 127, un paso más para las acentuadas y uno menos para las fantasma. Una nota muerta dura como mucho 0,050 s.
- Si una nota coincide con otra del mismo tono y pista, la primera termina donde empieza la segunda. Si empiezan a la vez, queda una, con la mayor duración y la mayor intensidad.
- `gain` es el volumen de la pista en el archivo, de 0 a 16, dividido entre 16. No se tienen en cuenta el balance ni las marcas de silencio o solo del archivo: todas empiezan activadas.
- Los clics salen de los compases tocados y su compás escrito. Un compás que dura menos de lo que indica es una anacrusa: sus pulsos se cuentan desde el final.

### Motor

| Pieza nueva en `desktop/src` | Qué hace |
| --- | --- |
| `AudioClock` | La hora de cada muestra y la de lo que se oye |
| `Transport` | El cálculo de `advance`: qué trozos de canción y de cuenta hay en un bloque |
| `SongPlayer` | Notas, clics y volúmenes de la canción |
| `SongSynth` | Interfaz del sintetizador |

`SongSynth` tiene cinco operaciones: preparar (frecuencia, bloque, programa y si es percusión), nota encendida, nota apagada, callar todo y sumar a un buffer estéreo. Hay una instancia por pista. Solo preparar puede reservar memoria. Callar todo apaga lo que suena en unos 10 ms, sin afectar a las notas que se enciendan después.

- El bloque se parte en cada nota, clic y cambio de estado, así que todo cae en su muestra.
- El orden de la mezcla es: Σ(pista × volumen × ganancia del archivo × margen) + clics × volumen del metrónomo + instrumento × su volumen; todo × principal, con tope de ±1. El margen de las pistas es fijo, 0,75: con `demo.gp` da picos de 0,5 y un nivel medio cercano al de una guitarra; se ajusta de oído.
- Cada ganancia cambia con una rampa lineal de 10 ms. Una pista desactivada es una rampa a 0 con el sintetizador en marcha, para que al activarla vuelva al momento.
- Los clics se calculan: 1500 Hz el fuerte y 1000 Hz, a menor amplitud, el flojo, de 30 ms con caída. Los de la canción tienen una ganancia más, la del botón del metrónomo; los de la cuenta, no. El primero de la cuenta es el fuerte.
- Al final de la canción se apagan las notas con su caída natural. A los 10 segundos se calla todo.
- Al saltar o reanudar a mitad de una nota, no suena hasta la siguiente.
- La canción no usa el cerrojo del plugin. Si el plugin falla, está ocupado o no hay entrada, solo falta el instrumento.

### Solo la salida

`AudioDevices::open` recibe la entrada como opcional.

- Con salida elegida y conectada, y sin entrada utilizable, se abre solo la salida, sin pedir permiso. Entrada no utilizable es la que no se ha elegido, no está conectada, no se ha podido abrir o no tiene permiso.
- El permiso se pide solo con una entrada elegida y conectada. Mientras macOS pregunta, ya suena la salida. Al concederlo se abren las dos.
- Pasar de una a dos, o al revés, es un corte breve: el reloj y la canción siguen.
- `canListen`, el nivel y encender la guitarra exigen que la entrada esté abierta, no solo que haya un aparato.
- `chooseDevices` queda para cuando faltan las dos. Se añaden `chooseInput` y `chooseOutput`. El de la salida habla de la canción y el de la entrada, de la guitarra.

### Banco de sonidos y sintetizador

- El banco es `default.sf3`, de la dependencia alphaTab de `ui/` (GeneralUser GS, 4,3 MB): 128 instrumentos y la batería estándar. No se copia al repositorio: CMake lo toma de `ui/node_modules` y lo incluye en el ejecutable, junto con su licencia. alphaTab da por obsoleto el otro que trae, `sonivox.sf2`.
- Lo lee código propio, en dos piezas: `SoundBank` (lee el archivo: instrumentos, zonas y muestras) y `BankSynth` (la implementación de `SongSynth`). Las muestras en Ogg Vorbis las decodifica JUCE, que ya es una dependencia. Así no se añade ninguna biblioteca. Se escribe a partir de la especificación de SoundFont 2, no de otro lector.
- Al cargar una canción se decodifican solo las muestras de sus instrumentos, en el hilo de mensajes, y se guardan para la siguiente.
- Del formato se usa lo que cambia lo que se oye: zonas de tecla e intensidad, afinación, bucle, volumen, posición estéreo, envolvente de volumen, filtro paso bajo y grupos exclusivos (el charles cerrado corta el abierto). Sin reverberación, coro ni vibrato.
- Cada pista tiene 64 voces reservadas. Si se acaban, se quita la que más lleve apagándose y, si no hay, la más antigua.

Alternativa: TinySoundFont (MIT). Ahorra código propio, pero es una dependencia nueva en C y no lee Ogg Vorbis sin otra más.

### Órdenes y estado

`SoundState` gana `masterVolume` y `metronomeVolume`, enteros de 0 a 100. Órdenes nuevas, además de `loadSong` y `setTransport`:

| `type` | Otros campos |
| --- | --- |
| `setMasterVolume`, `setMetronomeVolume` | `volume: number` |
| `setMetronomeOn` | `on: boolean` |
| `setTrackVolume` | `track: number`, desde 0, y `volume: number` |
| `setTrackEnabled` | `track: number` y `on: boolean` |

- Ninguna orden nueva provoca un `soundState`. Fuera de 0 a 100, el volumen se ajusta al extremo. Se ignora una pista que no existe, y un `loadSong` o un `setTransport` mal formado, entero.
- Los ajustes guardan `masterVolume` y `metronomeVolume`, medio segundo después del último cambio. Si faltan, valen 100 y 50. La versión del archivo no cambia.
- Los ejemplos de `sound-commands.json` y `sound-state.json` se amplían, y `audio-clock.json` es nuevo.

### Página

- «Principal» y «Mi instrumento» se ven en las dos pantallas, porque la guitarra se oye en las dos. El botón «Metrónomo» y su volumen están en el juego, y el volumen de cada pista, junto a su casilla.
- Un estado que llega mientras se arrastra un control no lo mueve, como ya pasa con el de la guitarra.
- Sin puente no se crea ningún control de estos ni se manda nada.

### Tests

- Un sintetizador falso da un valor constante por nota encendida, y así se comprueban muestras exactas. El único que usa el banco es el test del sintetizador real.
- El hilo de audio no reserva memoria: se comprueba como en los tests actuales de `AudioEngine`, también al llegar órdenes y al empezar notas.

### Supuestos menores

- En la app, pausar y reproducir toman efecto pasado `lead`: 30 ms más el retardo de la salida. Con auriculares Bluetooth se nota más. Sonido y autopista siguen juntos.
- Los requisitos de `reproduccion` no cambian: sus segundos se cuentan desde que la orden toma efecto.
- Una pista usa un solo instrumento, el del principio, aunque la partitura lo cambie a mitad.
- «Al momento» se mide en el audio generado. Hasta que se oye hay que sumar el retardo de la salida.
- Los requisitos MODIFIED de `sonido-instrumento`, `app-escritorio` y `pantallas` parten del texto de `app-de-escritorio`. La validación estricta pasa con un aviso informativo: no se puede archivar este cambio antes que aquel.

## Risks / Trade-offs

- [El retardo que declara el aparato puede no ser el real, sobre todo por Bluetooth] → Lo escucha David en la tarea 4.2. Calibrarlo es otra issue.
- [Muchas pistas con ToneGrid pueden pasarse del tiempo de un bloque de 64 muestras] → «Copiar medidas» cuenta los cortes de la canción y la guitarra juntas, siempre que la guitarra esté encendida. Se comprueba en la 4.2.
- [macOS puede pedir el micrófono al abrir solo la salida de un aparato que también tiene entradas, aunque la app no lo pida] → No se puede ver en Linux. Se comprueba en la 4.2.
- [Un cambio de guitarra limpia a distorsionada a mitad de pista no se oye] → Se acepta en esta versión y se cuenta a David.
- [La app ocupa 4,3 MB más por el banco] → Se acepta.
- [La licencia del banco permite usarlo en software, pero su autor no garantiza el origen de todas las muestras] → alphaTab lo distribuye igual. Cambiarlo es cambiar un archivo.
- [Con la página oculta no llegan mensajes del reloj] → El desfase guardado sigue valiendo y se corrige al volver.
