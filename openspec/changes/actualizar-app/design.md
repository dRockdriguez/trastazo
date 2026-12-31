# Design

## Context

La app de Mac se firma ad hoc (`scripts/package-mac.sh`), se compila con CMake y se publica con `app-mac.yml`, en paralelo con `app-windows.yml`, a la misma versión de GitHub mediante `scripts/publish-installer.sh`. David crea la versión en la web, así que es «la última» antes de tener instaladores. Todavía no hay ninguna versión pública. En el equipo solo hay Command Line Tools y CMake.

Leído en el código de Sparkle (rama 2.x, diciembre de 2026) y en su documentación, **sin probarlo en un Mac**:

- Con la app firmada ad hoc, el firmado de la nueva no coincide con el de la vieja; `SUUpdateValidator` la acepta si la firma EdDSA es válida y el firmado ad hoc de la nueva está íntegro.
- Abierta desde un volumen de solo lectura o trasladada por macOS, Sparkle falla antes de pedir el anuncio, con `SURunningFromDiskImageError` (1003) o `SURunningTranslocated` (1005).
- Las comprobaciones de fondo ignoran una versión descartada con «No instalar esta versión».
- El botón «Recordármelo» se oculta si `SUEnableAutomaticChecks` no está activado.

## Goals / Non-Goals

**Goals:**

- Que lo que decide qué se ve y qué se anuncia se pruebe en Linux, sin Sparkle.
- Tocar poco los archivos compartidos (`screen.ts`, `CMakeLists.txt`); hay otro cambio en marcha sobre ellos. `style.css` y el motor de audio no se tocan.

**Non-Goals:**

- Windows, actualizaciones parciales (deltas), firmar el anuncio además del instalador, cambiar la clave.

## Decisions

### Primero, la prueba real

La tarea 1.1 comprueba en un Mac que Sparkle actualiza una app ad hoc con clave EdDSA, antes de escribir nada más. Usa una clave desechable generada al vuelo (nunca la de David) y un anuncio servido en el propio Mac. Si falla, se para y se pregunta a David.

**Resultado (31 de diciembre de 2026, macOS 27.2.1):** funciona. Con una app mínima firmada ad hoc con `package-mac.sh` (`--deep` basta) y Sparkle 2.11.2 instalando sin preguntar:

- La versión 1 se sustituyó por la 2 en Aplicaciones y se volvió a abrir; la firma quedó íntegra y sin cuarentena.
- El `.dmg` cambiado en un byte y el firmado con otra clave se rechazaron (error 4005) y siguió la 1.
- No se informó de ningún permiso de macOS.

No se probó la primera aprobación de Gatekeeper (la marca de cuarentena se puso ya aprobada) ni la ventana estándar de Sparkle: quedan para la 3.4 y la 5.3.

### Sparkle

- Paquete oficial `Sparkle-2.11.2.tar.xz` con FetchContent, `SHA256=5bf1bedbee125ed4de7fa2499969976ba5bd8e2a5bd0c2e3a6ad8757178ac528`, solo `if(APPLE)`. No hace falta Xcode.
- Se copia `Sparkle.framework` en `Contents/Frameworks` conservando los enlaces simbólicos, con `rpath` `@executable_path/../Frameworks`. Su licencia va en los recursos.
- Se mantiene `codesign --force --deep --sign -`. La documentación desaconseja `--deep` por los servicios XPC de apps aisladas, que no es el caso: la 1.1 lo confirma.
- La dirección del anuncio se puede cambiar al compilar (`TRASTAZO_FEED_URL`) para probar en local.

`Info.plist`:

| Clave | Valor | Por qué |
| --- | --- | --- |
| `SUFeedURL` | el anuncio | |
| `SUPublicEDKey` | la de `desktop/sparkle-public-key.txt` | Un solo sitio para la app y el workflow |
| `SUEnableAutomaticChecks` | sí | Sin preguntar permiso y con el botón «Recordármelo» |
| `SUAllowsAutomaticUpdates` | no | Quita la casilla de actualizar sin preguntar |
| `SUVerifyUpdateBeforeExtraction` | sí | Comprueba la firma antes de abrir el instalador |
| `CFBundleDevelopmentRegion`, `CFBundleLocalizations` | `es` | Sin ellas, la ventana de Sparkle sale en inglés |

No se envía ningún dato del equipo (sin `SUEnableSystemProfiling`).

### Quién hace qué

- **Aviso:** al arrancar, `checkForUpdateInformation`, que no enseña nada ni descarga. El delegado rechaza las comprobaciones de fondo de Sparkle (`updater:mayPerformUpdateCheck:`), así que no abre ventanas solo.
- **Novedades, descarga, errores e instalación:** «Actualizar» y «Buscar actualizaciones…» llaman a `checkForUpdates`, con la ventana estándar de Sparkle, ya traducida. Cubre «estás al día», «no se ha podido comprobar», la descarga cortada y el archivo no auténtico, y con `didFindValidUpdate` actualiza también el aviso.
- **Descartar:** antes de arrancar Sparkle se borran `SUSkippedVersion`, `SUSkippedMajorVersion` y `SUSkippedMajorSubreleaseVersion`.
- **Fuera de Aplicaciones:** los errores 1003 y 1005 de la comprobación del arranque ponen `needsMove`. El texto de la preparación es propio; el del menú, el de Sparkle. El aviso sale al abrir aunque no haya versión nueva, porque desde ahí no se puede saber.
- **Cerrar:** Sparkle pide salir como Cmd+Q, así que pasa por `systemRequestedQuit` y el vídeo sin guardar se pregunta. Si se cancela, se instalará al cerrar la app.

**Alternativa descartada:** un `SPUUserDriver` propio con la ventana dentro de la página. Da control sobre los botones, pero obliga a reescribir progreso y errores.

**Pendiente de confirmar:** la ventana estándar trae el botón «No instalar esta versión», que la issue no pide y Sparkle no permite ocultar. Recomendación, y lo que describe este plan: dejarlo, funcionando como «para luego». La alternativa es la ventana propia de arriba, con solo «Instalar» y «Luego».

### Página

Capacidad aparte, sin tocar el protocolo de sonido:

- `desktop/src/UpdateController` y `UpdateProtocol`, en `core_sources`, con la fuente de actualizaciones inyectada. `updateState` lleva `version` (texto o `null`) y `needsMove`; `updateCommand` es `requestUpdateState` o `showUpdate`. Ejemplos en `desktop/protocol/`, leídos por los dos lados.
- `desktop/src/Updater_mac.mm` es el único archivo que conoce Sparkle. En Windows y Linux no hay fuente: nunca hay versión ni `needsMove`, y no hay entrada de menú.
- «Buscar actualizaciones…» va en el menú «Trastazo» de la barra de macOS (`setMacMainMenu` con entradas extra).
- `ui/src/update-bridge.ts` y `update-notice.ts`, con su propia hoja de estilos. `screen.ts` solo crea el aviso y lo añade a la preparación.

### Anuncio y publicación

El anuncio (`appcast.xml`) vive en una versión fija de GitHub, con etiqueta `appcast`, marcada como de prueba y nunca como última: `https://github.com/dRockdriguez/trastazo/releases/download/appcast/appcast.xml`.

**Alternativas descartadas:** ponerlo en cada versión y leer `releases/latest/download/appcast.xml` daría error mientras la versión nueva no lo tiene, y para siempre si falla Mac; una rama aparte o GitHub Pages piden más configuración.

Al publicar una etiqueta:

1. `app-mac` (en macOS) firma `Trastazo.dmg` con `sign_update --ed-key-file -`, leyendo el secreto `SPARKLE_PRIVATE_KEY` solo en ese paso, y guarda la firma junto al instalador.
2. `publish` sube el instalador como ahora.
3. `scripts/publish-appcast.mjs` comprueba la firma contra la clave pública de la app (Ed25519 de Node), y que la versión no es borrador ni de prueba ni más vieja que la anunciada; crea la versión `appcast` si falta y sustituye el archivo.

Así un fallo nunca deja anunciado algo incompleto, y `app-windows.yml` y `publish-installer.sh` no cambian: que Windows cree la versión antes no anuncia nada.

El anuncio tiene una sola entrada: número, dirección del `.dmg` de esa etiqueta, firma, tamaño, macOS 12.0 como mínimo y las novedades en Markdown (`sparkle:format="markdown"`). Las novedades son la descripción de la versión en GitHub en ese momento: David puede editarla mientras compila.

## Risks / Trade-offs

- **macOS puede pedir permiso de «Gestión de apps»** para sustituir una app sin equipo de firma. → Se ve en la 1.1; si exige algo que David notaría, se le pregunta.
- **macOS puede volver a pedir el micrófono** tras cada actualización. → Aceptado en la issue.
- **Clave perdida o cambiada:** las apps instaladas no aceptan nada. → Copia de David y reinstalar a mano una vez. La comprobación del paso 3 evita publicar con otra clave.
- **Repetir la publicación de la última versión:** durante unos segundos la firma anunciada no coincide y la app la rechaza. → Aceptado.
- **Antes de la primera versión publicada no hay anuncio:** el menú dirá que no ha podido comprobarlo. Solo pasa en compilaciones sin publicar.
- **Una app compilada a mano** lleva la 0.1.0 y se le ofrecerá la publicada. → Aceptado.
