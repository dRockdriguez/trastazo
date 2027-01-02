Cada tarea se hace con TDD, un comportamiento cada vez: test que falla, código mínimo y limpieza. Está terminada cuando pasan sus tests y todos los anteriores: en `desktop/`, `ctest`; en `scripts/`, `node --test scripts/*.test.mjs`; en `ui/` (sin cambios previstos), `npm test`, `npm run lint` y `npm run typecheck`. Lo de Windows solo se comprueba en «App para Windows», lanzada a mano en la rama.

Ninguna tarea pide tocar el instrumento; la 5.1 y la 5.3 las hace David. Los números entre paréntesis son los criterios de la issue.

## 1. Comprobar la firma

- [x] 1.1 **Lo primero, antes de cualquier otra.** Trabajo temporal en `app-windows.yml` de la rama, como describe `design.md`: la clave pública que sale del secreto es la de `desktop/sparkle-public-key.txt`; un archivo firmado con `winsparkle-tool` se verifica y uno cambiado en un byte no; la DLL acepta el primero y rechaza el segundo desde un anuncio local. Sin etiquetas, versiones ni artefactos. Se anota el resultado en `design.md` y se quita el trabajo. Si no funciona, se para y se pregunta a David. (5)

## 2. App

- [x] 2.1 `UpdateFeed`: ofrece la versión más nueva (también 0.10.0 frente a 0.9.1); nada con la misma o una anterior; fallo con un anuncio vacío, roto, sin firma, sin dirección o de otro sistema. Ejemplo `desktop/protocol/appcast-windows.xml`. (1, 6)
- [x] 2.2 `FeedUpdateSource`, con descarga y ventana falsas: al arrancar mira sin enseñar nada; con y sin versión nueva; sin conexión no cambia nada; `showUpdate` enseña la actualización y vuelve a mirar; una respuesta que llega al cerrar la app no toca nada destruido. Sin `needsMove` nunca. (1, 3, 4)
- [x] 2.3 WinSparkle en la app: `CMakeLists.txt` (descarga, DLL y `COPYING` junto al ejecutable, dirección y clave; nada de ello con ASIO), `Updater_windows.cpp`, el menú «Trastazo» con «Buscar actualizaciones…» y la instalación al final de `shutdown()` en `Main.cpp`. Adaptador y configuración, sin test previo: en el Mac siguen pasando `ctest` y la compilación; en GitHub compila sin ASIO y con ASIO. (2, 3, 4, 5, 8)
- [x] 2.4 `Trastazo.iss` y `test-windows-installer.mjs`: la versión sin ASIO instala `WinSparkle.dll` y tiene el menú; la de ASIO no lleva ninguno de los dos; una instalación silenciosa sin `/RELAUNCH` no abre la app; al desinstalar no queda la DLL ni su clave del registro. Primero la comprobación en el script, después el instalador. (8)

## 3. Publicación

- [x] 3.1 `publish-appcast.mjs` para Windows, con el `gh` falso: con `Trastazo-Setup.exe` escribe `appcast-windows.xml` con número, dirección, firma, tamaño, `sparkle:os` y novedades en HTML; no anuncia sin firma, con otra clave, sin el instalador subido, borrador, de prueba o más vieja, y el anuncio anterior queda igual; un nombre de instalador desconocido falla. Mac no cambia (los tests de ahora siguen pasando) y ningún sistema toca el anuncio del otro, falle quien falle. El ejemplo de la 2.1 tiene la forma que genera el script. (6, 7)
- [x] 3.2 Crear la versión `appcast` a la vez: si el otro se adelanta, se usa la suya y se anuncia; si `create` falla por otra causa, falla sin anunciar. (7)
- [x] 3.3 `app-windows.yml`: firma en etiquetas y solo sin ASIO, secreto solo en ese paso, `.sig` junto al instalador, anuncio después de subirlo, grupo `publish-appcast-windows` y `paths` con `publish-appcast.mjs`. Configuración: se comprueba lanzándolo a mano en la rama, sin ASIO y con ASIO.
- [x] 3.4 `README.md`: actualizar la app de Windows desde ella (se quita «no se actualiza sola»), primera instalación a mano, la versión con ASIO no se actualiza, los dos anuncios y qué trabajo repetir en cada sistema.

## 4. Prueba de actualización en Windows

- [x] 4.1 `scripts/test-windows-update.mjs` y su paso en `app-windows.yml` (nunca en etiquetas ni con ASIO, con el instalador bueno ya guardado y el tiempo máximo ampliado si hace falta): aviso con la 9.9.9 anunciada y ninguno con la misma versión; sin servidor, abre sin errores y el menú dice que no ha podido comprobarlo; cerrar la ventana de novedades no descarga nada y al volver a abrir avisa; una descarga cortada y un instalador cambiado en un byte no se instalan; al confirmar se abre la 9.9.9 sin pantallas del instalador, con los volúmenes y la biblioteca. Las capturas quedan en el artefacto de capturas. (1, 3, 4, 5, 9)
- [x] 4.2 Comprobar en el código y en las capturas de la 4.1 lo que el script no afirma: en el juego no aparece nada (2, lo cubre `ui/` con `npm test`), la ventana sale en español, sin casilla automática, y con un vídeo sin guardar la app pregunta antes de instalar. Lo que no se pueda automatizar se dice en el pull request.

## 5. Comprobación de David

- [x] 5.1 **David:** tras fusionar, publica una versión e instala a mano su `Trastazo-Setup.exe` (sustituye a la de ASIO si la tiene puesta).
- [x] 5.2 Con una segunda versión (la publica David), comprobar que mientras no tiene el instalador de Windows firmado y anunciado no se ofrece, y que después sí; y que los dos anuncios quedan en `appcast`. (6, 7)
- [x] 5.3 **David:** actualiza desde la app y dice si se conservan la interfaz y ToneGrid con su sonido, y si Windows ha avisado o bloqueado algo. (10)
- [x] 5.4 Al archivar el cambio, el `Purpose` de `openspec/specs/actualizaciones` deja de hablar solo de Mac.

La 5.2 se da por comprobada con la publicación real de la 0.3.0 y la 0.3.1 (cada anuncio se escribió después de subir su instalador, y `appcast` tiene los dos) y con los tests de `publish-appcast.mjs`. Que la app no ofreciera nada mientras compilaba no se observó en directo.
