## 1. Carpetas anidadas (C++)

- [x] 1.1 `parentId` en `LibraryStore` y `LibraryProtocol`: una biblioteca de la versión anterior se lee y se reescribe igual; `parentId` huérfano o en ciclo queda en el primer nivel; `library` lo manda siempre (criterio 11)
- [x] 1.2 `LibraryController` y ejemplos de `desktop/protocol`: crear subcarpeta, nombre único solo entre hermanas, renombrar a cualquier nivel, borrar con descendientes y canciones a «Sin carpeta» (criterios 2 y 10)

## 2. Árbol en la interfaz

- [x] 2.1 `library-bridge.ts`, `library-list.ts` y `library-folders.ts`: árbol que se pliega y despliega, elegir muestra la carpeta y sus subcarpetas, «Mover a» con la ruta (criterio 1)
- [x] 2.2 «Crear subcarpeta», nombres validados entre hermanas y confirmación al borrar solo con subcarpetas (criterios 2 y 10)

## 3. Recorrido e importación (C++)

- [x] 3.1 `FolderScan`: niveles y carpetas vacías, orden, extensiones, ocultos, enlaces con ciclo o hacia arriba, carpeta sin permiso, cancelación y original intacta (criterios 1, 3 y 13)
- [x] 3.2 Mensajes de importación en `LibraryProtocol` y sus ejemplos; crear y completar carpetas (mismo nombre, mismo sitio), sin partituras no se crea nada (criterios 1, 2, 7 y 8)
- [x] 3.3 `importSong`: añadida, ya estaba (mueve solo desde «Sin carpeta», conserva datos), repetida, fallo al guardar; tras `endImport` no se añade nada y se publica `library` (criterios 5, 6, 7 y 9)
- [ ] 3.4 Selector de carpetas real y ejecutor en segundo plano en `Main.cpp`/`Bridge`, `CMakeLists.txt` (se comprueba compilando y en la app)

## 4. Añadir carpeta en la interfaz

- [ ] 4.1 Botón y `library-import.ts`: pide las partituras de una en una, la dañada se nombra y sigue, avance «lleva / faltan» (criterios 4 y 12)
- [ ] 4.2 «Cancelar» (también mientras busca), resumen y aviso de que no hay partituras (criterios 6, 8 y 9)
- [ ] 4.3 Estilo del árbol y del diálogo, con sus escenas en `ui/scripts/check-visual.mjs` (retoque de aspecto, sin test previo)

## 5. Comprobación

- [ ] 5.1 Comandos de `.github/workflows/checks.yml` en verde y «App para Windows» lanzada a mano en la rama
- [ ] 5.2 En la app en Mac, con una carpeta de 500 partituras distintas generada fuera del repositorio: el avance se actualiza, la app responde, «Cancelar» funciona y la original no cambia (criterios 9, 12 y 13)
- [ ] 5.3 **David (criterio 14):** añade una carpeta suya con subcarpetas, en Mac y en Windows, y la ve igual que la original. No necesita instrumento
