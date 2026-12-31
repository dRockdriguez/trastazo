## Context

`LibraryController` (C++) guarda copias en `library/songs/<id>.<ext>` e índice en `library.json` (`version: 1`, `folders: [{id, name}]`, `songs: [...]`). Repetida = mismo tamaño y SHA-256 que una entrada del índice (`add()`). Solo la interfaz sabe leer Guitar Pro: `ui/src/library.ts` lee cada archivo y manda `addSong` con los bytes en base64. El nombre de carpeta es único en toda la biblioteca (`isFreeName`, `isValidFolderName`), sin mayúsculas ni tildes, y no puede ser «Todas» ni «Sin carpeta». Cada `addSong` escribe el índice y manda la biblioteca entera.

## Goals / Non-Goals

**Goals:** los 13 criterios comprobables de la issue 74 con `TrastazoTests` y Vitest; la biblioteca ya guardada no cambia.

**Non-Goals:** lo que la issue deja fuera. Tampoco cambiar lo que hace «Añadir canciones» ni guardar qué carpetas están plegadas.

## Decisions

### Datos: `parentId` opcional
`LibraryFolder` gana `std::optional<juce::String> parentId`. En `library.json` solo se escribe cuando existe, así que una biblioteca sin subcarpetas se guarda igual que hoy y `version` sigue en 1. Al leer: sin `parentId` es del primer nivel; uno que no existe o que forma un ciclo se trata igual, sin dar el índice por dañado. En el mensaje `library`, `parentId` va siempre (texto o `null`). Volver a una versión anterior aplanaría el árbol al guardar; las actualizaciones solo avanzan.

### Crear carpetas a mano
`createFolder {name, parentId}`: `parentId` va siempre, con `null` en el primer nivel; sin él la orden no vale. Si la carpeta madre no existe, no se crea nada.

### Selector y recorrido en C++
`<input webkitdirectory>` no sirve: no entrega las carpetas vacías (criterio 1). Se usa `juce::FileChooser` (`canSelectDirectories`), inyectado en el controlador para los tests. El recorrido es una función aparte (`FolderScan`) que solo lee, usa `std::filesystem` con `std::error_code` para saber qué no se ha podido leer (JUCE se lo calla) y rutas anchas en Windows. Va en un hilo, con cancelación, porque una carpeta grande o en red tardaría; el resultado vuelve al hilo de mensajes (ejecutor inyectable en tests).

- Orden: por nombre, sin distinguir mayúsculas; los archivos de una carpeta antes que sus subcarpetas. Decide dónde queda un archivo repetido: en la primera.
- Partitura: extensión `.gp3 .gp4 .gp5 .gpx .gp`, sin distinguir mayúsculas.
- Ocultos, carpetas y archivos: nombre que empieza por «.» en los dos sistemas, o marca de oculto del sistema (`juce::File::isHidden`). Así tampoco aparecen como dañadas las `._*.gp` que deja Mac en discos externos. La carpeta elegida se recorre aunque sea oculta.
- Enlaces simbólicos y uniones de Windows a carpetas: se siguen. Se salta el que apunta a una carpeta que ya contiene el camino recorrido (ella misma o una de arriba, según `std::filesystem::canonical`), para cortar ciclos y no recorrer el disco entero. Un enlace a un archivo válido cuenta como archivo. Los enlaces rotos se ignoran. Los accesos directos `.lnk` y los alias de Mac no se siguen: no son carpetas.
- Carpeta o subcarpeta que no se puede listar: se crea vacía y el resumen la nombra entre las que no se han podido leer. Si es la elegida, `unreadable` lleva solo su nombre y lo demás queda vacío.

### Quién lleva el ritmo: la interfaz, de una en una
Mensajes nuevos:

| Orden | Suceso |
| --- | --- |
| `chooseImportFolder` | `importScanning {name}` (nada si se cierra el selector) |
| | `importScanned {files: [ruta relativa], unreadable: [ruta relativa]}` |
| `readImportFile {index}` | `importFile {index, data}` o `importFileFailed {index}` |
| `importSong {index, title, artist, instruments}` | `importResult {index, result: added\|present\|repeated\|failed}` |
| `endImport` (terminar o cancelar) | `library` |

La interfaz pide un archivo, lo lee con `readScoreFile` y manda sus datos; C++ guarda los bytes que acaba de leer, así no vuelven a viajar. Hay un paso por mensaje, por lo que la ventana responde entre partituras. Tras `endImport`, lo que llegue de esa importación se ignora.

Al terminar el recorrido, si hay alguna partitura, C++ crea de una vez todas las carpetas (con `keep`, sin publicar) y manda `importScanned`. Si no puede escribir, manda `writeFailed` y se abandona. `library` se publica solo en `endImport`: mandarla tras cada canción repintaría 500 filas 500 veces.

### Encajar carpetas
En cada sitio, primero se emparejan las que se llaman exactamente igual; las que queden, sin mayúsculas ni tildes (`folded`, que cubre además las tildes sueltas de los nombres de Mac); las que sigan sin pareja se crean. Una carpeta existente solo se empareja una vez, así que «Cancion» y «Canción», hermanas en el disco, quedan separadas. El nombre se guarda como en el disco, sin espacios sobrantes (si quedara vacío, tal cual). Una carpeta del disco llamada «Todas» o «Sin carpeta» conserva su nombre; la regla que lo prohíbe sigue para las creadas o renombradas a mano.

### Canciones
`add()` sigue siendo el único camino (copia, después índice) y recibe además la carpeta. Si ya está: `repeated` si su huella ya ha salido en esta importación; si no, `present`, y si estaba en «Sin carpeta» se mueve. Cada canción escribe el índice, para que un corte o «Cancelar» conserve lo hecho. `failed` es que no se ha podido guardar.

### Interfaz
- Diálogo modal (`<dialog>`, en `library-import.ts`) durante todo el proceso: «Buscando partituras…», después «Llevas X de N, faltan Y» con «Cancelar», y al final el resumen con «Cerrar». Modal para que no se borre la carpeta de destino ni se empiece a tocar a medias.
- Resumen: añadidas, ya estaban, repetidas dentro de la carpeta (si hay), no leídas (con su ruta relativa) y no guardadas (si hay). Al cancelar, el mismo resumen encabezado «Cancelado». Sin partituras: «No hay ninguna partitura en «X»».
- Árbol en `library-folders.ts`: botón para plegar (`aria-expanded`) en las que tienen hijas; todas desplegadas al abrir la app, y el estado dura lo que la sesión. Orden alfabético en cada nivel.
- «Mover a» ofrece la ruta completa («Grupo / Directo»).
- «Crear carpeta» crea en el primer nivel, como hoy; con una carpeta elegida aparece además «Crear subcarpeta».
- La confirmación de borrar usa un diálogo como el de quitar canción, solo si hay subcarpetas.

## Risks / Trade-offs

- `library.json` se vuelve a leer y escribir entero con cada canción → con 500 se espera aguantar; se mide en la tarea de las 500. Si no, se optimiza sin dejar de escribir a tiempo.
- Archivos solo en la nube (iCloud, OneDrive) → al leerlos se descargan y la app puede pararse un momento; si fallan, salen como no leídos.
- Los enlaces simbólicos en Windows piden permisos para crearlos en los tests → se saltan si no se pueden crear; las uniones no los piden.
- «App para Windows» no corre en los pull requests y el recorrido tiene diferencias por sistema → lanzarla a mano antes de fusionar.

## Open Questions

Ninguna.
