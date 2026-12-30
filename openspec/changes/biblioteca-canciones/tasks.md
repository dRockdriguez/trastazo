# Tasks

Cada tarea se hace con TDD. Entre corchetes, los criterios de la issue 44 que cubre. Comandos: en `ui/`, `npm test`, `npm run lint`, `npm run build`; en la raíz, `cmake --build desktop/build && ctest --test-dir desktop/build --output-on-failure` (preparación en `design.md`).

## 1. Guardar la biblioteca (C++)

- [x] 1.1 Extraer la escritura atómica de `SettingsStore` a una función común; verificar con `SettingsStoreTests` sin cambios.
- [x] 1.2 `LibraryStore` guarda y recupera canciones, carpetas y todos sus datos [1]; un índice que no se entiende se aparta como `.damaged`. Verificar en `ctest`.
- [x] 1.3 `LibraryController` añade una canción: copia, datos y SHA-256; el original no se toca y la canción sigue al borrarlo; si no se puede escribir, `failed` sin dejar entrada [2, 3]. Verificar en `ctest`.
- [x] 1.4 Un contenido idéntico, con cualquier nombre, da `duplicate` y no añade nada [4]. Verificar en `ctest`.
- [x] 1.5 Abrir devuelve el contenido; con la copia borrada o cambiada da `songUnavailable` y las demás abren [2, 11]. Verificar en `ctest`.
- [x] 1.6 Quitar borra entrada y copia, no el original [8]. Verificar en `ctest`.
- [ ] 1.7 Crear y renombrar carpetas, con los nombres que no valen rechazados sin cambios. Verificar en `ctest`.
- [ ] 1.8 Mover varias canciones y borrar una carpeta, que las deja en «Sin carpeta» con sus datos [7]. Verificar en `ctest`.
- [ ] 1.9 Guardar la última pista [1]. Verificar en `ctest`.
- [ ] 1.10 `recordPractice` suma tiempo y veces, pone la última vez y escribe con `flush`, cada 5 s y al cerrar [1, 5, 6]. Verificar con hora inyectada en `ctest`.

## 2. Puente entre la interfaz y C++

- [ ] 2.1 `LibraryProtocol` entiende cada orden y genera cada suceso de `desktop/protocol/library-commands.json` y `library-events.json`; lo que no vale se ignora. Verificar en `ctest`.
- [x] 2.2 `library-bridge.ts` manda y recibe esos mismos ejemplos y es `null` en el navegador. Verificar con `npm test`.
- [ ] 2.3 Conectar en `Bridge`, `Main.cpp` (rutas de Mac y Windows) y `CMakeLists.txt` (`juce_cryptography`). Verificar que compila, pasa `ctest` y la app crea `library/`.

## 3. Pantalla de la biblioteca (interfaz, con puente simulado)

- [x] 3.1 En la app la primera pantalla es la biblioteca y vacía explica cómo añadir [12]; en el navegador todo sigue igual. Verificar con `npm test`.
- [x] 3.2 Cada canción muestra título, artista, instrumentos, veces, tiempo y última vez, con sus textos por defecto. Verificar con `npm test`.
- [x] 3.3 «Añadir canciones» manda cada archivo legible con sus datos y nombra en un aviso los ilegibles, duplicados o no guardados [3, 4]. Verificar con `npm test`.
- [x] 3.4 Elegir una canción la abre en la preparación sin «Abrir partitura», con «Volver a la biblioteca» [2]; si no está disponible o no se lee, aviso y se queda en la biblioteca [11]. Verificar con `npm test`.
- [x] 3.5 La preparación elige la última pista guardada y guarda la que se elija [1]. Verificar con `npm test`.
- [x] 3.6 Quitar pide confirmación; cancelar no manda nada y confirmar manda quitar [8]. Verificar con `npm test`.
- [x] 3.7 Buscar por título o artista sin mayúsculas ni tildes y en todas las carpetas [9]. Verificar con `npm test`.
- [ ] 3.8 Ordenar por título, artista, veces y última vez. Verificar con `npm test`.
- [ ] 3.9 Ver carpetas, crear, renombrar, borrar y mover las canciones marcadas [7]. Verificar con `npm test`.
- [ ] 3.10 Pintar 500 canciones tarda menos de 1 s [10]. Verificar con `npm test`.
- [ ] 3.11 Estilos de la biblioteca en `style.css`, sin desplazamiento horizontal a 800 y 1440 píxeles de ancho (aspecto, sin test previo). Verificar en la app.

## 4. Contar lo practicado

- [x] 4.1 `practice.ts`: tiempo real en marcha, sin pausas ni cuenta atrás, a cualquier velocidad, con trozos y sin fotogramas intermedios [6]. Verificar con `npm test`.
- [x] 4.2 `practice.ts`: una vez al llegar al final con la mitad recorrida; no al saltar casi al final, repetir un trozo o salir antes; reinicios de la cobertura [5]. Verificar con `npm test`.
- [ ] 4.3 Conectar con el juego: envío cada segundo y con `flush` al pausar, terminar y volver a la preparación, y biblioteca actualizada al volver [1, 5, 6]. Verificar con `npm test`.

## 5. Comprobación y documentación

- [ ] 5.1 `scripts/seed-library.mjs` crea una biblioteca de 500 canciones sin pisar una existente [10]; verificar con `node --test scripts/*.test.mjs`.
- [ ] 5.2 Actualizar `README.md` (biblioteca, dónde se guardan las copias) y verificar que concuerda con la app.
- [ ] 5.3 En la app de Mac: cerrar y abrir conserva todo [1]; borrar el original [2]; dañar una copia [11]; con 500 canciones aparece en menos de 1 s [10]. Anotar el resultado en el pull request.
- [ ] 5.4 Pasar todos los comandos de `design.md`, incluida la validación de OpenSpec.
- [ ] 5.5 **Prueba de David (con el instrumento):** con sus partituras, en Mac y en Windows, añade, ordena en carpetas y toca, y los datos salen bien [13].
