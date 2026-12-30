# Design

## Context

- `AudioEngine::audioDeviceIOCallbackWithContext` recibe la entrada limpia en `inputs[0]`, antes del plugin y del volumen. El callback no reserva memoria ni espera.
- `AudioClock::beginBlock` da la hora de la primera muestra de salida tal como se oirá. `Transport` convierte esa hora en segundos de canción y avisa a `SongPlayer` (`Sink::song` con `from`, `to` y velocidad; `cut` al parar o saltar).
- La página es la única que sabe qué pista se toca y en qué segundo cae cada nota (`timeline.ts`). El puente manda el reloj cada 60 ms (`Bridge`, `SoundController::tick`).
- `prototipos/001-deteccion-notas/detector.py` es la referencia medida (ataques, NNLS sobre plantillas, aperiodicidad de YIN). No se importa: se vuelve a escribir en C++.
- La autopista quita una nota corta en cuanto pasa por la línea (`scene.ts`).

## Goals / Non-Goals

**Goals:** el detector del prototipo en C++ con sus mismos ajustes; un juez que se prueba sin hilos ni aparatos; una medida repetible con las tomas.

**Non-Goals:** mejorar el detector más allá de lo que pide la issue; resultados persistentes; cambiar cómo se mueve la canción.

## Decisions

### 1. Se juzga en el motor, no en la página
El audio está en C++ y mandarlo a la página costaría retardo. La página manda las notas a comprobar y el motor devuelve los resultados.

### 2. Tres piezas nuevas en `desktop/src`
- `NoteDetector.{h,cpp}`: funciones puras portadas (`ataques`, `pesos`, `aperiodicidad`, `suena_nota`, `suena_acorde`), con NNLS propio (Lawson-Hanson) y `juce::dsp::FFT` (`juce_dsp`). Alternativa descartada: una biblioteca de álgebra, por una sola función.
- `NoteJudge.{h,cpp}`: síncrono. Recibe audio con su hora, los trozos de canción y las notas esperadas; devuelve `(índice, acierto)`. Aquí están el margen, el 70 %, el consumo de ataques y el plazo del ✗.
- `NoteChecker.{h,cpp}`: el hilo de análisis. El callback solo copia la entrada y los trozos a una cola `juce::AbstractFifo` de tamaño fijo; el hilo vacía la cola, llama al juez y pasa los resultados al hilo de mensajes con `callAsync`. NNLS y YIN no pueden ir en el callback.

### 3. El recorrido de la canción no se calcula dos veces
`SongPlayer` publica a un observador lo que ya recibe de `Transport`: cada trozo `(muestra, desde, hasta, velocidad)`. La hora real de una nota con `from ≤ start < to` es `hora del trozo + (start - from) / velocidad`. Así el margen de 100 ms se compara en tiempo real a cualquier velocidad, y bucles, cuentas y saltos salen solos. Los trozos atrasados (`count` 0) no esperan notas. Alternativa descartada: un segundo `Transport` para el juez.

### 4. Hora de la entrada
La muestra `i` de la entrada vale `blockTime + i / fs - (latencia de salida + latencia de entrada)`, con lo que declara el aparato. Confirmado en JUCE 9.0.7 (CoreAudio): las dos cifras ya incluyen el bloque, así que la fórmula no cambia. No hay calibración (fuera de alcance).

### 5. Ataques y notas
- El juez guarda el último segundo de audio y de ataques. Un ataque se analiza cuando está toda su ventana (120 ms guitarra, 150 bajo, 160 acordes), y puede ser anterior a que se publique el trozo de su nota.
- El ✓ sale con el primer ataque que pasa. El ✗ sale cuando vence `momento + 100 ms` y ya se han analizado todos los ataques de ese margen.
- Cada ataque se gasta en la nota pendiente más antigua que acierte.
- Roce antes de la nota: si dos ataques separados menos que la ventana pasan para la misma nota y el primero es mucho más débil (menos de la mitad de su novedad espectral), el primero se descarta. Es la única regla que no sale del prototipo: la fija el test del roce y la medida con las tomas no puede empeorar.
- Las notas pendientes de un punto ya alcanzado se deciden aunque se pause; las no alcanzadas no. Si un trozo empieza antes de donde acabó el anterior, se descartan las pendientes desde ese punto.

### 6. Guitarra, bajo y afinaciones
La página manda las cuerdas al aire. Bajo si la más aguda es ≤ 50 (MIDI); si no, guitarra. La nota más grave tenida en cuenta es la cuerda más grave menos 2 (38 y 26 en afinación estándar, como el prototipo), y las plantillas empiezan en `min(26, esa)`, para Drop C o bajo de 5. Con `fs` > 48 kHz la entrada se diezma a la mitad antes de analizar.

### 7. Qué se comprueba lo decide la página
`note-reader.ts` añade a cada nota `key` (`note.realValue`, la misma que ya suena) y `unpicked`: `isHammerPullDestination`, `isLeftHandTapped` o destino de un slide ligado (`slideOrigin.slideOutType === SlideOutType.Legato`). Las ligadas ya no son notas. Un slide con repique (`Shift`) sí se comprueba, porque se pica. Las notas con el mismo `start` forman un grupo; sin muertas ni `unpicked`. Un grupo vacío no se manda.

### 8. Protocolo
- Página → app: `setCheckedNotes { target, strings: number[], notes: [start, keys[]][] }`. `notes` vacío si es batería o no hay pista. `loadSong` lo vacía.
- App → página: evento `noteMarks { target, marks: [index, hit][] }`, al momento, no en el `tick` de 60 ms.
- Ejemplos en `desktop/protocol/`, leídos por los tests de los dos lados. `target` crece con cada envío y la página ignora los resultados de otro.
- El motor no juzga si la guitarra está apagada o no puede escuchar.

### 9. Marcas en la página
- Un módulo `marks.ts` guarda las marcas. Al dibujar, si `seconds` ha retrocedido, borra las de `start ≥ seconds`. Al recibir una, la descarta si su `start` está más de 50 ms por delante de `seconds` (resultado atrasado de la vuelta anterior). Al apagar la guitarra o cambiar de pista o de archivo, borra todo.
- La marca se dibuja sobre la línea, en la cuerda y traste de la nota (una sola por acorde, encima del grupo), mientras la nota suena y al menos 0,5 s. Símbolo blanco con borde oscuro, sin verde ni rojo.
- Las dos entradas de la leyenda solo se añaden en la app de escritorio, para que el navegador siga igual.

### 10. Criterios 3 y 4
**Criterio 3 (rapidez).** Tests del juez con audio y reloj simulados: el ✓ se emite antes de `ataque + ventana + 20 ms` y el ✗ antes de `momento + 0,27 s`. El presupuesto del ✓ de un acorde es el peor: 160 ms de ventana + entrada (~5 ms) + análisis (≤ 10 ms) + mensaje y fotograma (~20 ms) = 195 ms. El total real lo confirma David (9.1).

**Criterio 4 (grabaciones).** Las ocho tomas están en este Mac, en `~/Desktop/grabaciones/` (MP3, 44,1 kHz): `g1-notas`, `g2-rapida`, `g3-acordes`, `g4-tecnicas`, `g5-ruido`, `b1-notas`, `b2-rapida`, `b3-ruido`. No se suben. Un ejecutable `TrastazoEvaluate <carpeta>`, fuera de la app y de CI, repite `evaluar.py` pasando el audio por `NoteJudge` en bloques de 64: alineación por la mediana del desfase, margen de 100 ms, notas y acordes equivocados a propósito y ruidos. Las tomas se describen en `desktop/evaluation/takes.json`, generado una vez desde `tomas.py` (datos, sin audio). Los MP3 se convierten a WAV con `afconvert` en un directorio temporal. CI solo usa señales sintéticas generadas en los tests.

### 11. Cómo ha quedado al implementarlo
- `NoteFeed.h` es la interfaz por la que `AudioEngine` entrega la entrada y los trozos de `SongPlayer`. `Main.cpp` crea el `NoteChecker` y se lo pasa al motor; con la guitarra apagada no recibe nada.
- `SoundController` recibe el `NoteChecker`: le pasa `setCheckedNotes`, lo vacía con `loadSong` y solo reenvía las marcas si la guitarra sigue encendida.
- Los acordes y las notas se puntúan con `NoteDetector::share`, la misma en el juez y en la alineación de la medida.
- Con más de 96 kHz la entrada se diezma a la mitad más de una vez, hasta los 48 kHz.
- Una nota cuyo margen empieza antes de que se oiga la entrada, o con un hueco en ella, queda sin marca.
- En la medida, los ruidos se comprueban con el detector en cada ataque, como `evaluar.py`; lo demás pasa por `NoteJudge`. La regla del roce no cambia ninguna cifra.
- Un análisis en Release (Apple Silicon): mediana 0,25 ms, el 95 % menos de 0,28 ms y máximo 6,2 ms, la primera vez, al construir las plantillas.

## Risks / Trade-offs

- [Los ajustes se eligieron con estas mismas tomas: la cifra es optimista] → La prueba buena es la de David (9.1).
- [El ✓ de acordes va justo: 195 de 200 ms] → Resultado enviado al momento, no en el `tick`; medir el tiempo de análisis en 3.5.
- [Con bloques de 512 muestras o una interfaz lenta, ✓ y ✗ pueden pasarse] → Se comprueba con 64; anotar en el pull request lo que se mida.
- [El retardo declarado por la interfaz puede ser falso y dar ✗ injustos] → Sin calibración por decisión; David lo verá en 9.1.
- [Sin medir: diadas, Drop C, bajo de 5, guitarra de 7, armónicos, bends] → Tests sintéticos de afinaciones; el resto, riesgo aceptado.
- [La5 pasa por La menor, por el 70 %] → Conocido y anotado en la issue.
- [NNLS y FFT en otro hilo pueden competir con la autopista] → Solo se analiza alrededor de notas esperadas; prueba de 5 minutos (9.2).

## Migration Plan

Sin datos que migrar. Se revierte quitando el cambio.

## Open Questions

Ninguna que cambie la spec.
