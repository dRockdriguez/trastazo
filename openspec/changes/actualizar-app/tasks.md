# Tasks

Cada tarea se hace con TDD, un comportamiento cada vez: test que falla, código mínimo y limpieza. Está terminada cuando pasan sus tests y todos los anteriores: en `ui/`, `npm test`, `npm run lint` y `npm run typecheck`; en `desktop/`, `ctest`; en `scripts/`, `node --test scripts/*.test.mjs`.

Ninguna tarea pide tocar el instrumento; la 5.1 y la 5.3 las hace David.

## 1. Comprobar Sparkle en un Mac

- [x] 1.1 **Lo primero, antes de cualquier otra.** Prueba desechable, fuera del repositorio: dos versiones de una app firmada ad hoc con `package-mac.sh`, con Sparkle 2.11.2 y una clave EdDSA generada para la prueba, instaladas en Aplicaciones desde un `.dmg` con cuarentena y un anuncio servido en local. Se comprueba que la vieja se sustituye y se vuelve a abrir; que un `.dmg` cambiado o firmado con otra clave se rechaza; si basta `codesign --deep`; y si macOS pide «Gestión de apps» u otro permiso. Se anota el resultado en `design.md`. Si no funciona, se para y se pregunta a David.

## 2. Clave

- [x] 2.1 **David:** genera la clave con `generate_keys` de Sparkle, guarda la privada en el secreto `SPARKLE_PRIVATE_KEY` del repositorio, conserva una copia fuera de GitHub y pasa la clave pública (no la privada). Puede hacerse en cualquier momento; hace falta antes de fusionar.
- [x] 2.2 `desktop/sparkle-public-key.txt` con la clave pública de David. Es configuración: se comprueba que la app compilada la lleva en `SUPublicEDKey`.

## 3. App

- [x] 3.1 `UpdateController` y `UpdateProtocol`, con una fuente falsa: responde el estado al pedirlo y al cambiar; con versión nueva la lleva y sin ella, `null`; un fallo de la comprobación no cambia nada; los errores de solo lectura y de traslado ponen `needsMove`; `showUpdate` abre la actualización; sin fuente (Windows y Linux) nunca hay nada. Ejemplos `update-state.json` y `update-commands.json`.
- [x] 3.2 Aviso en la página: en la preparación, con número y «Actualizar», que manda `showUpdate`; sin versión o en el navegador, nada; si llega con el juego abierto, se ve solo al volver; con `needsMove`, explica que hay que moverla a Aplicaciones y «Tocar» sigue funcionando. Con `update-bridge.ts`, `update-notice.ts`, su hoja de estilos y lo mínimo en `screen.ts`.
- [x] 3.3 Sparkle en la app: `CMakeLists.txt` (descarga, framework, `Info.plist`, `TRASTAZO_FEED_URL`, licencia), `Updater_mac.mm`, `Bridge` y «Buscar actualizaciones…» en `Main.cpp`. Es adaptador y configuración, sin test previo: se comprueba que `ctest` pasa, que la app es universal con el framework y que `codesign --verify --deep --strict` acepta el instalador.
- [ ] 3.4 Comprobar en un Mac, con dos compilaciones, la clave de prueba y un anuncio local: aviso con la nueva y nada con la última (criterio 1); nada en el juego (2); no se descarga nada sin confirmar y vuelve a avisar tras «Recordármelo», cerrar y «No instalar esta versión» (3); sin internet abre sin errores y el menú lo dice (5); descarga cortada y archivo no auténtico no se instalan (6); abierta desde el `.dmg`, lo explica al abrir y desde el menú (8); la ventana sale en español, con las novedades y sin casilla automática; y con un vídeo sin guardar, pregunta antes de cerrarse.
  - Probado en el Mac de David el 31 de diciembre de 2026: criterios 1, 2, 3, 5, 6 y 8. Sin probar: «No instalar esta versión» y el vídeo sin guardar.

## 4. Publicación

- [x] 4.1 `scripts/publish-appcast.mjs`, con un `gh` falso: anuncia número, dirección, firma, tamaño, sistema mínimo y novedades (con caracteres especiales); crea la versión `appcast` como de prueba y no última si falta; no anuncia si falta la firma, no corresponde a la clave pública, no está subido el `.dmg`, es borrador o de prueba, o es más vieja que la anunciada; en esos casos el anuncio anterior queda igual; repetir la misma versión lo sustituye (criterio 7).
- [x] 4.2 `app-mac.yml`: firma al publicar, el secreto solo en ese paso, y anuncia después de subir el instalador; `paths` incluye lo nuevo. Es configuración: se comprueba lanzando «App para Mac» a mano en la rama. `app-windows.yml` no cambia y se comprueba que la app de Windows compila, pasa los tests y no enseña nada de actualizaciones.
- [x] 4.3 `README.md`: actualizar desde la app, que la primera versión con esto se instala a mano, que no se borra la versión `appcast`, que las novedades salen de la descripción, y qué hacer si se pierde la clave.

## 5. Comprobación de David

- [ ] 5.1 **David:** tras fusionar, publica una versión y la instala a mano.
- [ ] 5.2 Publicar lo necesario para que exista una segunda versión (la crea David) y comprobar que, mientras solo tiene el instalador de Windows o ninguno, no se ofrece, y que después sí (criterio 7 en GitHub de verdad).
- [ ] 5.3 **David:** actualiza desde la app y dice si se conservan la interfaz, el plugin con su sonido y los volúmenes (criterio 4).
