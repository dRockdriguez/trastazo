## Why

Quien ya tiene sus partituras ordenadas en carpetas tiene que rehacer ese orden a mano: la biblioteca solo admite archivos sueltos y carpetas de un nivel.

Issue: https://github.com/dRockdriguez/trastazo/issues/74

## What Changes

- Botón «Añadir carpeta» junto a «Añadir canciones»: copia a la biblioteca una carpeta del ordenador con su nombre, sus subcarpetas a cualquier nivel (también las vacías) y cada partitura de Guitar Pro en su sitio. La original no se modifica.
- La biblioteca admite carpetas dentro de carpetas, en árbol que se pliega y despliega. Elegir una muestra sus canciones y las de sus subcarpetas.
- Se pueden crear subcarpetas a mano; renombrar, borrar y mover canciones vale en todos los niveles. Borrar una carpeta borra sus subcarpetas, no las canciones, y pide confirmación si tiene subcarpetas.
- Una carpeta con el mismo nombre en el mismo sitio se completa. Una canción que ya estaba no se duplica; solo cambia de carpeta si estaba en «Sin carpeta».
- Avance con «Cancelar» mientras añade y resumen al terminar.

Fuera: vigilar la carpeta para añadir solas las partituras nuevas (se vuelve a añadir la carpeta), mover una carpeta dentro de otra, arrastrar archivos o carpetas a la ventana, elegir varias carpetas a la vez, abrir archivos comprimidos y la página de prueba del navegador, que no tiene biblioteca.

## Capabilities

### New Capabilities

Ninguna.

### Modified Capabilities

- `biblioteca-canciones`: carpetas anidadas, añadir una carpeta completa, repetidas al hacerlo y compatibilidad de lo ya guardado.

## Impact

- `desktop/`: índice de la biblioteca (`parentId` en las carpetas), controlador y protocolo de la biblioteca, recorrido de la carpeta y selector nativo de carpetas; ejemplos en `desktop/protocol`.
- `ui/`: árbol de carpetas, botón, diálogo de avance y resumen.
- `library.json` ya guardado se sigue leyendo sin cambios. Sin dependencias nuevas.
