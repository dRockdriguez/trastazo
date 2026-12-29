# Tasks

Cada tarea se hace con TDD, un comportamiento cada vez: test que falla, código mínimo y limpieza. Está terminada cuando pasan los tests de los comportamientos que nombra y todos los anteriores: en `ui/`, `npm test`, `npm run lint` y `npm run typecheck`; en `desktop/`, `ctest`; en `scripts/`, `node --test scripts/*.test.mjs`.

El grupo 1 se prueba entero en Linux. Solo la 4.2 exige que David pruebe con el instrumento.

## 1. Lógica común

- [x] 1.1 `system` en `soundState`: sale en el estado y en el ejemplo `sound-state.json`, que leen los dos lados. Los avisos del permiso y del acople hablan de Windows con `'windows'`; con `'mac'` no cambian.
- [x] 1.2 `JuceAudioDevices` con familias inyectadas, dentro de los tests: con una familia de un solo modo hace lo de ahora; con dos, las listas juntan los aparatos con el sufijo de su familia, y al abrir uno se usa el suyo.
- [ ] 1.3 Elegir el modo: 64 muestras o el tamaño siguiente; exclusivo con 128 frente a compartido con 480; compartido si empatan; compara en tiempo si las frecuencias son distintas; si el mejor no se abre, el siguiente; si no se abre ninguno, el error de siempre.
- [ ] 1.4 ASIO conectado: no sale un driver que no se abre o no tiene canales; se comprueba al arrancar, al avisar WASAPI y al pararse el abierto; el que está en uso no se comprueba; al desenchufarlo desaparece y al volver, reaparece.
- [ ] 1.5 `sharesBothSides` en `SoundController`: elegir una entrada ASIO pone la salida; elegir una salida ASIO pone la primera entrada o conserva el canal; pasar un lado a un aparato normal deja el otro sin elegir, con su aviso; al desenchufar la interfaz avisa, apaga la guitarra y no abre otra; con aparatos normales no cambia nada.
- [ ] 1.6 Funciones puras de Windows: micrófono y altavoces internos frente a USB, Bluetooth, auriculares y HDMI; permiso denegado con `Deny` en cualquiera de los cuatro valores, y no con `Allow` o sin valores; −1 cortes cuenta como 0.

## 2. App en Windows

- [ ] 2.1 `CMakeLists.txt` para Windows y `app-windows.yml` con compilación y tests, con el disparador temporal de la rama. Es configuración y no lleva test previo: se comprueba que los tests de `desktop/` pasan en Windows, incluida la carga del VST3 de prueba, y que un test que falla hace fallar el workflow.
- [ ] 2.2 `Platform_windows.cpp` y las familias WASAPI y ASIO reales: descripción de los aparatos, permiso y cortes. Son adaptadores sin test previo: se comprueba que compilan con `TRASTAZO_ASIO` y sin ella.
- [ ] 2.3 Ventana: datos de WebView2 en su carpeta y menú «Medidas» dentro de la ventana. Es aspecto y configuración: se comprueba en Linux que «Copiar medidas» copia y que la página ocupa el resto, y en Windows, que la carpeta se crea donde toca.

## 3. Instalador y publicación

- [ ] 3.1 `Trastazo.iss` y su prueba en `app-windows.yml`: instala en silencio, con WebView2 quitado si se puede; están el acceso y la entrada de la lista de aplicaciones; la app sigue abierta y la página ha cargado; al desinstalar no queda el programa y se conservan los ajustes.
- [x] 3.2 `scripts/publish-installer.sh`, con un `gh` falso: crea la versión si no existe; si existe, solo sube; si otro la crea a la vez, sigue y sube; cualquier otro error lo hace fallar; al repetirlo, sustituye el instalador.
- [ ] 3.3 Los dos workflows publican con ese script, y el número de la etiqueta llega a la app y al instalador de Windows. Es configuración: se comprueba que «App para Mac» sigue pasando, lanzado a mano en la rama, y que el ejecutable de Windows lleva el número que se le da.
- [ ] 3.4 Versión con ASIO: casilla al lanzar a mano, instalador cifrado que dura 1 día, y nunca desde una etiqueta. Es configuración: se comprueba que lo cifrado se abre con la clave privada, que no se sube nada sin cifrar y que la versión normal no lleva ASIO.

## 4. Documentación y comprobación

- [ ] 4.1 `README.md`: instalarla en Windows, el aviso por no ir firmada, el modo exclusivo y publicar los dos instaladores. `AGENTS.md`: lanzar `app-windows.yml` a mano si se toca algo propio de Windows, y Mac primero deja de ser una suposición. Se quita el disparador temporal. Se comprueba que `app-windows.yml` ha pasado en el último cambio de la rama.
- [ ] 4.2 **Prueba de David, con el instrumento**, en su PC, con las dos versiones:
  - Con ASIO, la guitarra suena por la interfaz ASIO y por un aparato normal. Sin ASIO, suena por un aparato normal y no aparece ninguno de ASIO (criterio 4).
  - ToneGrid en VST3 carga, abre su ventana y recuerda su sonido (criterio 6).
  - Al desenchufar la interfaz, avisa, apaga la guitarra y no pasa a otra (criterio 7).
  - Tras 5 minutos tocando con ToneGrid, «Copiar medidas» da 59 imágenes por segundo o más y 0 cortes, con ASIO y sin él (criterio 10).
  - Toca con ASIO y sin él en su interfaz, y dice si nota el retardo (criterio 11).
