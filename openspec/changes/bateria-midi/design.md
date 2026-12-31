# Design

## Context

- `AudioEngine` mezcla la canción y el instrumento y aplica el principal. `NoteFeed` (hoy, `NoteChecker`) recibe la entrada limpia y los trozos de canción, solo con la guitarra encendida.
- `NoteChecker` es un hilo que se alimenta con una cola `juce::AbstractFifo` de un solo productor (el hilo de audio) y devuelve `Verdict` al hilo de mensajes. `SoundController` los reenvía como `noteMarks`.
- `AudioClock` da la hora de lo que se oye: hora del sistema más un desfase atómico.
- `Transport` reparte cada bloque en cuenta atrás y trozos de canción; `SongPlayer` publica los trozos al `NoteFeed` cuando se calculan, muy poco antes de que se oigan.
- `BankSynth` toca el banco `default.sf3` (preset 0 del banco 128, «Standard 1»); las capas del charles tienen clases exclusivas y muchas muestras van en bucle.
- En la página, `drums.ts` asigna número MIDI a pieza, `note-reader.ts` une los golpes de cada instante y pieza, `marks.ts` lleva destellos y cuenta, y `playback-panel.ts` manda las notas a comprobar con `target` y `since`.
- JUCE 9.0.7, comprobado en sus fuentes: `MidiInput::openDevice` / `start`, avisos en un hilo del sistema; `MidiDeviceListConnection` avisa de conexiones en Mac (CoreMIDI) y en Windows (WinMM, el que se compila por defecto). Las horas de los mensajes salen de `getMillisecondCounter` (`uint32`), no de `getMillisecondCounterHiRes`, que es el reloj del motor; en WinMM además vienen del controlador y se corrigen a saltos.

## Goals / Non-Goals

**Goals:** el hilo de audio y el de MIDI sin cerrojos que esperen ni reservas de memoria; juez y sesión MIDI probados sin aparatos; la guitarra igual que ahora.

**Non-Goals:** compensar el retardo del módulo; leer la apertura del charles (CC4); varias baterías a la vez; cambiar cómo se mueve la canción.

## Decisions

### 1. MIDI detrás de una interfaz, como el audio
`Hardware.h` gana `MidiDevices` (lista con identificador y nombre, abrir con un receptor `(nota, fuerza)`, cerrar, aviso de cambios). `JuceMidiDevices.{h,cpp}` la implementa y los tests ponen la suya. Solo se leen «note on» con fuerza > 0, por cualquier canal. `DrumSession.{h,cpp}` (hilo de mensajes) mantiene abierta la elegida, como `DeviceSession`: la recuerda por identificador y nombre, y si el identificador no está (otro puerto USB en Windows) usa la única con ese nombre.

No se usa `juce::MidiMessageCollector`: toma un `CriticalSection` y puede reservar memoria en el hilo de audio.

### 2. La hora del golpe es la del reloj del motor al llegar
El receptor toma `clock()` al entrar y la convierte a la hora de lo que se oye con `AudioClock::heardAt(s)` (= `s + offset`, solo lee el atómico). Se ignora la marca de tiempo del mensaje MIDI, porque no usa el mismo origen. El error es el de la entrega (≈ 1 ms), muy por debajo de los 150 ms. No se resta la latencia del módulo ni del USB: no se conoce (riesgo).

### 3. Dos colas desde el hilo MIDI
`DrumInput` (nuevo) traduce nota → pad con una tabla de 128 `std::atomic` y reparte cada golpe a dos `AbstractFifo` de tamaño fijo de un productor y un consumidor: la del motor (sonido) y la del comprobador (puntuación). Una tercera, que vacía `SoundController::tick`, lleva la nota al panel y a la asignación. Si una cola se llena, el golpe se pierde y se cuenta.

### 4. Sonido: un `BankSynth` propio en el motor
`AudioEngine` tiene un sintetizador para los pads, preparado con la percusión, programa 0, al abrir el aparato. Cada bloque vacía su cola, hace `noteOn` en la muestra 0 y suma a la mezcla antes del principal: el retardo añadido es como mucho un bloque. La ganancia es `volume` («Mi instrumento») por el mismo margen que las pistas de la canción, con rampa; apagado, los golpes se descartan. Cada pieza suena con su número: 36, 38, 42, 46, 44, 48, 45, 43, 49 y 51. El aro y la campana suenan como su pieza. La fuerza va como intensidad MIDI, que el banco ya convierte en volumen.

El corte del charles lo dan las clases exclusivas del banco; se comprueba con un test sobre el banco real. Como hay muestras en bucle, si un test muestra que alguna no se apaga sola, se hace `noteOff` de cada tecla unos segundos después de su último golpe.

El afinador sigue callando solo la guitarra.

### 5. Juez de batería: `DrumJudge`, dentro de `NoteChecker`
Síncrono y sin hilos, como `NoteJudge`. Recibe las notas esperadas `(inicio, pieza)`, los trozos de canción, los golpes `(hora, pieza)` y la hora actual.

- Clases de pieza para puntuar: bombo, caja, charles (cerrado y abierto), charles pisado, tres toms, crash y ride.
- Un golpe va a la nota pendiente más antigua de su clase a ≤ 150 ms (con holgura de redondeo). Si no hay, se guarda 150 ms por si la nota se publica después.
- El fallo sale cuando pasa `momento + 150 ms + 20 ms` de la hora actual, con los golpes en cola ya procesados.
- Vueltas atrás, `since` y pausa, como `NoteJudge`: lo publicado se decide; lo no alcanzado no cuenta.

`NoteChecker` usa un juez u otro según lo último que se le pidió (nunca hay los dos a la vez: se toca una pista) y el mismo camino de resultados. Alternativa descartada: otro hilo, que duplica cola, petición y entrega.

### 6. Destello de los golpes adelantados
Un trozo se publica justo antes de oírse: sin más, un golpe 140 ms adelantado no destellaría hasta 140 ms después, contra el criterio de 0,1 s. `Transport::lookAhead` (const, hilo de audio, sin reservar) dice qué tramos de canción vienen en los 150 ms reales siguientes, también tras la cuenta atrás y al dar la vuelta al bucle, y `SongPlayer` los pasa al `NoteFeed` con `ahead(...)`. El juez crea con ellos notas provisionales:

- un golpe que case con una provisional emite su índice en `early` (la página destella, no cuenta);
- cuando llega el trozo de verdad, la nota se confirma y sale como `[índice, true]`, que cuenta y no vuelve a destellar;
- si nunca llega (pausa o salto), se descarta sin contar.

### 7. Cuándo recibe canción el comprobador
La entrada de guitarra sigue yendo solo con la guitarra encendida. Los trozos y los adelantos van además cuando el comprobador los pide (`NoteFeed::wantsSong()`: hay notas de batería y la batería está conectada). Al desconectarse se descartan las pendientes. `SoundController` reenvía resultados de guitarra con la guitarra encendida y de batería con la batería conectada.

### 8. Ajustes
`Settings` gana `drums: {id, name}` y `drumPads: {"<nota>": "<pad>"}` con solo los pads cambiados; «Volver a la asignación inicial» los borra. La asignación es una sola, no una por aparato. «Escuchar mi batería» no se guarda.

### 9. Protocolo
- Página → app: `setDrums {id}`, `setDrumsOn {on}`, `learnDrumPad {pad|null}`, `resetDrumPads`, `setCheckedDrums {target, since, notes: [start, pieza][]}`.
- App → página: en `soundState`, `drums` (como `input`), `drumsOn`, `drumLearning` y los avisos `drumsMissing` y `drumsFailed`; evento `drumHit {note, pad|null}`; `noteMarks` gana `early?: number[]`.
- Piezas: `kick`, `snare`, `hiHat`, `hiHatPedal`, `highTom`, `midTom`, `floorTom`, `crash`, `ride`. Pads: los mismos con `hiHatClosed` y `hiHatOpen` en lugar de `hiHat`.
- Ejemplos en `desktop/protocol/`, leídos por los tests de los dos lados.

### 10. Página
- `note-reader.ts` marca `grace` en un golpe si todo lo que se une en él es adorno; los adornos se siguen dibujando, pero no se mandan.
- Cada golpe comprobado es un elemento de la lista, aunque varios coincidan en el tiempo. `marks.ts` sirve para los dos casos: el destello devuelve su elemento, y `early` destella sin contar.
- Los porcentajes y destellos de batería se ven con la batería conectada, igual que los de guitarra con la guitarra encendida; la cuenta se conserva al desconectarla.
- Panel Sonido: lista «Batería», último golpe, pieza a asignar con «Golpear el pad», «Cancelar» y «Volver a la asignación inicial». «Escuchar mi batería» va en el panel y en el juego, como el de la guitarra, y solo se ve con la batería conectada; en el juego va en la barra de abajo, junto a los porcentajes, porque en la cabecera no cabe. El nivel de entrada sigue siendo de la guitarra.

### 11. Dudas menores resueltas
- Aviso solo al desconectarla con la app abierta; al abrir sin ella no, porque sin batería todo sigue como ahora.
- «Escuchar mi batería» se conserva al desconectar y reconectar: no hay riesgo de acople.
- No hay opción «ninguna batería»: la issue no la pide y sin conectarla no cambia nada.
- Se añaden a los números de General MIDI los de aro habituales de baterías electrónicas: 22, 26 y 58.
- Si la partitura pide a la vez el charles con baqueta y el pisado, ya se dibuja un solo golpe (el pisado) y se puntúa lo que se dibuja.

## Risks / Trade-offs

- [El módulo y el USB retrasan el golpe y no se compensa] → Margen de 150 ms; David lo comprueba (criterio 21).
- [Módulos que mandan el charles abierto y cerrado con el mismo número y la apertura por CC4] → Puntúa igual, pero suena siempre igual; se ve en el criterio 20.
- [El banco no corta el abierto en alguna capa] → Test sobre el banco real; si falla, el motor corta él el abierto.
- [Preview y trozo real pueden diferir si la página cambia la velocidad entre medias] → Se emparejan por nota y hora cercana; en el peor caso, un destello sin contar.
- [El retardo real hasta el oído depende de la interfaz] → La app solo añade un bloque; David lo comprueba (criterio 22).

## Migration Plan

Los ajustes antiguos no tienen los campos nuevos y toman los de la primera vez; una versión anterior los ignora. No hay nada que migrar.
