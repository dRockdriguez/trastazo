# Tasks

Cada tarea se hace con TDD, un comportamiento cada vez: test que falla, código mínimo y limpieza. Está terminada cuando pasan los tests de los comportamientos que nombra y todos los anteriores: en `ui/`, `npm test`, `npm run lint` y `npm run typecheck`; en `desktop/`, `ctest`.

Después del grupo 1, los grupos 2 y 3 (`ui/`) y los grupos 4 y 5 (`desktop/`) pueden ir en paralelo. Solo la 7.2 exige que David pruebe con el instrumento.

## 1. Base y protocolo

- [x] 1.1 Protocolo en la página: `sound-bridge.ts` con los tipos de `design.md` y los ejemplos `desktop/protocol/*.json`. Sin `window.__JUCE__` el puente es `null`; con él, recibe `soundState` e `inputLevel`, manda cada orden como en los ejemplos, y manda `ready` al cargar y al volver a estar visible.
- [x] 1.2 Proyecto `desktop/` con CMake, JUCE 9.0.7, el ejecutable de tests y el trabajo `desktop` de `checks.yml`, añadido al `needs` de `all-checks`. Es configuración y no lleva test previo: se comprueba que un test que falla hace fallar el trabajo.
- [x] 1.3 `SoundProtocol`: el estado de ejemplo sale igual que en `sound-state.json`, con todos los avisos; se leen todas las órdenes de `sound-commands.json`; una orden desconocida o con campos que faltan se ignora.

## 2. Dos pantallas

- [x] 2.1 Paso entre pantallas: se empieza en la preparación; «Tocar» lleva al juego y «Volver a la preparación», a la preparación; solo se ve una; se conservan la partitura y la pista. Se adaptan los helpers de los tests para pasar por las dos pantallas, sin quitar comprobaciones; las de cambiar de pista o de archivo en marcha pasan a lo que dice la spec nueva de `reproduccion`.
- [x] 2.2 Qué falta: «Tocar» desactivado y su texto sin partitura, sin pista y con una partitura solo de voz y teclado; se activa al elegir pista; un archivo dañado no lo desactiva si había otra partitura.
- [x] 2.3 Conservar el punto: volver pausa en el segundo 5,000 y sigue ahí 10 segundos después; cancela la cuenta atrás; se mantienen la velocidad, el trozo y las pistas activadas; otra pista, mismo punto; otro archivo, segundo 0,000; archivo ilegible, sin cambios.
- [x] 2.4 Panel «Pistas» del juego: los cinco interruptores activados al abrir; plegarlo no cambia ninguno; sigue plegado al cambiar de pista, de archivo y de pantalla. Sin 3D se ven el aviso y el panel.
- [x] 2.5 Aspecto de las dos pantallas: a 1440 por 820 se ven sin desplazar el minimapa, la autopista a todo el ancho, los controles y el botón de volver. Es aspecto y no lleva test previo: se comprueba en el navegador.

## 3. Sonido en la página

- [ ] 3.1 Entrada y salida: listas con lo conectado, lo elegido y lo que no está conectado; mandan `setInput` y `setOutput`; los nombres con dos espacios no cambian. Con el puente `null` no se ve nada de Sonido en ninguna pantalla.
- [ ] 3.2 Controles de la guitarra en las dos pantallas: «Escuchar mi guitarra» encendido, apagado y desactivado según el estado; el volumen manda enteros de 0 a 100 y tiene el mismo valor en las dos; el nivel sigue a `inputLevel` también con la guitarra apagada; volver a la preparación no manda ninguna orden sobre la guitarra.
- [ ] 3.3 Plugin: lista con nombre y formato, «Sin plugin» y «Elige un plugin» si no está disponible; mientras carga se dice; el botón de su ventana solo se activa con un plugin listo.
- [ ] 3.4 Avisos: el texto de cada código, con el nombre si lo lleva; se ven en las dos pantallas y desaparecen al salir del estado; el del permiso dice Ajustes del Sistema, Privacidad y seguridad, Micrófono. Ninguno impide pasar al juego ni para la canción.
- [ ] 3.5 Panel de pistas recordado: se aplica `tracksPanelOpen` del primer estado y no de los siguientes; plegar y desplegar manda `setTracksPanelOpen` una vez.
- [ ] 3.6 Medida de imágenes: con la canción en marcha manda `reportFrames` cada segundo, con las que tardan más de 25 ms; en pausa, en la preparación o sin puente, nada.

## 4. Motor y ajustes

- [x] 4.1 `AudioEngine` sin plugin: silencio al empezar; al encender, la entrada sale por los dos canales con el volumen; 0 % es silencio; tope de ±1; nivel de entrada también apagado; un bloque mayor que el preparado sale en silencio; el callback no reserva memoria.
- [x] 4.2 `AudioEngine` con plugin: con entrada 0,8, un plugin que baja a la mitad y volumen al 50 %, el plugin recibe 0,8 y sale 0,2; plugins mono y estéreo; cambiarlo y quitarlo con el audio en marcha; se prepara otra vez si cambia la frecuencia o el bloque; se rechaza uno sin entrada; cuenta los bloques que tardan más de lo que duran.
- [x] 4.3 `SettingsStore`: guarda y lee todos los campos; sin archivo o con uno dañado da los de la primera vez, con volumen 50 y panel desplegado; la marca de plugin pendiente queda en disco al momento; no hay campo para la guitarra encendida.

## 5. SoundController

- [ ] 5.1 Dispositivos: la primera vez no abre nada y avisa; elegir entrada y salida las abre con la guitarra apagada; una opción por canal; 64 muestras o el tamaño admitido siguiente (128 con 128 y 256); respeta 44100 Hz; cambiar apaga la guitarra; error al abrir; se recuerdan al reiniciar.
- [ ] 5.2 Interfaz que falta: al arrancar sin ella avisa y no abre otra; al desenchufarla apaga la guitarra y avisa de la entrada, la salida o las dos; al volver la recupera con la guitarra apagada.
- [ ] 5.3 Permiso y acople: permiso denegado al elegir y al arrancar, sin poder encender la guitarra; aviso de acople solo con el micrófono y los altavoces del Mac a la vez, no con auriculares ni con una interfaz.
- [ ] 5.4 Plugins: lista; elegir, quitar y abrir la ventana; si falla o es un instrumento, sigue el anterior y avisa; si se eligen dos seguidos, vale el último; el sonido del plugin vuelve al reiniciar.
- [ ] 5.5 Plugin al arrancar: ya no está; falla; quedó pendiente dos arranques seguidos, siendo el guardado y siendo otro; volver a elegirlo lo intenta con su sonido guardado.
- [ ] 5.6 Volumen, panel y medidas: el volumen se ajusta al margen y se guarda medio segundo después; se guarda el panel; el nivel sale cada 60 ms, al menos 30 veces en 2 segundos, y termina en 0 al cerrar la entrada; las medidas suman imágenes y cortes, y se ponen a cero al copiarlas y al cambiar de interfaz o de plugin.

## 6. App para Mac

- [ ] 6.1 `PluginHost` real: con el VST3 de prueba, lo encuentra, lo carga, procesa y recupera su valor guardado; un archivo que no es un plugin da un error sin cerrar la app. Filtro de la lista: AudioUnit de efecto que no son de Apple, y VST3.
- [ ] 6.2 Ventana, `Bridge` y servidor de la página: cada archivo de `ui/dist` se sirve con su tipo y uno que no existe da error. La app de Linux compila y abre la página.
- [ ] 6.3 Adaptadores de Mac: `AudioDevices`, aparato interno y auriculares, permiso con AVFoundation, límite de WebKit y menú «Copiar medidas». Sin test previo, porque dependen de macOS: se comprueba que compilan y que la app no usa otro aparato si falta el elegido.
- [ ] 6.4 `app-mac.yml`: tests, app universal, firma ad hoc y zip. Se comprueba que el ejecutable contiene arm64 y x86_64 y que lleva el texto del permiso de micrófono. Se actualiza el `README.md`: cómo descargarla, abrirla y compilarla, y las dos pantallas.

## 7. Comprobación

- [ ] 7.1 Recorrido en el navegador con `demo.gp`: preparación, juego, volver y cambiar de pista y de archivo, con guitarra y batería, sin errores en la consola y sin nada de Sonido.
- [ ] 7.2 **Prueba de David, con el instrumento:** en su Mac, con la M-Audio y ToneGrid:
  - La primera vez pide entrada y salida, y no suena nada hasta encender la guitarra.
  - Al cerrar y abrir, la interfaz, ToneGrid con su sonido, el volumen y el panel están como los dejó, con la guitarra apagada.
  - Elegir el micrófono y los altavoces del Mac da el aviso de acople; con auriculares, no.
  - Desenchufar la interfaz tocando da el aviso y la canción sigue; al enchufarla, vuelve.
  - Con el permiso de micrófono quitado, la app explica dónde se activa.
  - Tras 5 minutos de canción tocando con ToneGrid, «Copiar medidas» da 300 segundos o más, 59 imágenes por segundo o más y 0 cortes.
