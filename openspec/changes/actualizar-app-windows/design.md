## Context

La app de Mac ya se actualiza con Sparkle. `UpdateController`, `UpdateProtocol` y el aviso de la página son portables; Windows usa `Updater_none.cpp`. Se desarrolla en un Mac: lo de Windows solo se compila y prueba en GitHub Actions (`app-windows.yml`).

Leído en el código de WinSparkle 0.9.4 (la última, julio de 2026), **sin probarlo**:

- `signatureverifier.cpp`: la firma es Ed25519 sobre el archivo entero, con la clave pública de 32 bytes en base64. Es el formato de Sparkle. `winsparkle-tool` acepta la clave privada como semilla de 32 bytes o en el formato antiguo de 96.
- Sin clave pública válida, **instala sin comprobar nada**.
- No tiene una comprobación silenciosa: `win_sparkle_check_update_without_ui` abre la ventana si hay versión nueva.
- Si no se desactiva la comprobación automática, pide permiso con una ventana propia la segunda vez que se abre la app.
- La descripción del anuncio se enseña como HTML, no como Markdown.
- Elige el `enclosure` por `sparkle:os`. Una dirección sin HTTPS solo se anota en el registro, así que se puede probar con un servidor local.
- Lanza el instalador con `ShellExecuteEx` sin argumentos, salvo que la app lo haga ella (`user_run_installer_callback`), y después pide cerrar la app (`shutdown_request_callback`).
- Su ventana tiene «Omitir esta versión» y «Recordármelo», y no tiene casilla para instalar sin preguntar. Las comprobaciones manuales ignoran lo omitido.
- El paquete de la publicación trae la DLL de x64, `winsparkle-tool.exe` y `COPYING`. La DLL no depende de las bibliotecas de Visual C++ (mirado en sus importaciones).

## Goals / Non-Goals

**Goals:**

- Que lo que decide qué se ofrece y qué se anuncia se pruebe en el Mac.
- No cambiar el anuncio de Mac, `app-mac.yml`, `ui/` ni el protocolo con la página.

**Non-Goals:** arm64, actualizaciones parciales, ventana de actualización propia.

## Decisions

### Primero, la firma

La tarea 1.1 se hace antes que nada, en un Windows de GitHub, con la clave real y sin crear etiquetas, versiones ni artefactos. Es un trabajo temporal en `app-windows.yml` de la rama, lanzado con `gh workflow run app-windows.yml --ref <rama>` (un workflow nuevo no se puede lanzar así si no está en `main`); se quita antes del pull request. Comprueba tres cosas:

1. `winsparkle-tool public-key` con el secreto da la clave de `desktop/sparkle-public-key.txt`.
2. `winsparkle-tool sign` de un archivo cualquiera y `verify` con esa clave pasan; con un byte cambiado, no.
3. La DLL, desde un programa mínimo con un anuncio en `127.0.0.1` y `win_sparkle_check_update_with_ui_and_install` (no pide pulsar nada), entrega el archivo firmado a `user_run_installer_callback`, y con el cambiado llama a `error_callback`.

La clave privada va a un archivo de `RUNNER_TEMP` que se borra en el mismo paso, y no se sube ni se escribe en el registro. Si algo falla, se para y se pregunta a David.

**Resultado (31 de diciembre de 2026, [ejecución 52987043398](https://github.com/dRockdriguez/trastazo/actions/runs/52987043398)): las tres comprobaciones pasan.** La clave pública es la misma, `winsparkle-tool` verifica el archivo firmado y rechaza el cambiado, y la DLL entrega el primero a `user_run_installer_callback` y con el segundo llama a `error_callback`.

### Quién hace qué

WinSparkle no puede mirar sin abrir su ventana, así que:

- **Aviso del arranque:** la app descarga `appcast-windows.xml` ella misma, en otro hilo. `UpdateFeed` (portable) lo lee y compara números por partes (0.10.0 es más que 0.9.1); solo ofrece un `enclosure` de Windows con dirección y firma. Un fallo, o un anuncio que no se entiende, es `UpdateFailure::other`: no se enseña nada.
- `FeedUpdateSource` (portable) implementa `UpdateSource` con dos funciones inyectadas: descargar y enseñar la actualización.
- **Novedades, descarga, errores e instalación:** `win_sparkle_check_update_with_ui`, al pulsar «Actualizar» o «Buscar actualizaciones…». A la vez se vuelve a mirar el anuncio, para que el aviso quede al día.
- `Updater_windows.cpp` es el único archivo que conoce WinSparkle. Antes de `win_sparkle_init`: idioma `es`, nombre y versión, dirección, clave pública y `win_sparkle_set_automatic_check_for_updates(0)`. Si `win_sparkle_set_eddsa_public_key` no devuelve 1, no hay fuente.

**Alternativas descartadas:** dejar que WinSparkle mire al arrancar (abriría su ventana, quizá mientras se toca); descargar e instalar sin WinSparkle (reescribe la ventana, la firma y los errores).

### Cerrar e instalar

Con `user_run_installer_callback`, la app solo apunta el instalador descargado y devuelve 1. `shutdown_request_callback` llama, en el hilo de mensajes, a `systemRequestedQuit`, así que el vídeo sin guardar se pregunta como al cerrar la ventana. Al final de `shutdown()`, ya cerrado todo, se llama a `win_sparkle_cleanup` y se ejecuta el instalador con `/VERYSILENT /SUPPRESSMSGBOXES /NORESTART /RELAUNCH`. Si se cancela el cierre, se instalará al cerrar la app, como en Mac. Ese último paso es `finishUpdates`, de `Updater.h`, que en Mac y Linux no hace nada.

`Trastazo.iss` añade una entrada `[Run]` que vuelve a abrir la app solo en silencio y con `/RELAUNCH`: la prueba del instalador y una instalación silenciosa a mano no la abren. Instala además `WinSparkle.dll`, su `COPYING` y el `COPYING.expat` del mismo paquete (solo si la DLL está junto al ejecutable: así el instalador con ASIO no lleva nada), y al desinstalar borra la clave del registro de WinSparkle.

### Compilación

- WinSparkle 0.9.4 con FetchContent, `URL_HASH SHA256=6037df37fc263bd1650a1c4949681a9d40ffe991d01f35892a406cb5d103c976`, solo `if(WIN32 AND NOT TRASTAZO_ASIO)`. Con ASIO se compila `Updater_none.cpp`.
- `TRASTAZO_FEED_URL` (por sistema) y `TRASTAZO_SPARKLE_PUBLIC_KEY` sirven también en Windows, para probar en local.

### Anuncio y publicación

En la misma versión fija `appcast` hay un archivo por sistema: `appcast.xml` (Mac, sin cambios) y `appcast-windows.xml`. **Alternativa descartada:** un archivo con las dos entradas, que obliga a los dos workflows a leerlo y reescribirlo, y el segundo pisaría al primero.

- El trabajo de compilación firma `Trastazo-Setup.exe` con `winsparkle-tool`, solo en etiquetas, como hace Mac: secreto solo en ese paso y `continue-on-error`.
- `publish` sube el instalador y después llama a `publish-appcast.mjs`, que distingue el sistema por el nombre del instalador. Para Windows pone `sparkle:os="windows-x64"` y las novedades en HTML, convertidas con la API de Markdown de GitHub (`gh api markdown`).
- Cada `publish` tiene su grupo de concurrencia (`publish-appcast` y `publish-appcast-windows`). Con el mismo grupo en los dos, GitHub podría cancelar uno que esté esperando.
- La única escritura compartida es crear la versión `appcast`: si `gh release create` falla porque la otra se ha adelantado, se vuelve a consultar y se sigue. Subir archivos con nombres distintos no choca.

### Probar sin publicar

- **En el Mac:** lectura del anuncio, fuente, publicación con un `gh` falso.
- **En GitHub:** `scripts/test-windows-update.mjs` genera con Node una clave desechable, cuya parte privada no sale de la memoria, compila dos versiones con anuncio en `127.0.0.1` (la actual y la 9.9.9), instala la vieja, comprueba el aviso, pulsa «Actualizar», abre el menú con UI Automation, lee y pulsa la ventana de WinSparkle con Win32 (UI Automation no ve sus controles) y comprueba que se abre la nueva con los volúmenes y la biblioteca. Se ejecuta a mano y al fusionar, nunca en etiquetas, para que no pueda bloquear una publicación, y después de guardar el instalador bueno. El servidor local va en un hilo aparte y el anuncio sale de `desktop/protocol/appcast-windows.xml`. Lo que comparte con la prueba del instalador está en `scripts/windows-app.mjs`.

### Dudas menores resueltas

- Menú: un menú «Trastazo» delante de «Medidas», con «Buscar actualizaciones…», como en Mac.
- «Omitir esta versión» de WinSparkle vale como «para luego», como se decidió en Mac.
- `/VERYSILENT` y no `/SILENT`: no se ve ni la barra de progreso del instalador.
- Tras descargar, WinSparkle pide pulsar otra vez para instalar, como Sparkle. Se deja.

## Risks / Trade-offs

- **Windows puede avisar o bloquear** al no ir firmada la app (SmartScreen, Control inteligente de aplicaciones). No se puede probar en GitHub. → Lo mira David en la 5.3; la issue ya lo recoge.
- **El instalador encuentra la app aún abierta.** → Se lanza al final del cierre, e Inno cierra lo que use los archivos. Lo comprueba la prueba de actualización.
- **Pulsar la ventana de WinSparkle desde un test puede fallar a veces.** → No se ejecuta al publicar.
- **WinSparkle instala sin comprobar si no tiene clave.** → Sin clave válida no se crea la fuente.
- **Las compilaciones con anuncio local** no deben acabar en el artefacto. → El instalador bueno se guarda antes.
- **Antes de la primera publicación no hay anuncio:** el menú dirá que no ha podido comprobarlo.
- **Una app compilada a mano** lleva la 0.1.0 y se le ofrecerá la publicada. → Aceptado, como en Mac.
