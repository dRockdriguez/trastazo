## Contexto

Dos partes que no dependen entre sí: la biblioteca, que solo cambia en la interfaz, y la entrada de Sonido, que cambia en la app y en la interfaz.

Hoy los ajustes guardan por separado `input` (audio) y `drums` (MIDI), y las dos cosas están en uso a la vez: `DeviceSession` abre la entrada de audio y `DrumSession`, la batería. El estado de la página lleva `guitarOn` y `drumsOn`, cada uno con su botón.

## Objetivos y no objetivos

Objetivos: los criterios de la issue y los cinco bocetos de `docs/bocetos/`.

No objetivos: lo que dice «Qué queda fuera» en la propuesta. No cambian la detección, la puntuación ni cómo suena cada instrumento, ni el protocolo de la biblioteca.

## Decisiones de Sonido

**Qué entrada está en uso.** Ajustes nuevos `inputKind` (`audio` o `midi`). `input` y `drums` se siguen guardando, para que al volver a cada una estén como estaban. Si falta `inputKind` (ajustes de antes): `audio` si hay `input`; si no, `midi` si hay `drums`; si no, nada. Una versión anterior ignora la clave. Alternativa descartada: una sola entrada guardada con dos formas, que obligaría a convertir los ajustes y olvidaría la otra.

**Quién abre qué.** Con `midi`, `DeviceSession` abre solo la salida y no pide el permiso del micrófono. Con `audio`, `DrumSession` enseña la lista, pero no abre la batería: así la puntuación de batería (que mira si está conectada) no necesita cambios, y la de guitarra tampoco (mira si se está escuchando).

**Protocolo.** El estado lleva `inputKind` y `listening` (en lugar de `guitarOn` y `drumsOn`); `canListen` es «hay entrada y salida en uso, y permiso si es de audio». La orden `setListening` sustituye a `setGuitarOn` y `setDrumsOn`. `setInput` elige una de audio y `setDrums`, una MIDI; las dos listas siguen por separado y la página las junta en dos grupos, así sus identificadores no chocan. Los ejemplos de `desktop/protocol/` se actualizan.

**«Volver a intentarlo».** Con `midi`, si falla la salida, el botón reenvía la salida: reenviar la entrada de audio cambiaría la entrada elegida.

**Nivel con batería.** `DrumInput` apunta, sin reservar memoria ni esperar, la mayor fuerza desde el último `tick`. El controlador manda `max(fuerza / 127, nivel anterior × 0,7)` cada 60 ms y 0 al dejar de usarse. La caída es solo visual: no es un límite de audio.

**Avisos.** Los filtra la app según `inputKind`. Con `midi`, batería no conectada usa `inputMissing` con su nombre, también al abrir; `drumsMissing` desaparece y `drumsFailed` se queda.

**Afinar.** La página lo desactiva con `inputKind: 'midi'`.

**Cortes con batería.** Con una sola entrada ya no se puede encender la guitarra para medir: «Copiar medidas» cuenta los cortes también con la batería encendida.

## Decisiones de la biblioteca

- La rejilla pasa a: franja, cabecera (`«Canciones»`, buscar, ordenar, añadir), carpetas y canciones, y la barra de mover en su propia fila. Una fila propia, y no flotando encima, para que no tape la última canción.
- La franja es el mismo componente que en la preparación, puesto el primero de la biblioteca y con su propio estilo allí. La preparación no cambia.
- La biblioteca vacía mueve los mismos dos controles de añadir al centro: no se duplican.
- Los campos de nombre son el mismo formulario reutilizado. Al repintar la lista no se rehacen, para no perder lo escrito, y el foco vuelve a la carpeta elegida.

## Dudas menores resueltas

1. «Crear subcarpeta» abre el campo bajo la carpeta elegida, y «Renombrar», un campo con su nombre en su sitio; los dos se confirman con Intro o con su botón y Esc los cierra. El menú también se cierra con Esc y al pulsar fuera.
2. Se siguen los textos de los bocetos: «Crear», «Buscar por título o artista», «Pads» (antes «Pieza a asignar») y los dos de la biblioteca vacía.
3. Con texto en la búsqueda o en otra carpeta, la barra cuenta solo lo que se ve; «Cancelar» desmarca esas, igual que «Mover».
4. Quien solo tenía una batería la conserva como entrada al actualizar.
5. «Escuchar mi instrumento» se apaga al cambiar de entrada o de salida, y al desconectarse la que está en uso, también con batería, como hoy la guitarra. La batería, hoy, seguía encendida al reconectarla.
6. Los avisos del plugin no salen con una entrada MIDI: el plugin no está a la vista.
7. «Copiar medidas» pone como entrada la elegida.
8. La franja y la biblioteca vacía no cambian la spec `actualizaciones`, que tiene otro cambio abierto (`actualizar-app-windows`).

## Riesgos

- [Salida ASIO abierta sin entrada, en Windows, con la batería elegida] → `DeviceSession` ya la abre así cuando falta la entrada; se cubre con un test con aparatos falsos y se lanza «App para Windows» solo si se toca algo propio de Windows.
- [Perder lo guardado al actualizar] → tests de `SettingsStore` con archivos de la versión anterior.
- [Que el panel con los pads no quepa en 820 de alto] → `check-visual.mjs` lo mide con las dos clases de entrada.
