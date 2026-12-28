# Tasks

Cada tarea se hace con TDD, un comportamiento cada vez: test que falla, código mínimo y limpieza. Está terminada cuando pasan los tests de los comportamientos que nombra y todos los anteriores: en `ui/`, `npm test`, `npm run lint` y `npm run typecheck`; en `desktop/`, `ctest`.

Después del grupo 1, los grupos 2 (`ui/`) y 3 (`desktop/`) pueden ir en paralelo. Solo la 4.2 exige que David pruebe con el instrumento.

## 1. Protocolo

- [x] 1.1 Mensajes de `design.md` en los dos lados, con sus ejemplos en `desktop/protocol/`: `sound-state.json` con los dos volúmenes y los avisos `chooseInput` y `chooseOutput`, `sound-commands.json` con las siete órdenes nuevas, y `audio-clock.json`. La página recibe `audioClock` y manda cada orden como en los ejemplos; el motor las lee, escribe el estado y el reloj, ajusta los volúmenes al margen e ignora enteras las órdenes mal formadas. Se crea también `transport-cases.json`, con reproducir, pausar, final, trozo, cien vueltas, cuenta entera y a medias, vuelta con cuenta, velocidad y salto más allá del trozo; lo usan la 2.2 y la 3.2.

## 2. Página

- [x] 2.1 Reloj de la app: con mensajes que llegan entre 2 y 40 ms tarde y un reloj de audio que se adelanta 30 ms en 5 minutos, el error es de 10 ms o menos a los 300 segundos; un salto de más de 50 ms lo reinicia; nunca retrocede; sin mensajes nuevos sigue avanzando. En el navegador, `now()` no cambia y `lead()` es 0. La medida de imágenes no depende de este reloj.
- [x] 2.2 Reproductor con `lead`: pasa los casos de `transport-cases.json`; reproducir, pausar, saltar, volver al principio, trozo, velocidad y cuenta atrás toman efecto en `now() + lead` y hasta entonces la posición sigue la orden anterior; el botón cambia al momento; dos órdenes dentro del mismo `lead` se aplican en orden; cada orden da su estado completo para el motor. Con `lead` 0 pasan los tests actuales sin cambiarlos.
- [x] 2.3 Notas que suenan, de todas las pistas: voz y teclado; percusión con cencerro y congas, también en pistas que alphaTab no marca como batería; tono con afinación; intensidad; ligadas, muertas de 0,050 s como mucho, repeticiones con cambio de tempo (9,333, 11,333, 13,333 y 16,000 s) y swing; dos notas del mismo tono que coinciden; pentagramas repetidos. Lo que se dibuja no cambia.
- [ ] 2.4 Clics y envío al motor: clics del cambio de tempo, 3/4, 6/8 y anacrusa, con los fuertes; al abrir una partitura se manda un `loadSong` antes de su primer `setTransport`; cada orden del juego, y volver a la preparación, mandan el suyo. Un archivo ilegible no manda nada. Sin puente no se manda nada.
- [ ] 2.5 Volúmenes, metrónomo y avisos: «Principal» y «Mi instrumento» con el mismo valor en las dos pantallas; botón «Metrónomo», encendido al empezar y conservado al cambiar de pista y de archivo, con su volumen; volumen de cada pista junto a su casilla, conservado al desactivarla y al cambiar de pantalla, y al 100 % con otra partitura; la casilla manda `setTrackEnabled`; un estado no mueve el control que se arrastra; textos de `chooseDevices`, `chooseInput` y `chooseOutput`. En el navegador no hay ninguno de estos controles.

## 3. Motor

- [x] 3.1 `AudioClock`: la hora avanza por muestras, también con bloques en silencio; lo que se oye descuenta la latencia de salida y se interpola entre bloques; no retrocede al abrir, cerrar ni volver a abrir el aparato; sin él sigue la hora del sistema, con `running` falso y `lead` 0. `SoundController` manda `audioClock` cada 60 ms.
- [ ] 3.2 `Transport`: pasa los casos de `transport-cases.json`; un estado se aplica en la muestra de `startsAt`, sea cual sea el tamaño del bloque; varios en cola se aplican en orden; al abrir un aparato vale el último; el hilo de audio no reserva memoria ni espera.
- [ ] 3.3 Notas con el sintetizador falso: suenan en su muestra, con error de 1 ms como máximo; pausar, saltar y dar la vuelta apagan lo que sonaba en 20 ms; cien vueltas sin acumular error y sin la nota del segundo 10,000; cambiar la velocidad alarga las notas sin cortarlas ni repetirlas; un estado que llega tarde no pierde la primera nota; tras un hueco de 10 segundos no se sueltan las pasadas; al final, las notas caen solas; otra partitura deja el motor en pausa y en silencio.
- [ ] 3.4 Clics: fuertes y flojos en su muestra, con el mismo sonido a cualquier velocidad; apagar el metrónomo los calla en 20 ms y no toca la cuenta; cuenta con el metrónomo apagado, al empezar y en cada vuelta; pausar durante la cuenta; una cuenta a medias no repite clics al cambiar la velocidad.
- [ ] 3.5 Mezcla: volumen de cada pista, metrónomo, instrumento y principal; bajar uno no cambia los demás; principal a 0 y de vuelta; desactivar y activar una pista con una nota sonando; mover el volumen de una pista desactivada; del 100 al 0 % ninguna muestra se separa más de 0,01 de la anterior; tope de ±1; si el plugin falla, está ocupado o no hay entrada, la canción sigue.
- [ ] 3.6 Solo la salida: suena sin entrada elegida, conectada, con permiso o que se pueda abrir; con solo la salida elegida no se pide permiso; mientras se pide, la salida ya está abierta; `canListen`, el nivel y la guitarra exigen la entrada; desenchufar solo la entrada; cada aviso dice lo que falta. Se adaptan los tests de aparatos que esperaban no abrir nada. El adaptador real abre sin entrada y da la latencia de salida: depende del ordenador, y se comprueba que compila en Linux y en `app-mac.yml`.
- [ ] 3.7 Órdenes y ajustes en `SoundController`: cada orden llega al motor sin provocar un `soundState`; se ignora una pista que no existe; los tres volúmenes se guardan medio segundo después del último cambio y vuelven al reiniciar; los ajustes de la versión anterior dan 100 y 50; el metrónomo empieza encendido; cargar una partitura pone las pistas activadas y al 100 %.
- [x] 3.8 `SoundBank` y `BankSynth`: con el banco incluido en la app, un La de 440 Hz mide 440 Hz (±1 %) a 44100 y a 48000 Hz; suenan los 128 instrumentos y la caja, el cencerro y la conga grave, distintos entre sí; callar todo lo deja en silencio en 20 ms; un juego de batería que no existe usa el estándar; encender notas y sonar no reservan memoria. La app incluye la licencia del banco.

## 4. Comprobación

- [ ] 4.1 `README.md` al día: la canción suena, metrónomo, volúmenes, sonar con solo la salida y origen y licencia de los sonidos. Recorrido con la app abierta y `demo.gp`: reproducir, pausar, saltar, repetir un trozo con y sin cuenta, cambiar la velocidad, silenciar pistas y mover cada volumen, sin errores en la consola. A 1440 por 820 el juego se ve sin desplazar la página. En el navegador no aparece ningún control de sonido.
- [ ] 4.2 **Prueba de David, con el instrumento:** en su Mac, con la M-Audio y ToneGrid:
  - Las notas y los clics se oyen cuando llegan a la línea, al empezar y tras 5 minutos, por la interfaz y, si los usa, con auriculares Bluetooth.
  - Mover cada volumen mientras suena no da chasquidos (punto 11).
  - Tras 5 minutos de canción con todas las pistas y tocando con ToneGrid, «Copiar medidas» da 300 segundos o más y 0 cortes (punto 12).
  - Con los ajustes borrados, al elegir solo la salida, la canción suena y macOS no pide el micrófono.
  - El equilibrio entre pistas, metrónomo y guitarra es cómodo con los valores iniciales.

## Workflow follow-up

- Archivar `app-de-escritorio` antes que este cambio.
