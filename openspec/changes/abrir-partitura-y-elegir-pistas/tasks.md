# Tasks

Cada tarea se hace con TDD, un comportamiento cada vez: test que falla, código mínimo y limpieza. Está terminada cuando pasan los tests de los comportamientos que nombra y todos los anteriores.

Ninguna tarea exige que David pruebe con el instrumento. La 5.3 exige que abra un archivo suyo.

## 1. Base y primer archivo

- [x] 1.1 Crear en `interfaz/` el esqueleto mínimo de TypeScript con Vite y Vitest. Se comprueba con la página abierta en el navegador y la orden de tests funcionando.
- [x] 1.2 Leer un `.gp`: generar el archivo de prueba propio (guitarra, bajo, batería, voz y teclado; 8 compases) y obtener su título, artista y nombres de pista. Resuelve la duda de `design.md` sobre exportar con alphaTab.

## 2. Leer la partitura

- [x] 2.1 Mostrar los datos: al abrir el `.gp` desde la página se ven el título, el artista y las cinco pistas con su nombre e instrumento. Sin título ni artista se ven el nombre del archivo y "Artista desconocido".
- [x] 2.2 Distinguir las pistas que se pueden tocar: guitarra, bajo y cualquier percusión sí; voz, teclado, banjo y contrabajo no.
- [x] 2.3 Conservar los cambios de tempo: 120 al empezar, 90 al principio del compás 3 y 140 en la mitad del 5, cada uno en su posición.
- [x] 2.4 Rechazar lo que no se puede leer: archivo cortado, texto con el nombre cambiado a `.gp5` y MusicXML dan error.

## 3. Elegir pistas

- [x] 3.1 Interruptores: todas las pistas empiezan activadas; desactivar o volver a activar una, también voz y teclado, no cambia las demás.
- [x] 3.2 Elegir la pista que se toca: ninguna al abrir; solo una a la vez; voz y teclado no se pueden elegir; elegir no cambia los interruptores; desactivar cualquier pista, incluida la que se toca, no cambia la elegida.
- [x] 3.3 Datos de la pista elegida: compases y tempo inicial; afinación de grave a aguda en guitarra y bajo; sin afinación en batería; las repeticiones no suman compases.
- [ ] 3.4 Controles en la pantalla: cada pista tiene su interruptor y su opción de tocarla, que aparece desactivada en las que no se pueden tocar; al elegir una se ven sus datos.

## 4. Avisos

- [ ] 4.1 Archivo que no se puede leer: sale el aviso y la partitura anterior sigue abierta con las mismas elecciones.
- [ ] 4.2 Partitura solo con voz y teclado: la app dice que no hay ninguna pista que se pueda tocar.

## 5. Los demás formatos

- [ ] 5.1 Abrir `.gp3`, `.gp4` y `.gp5`: comprobar primero si PyGuitarPro los genera y qué exige su licencia; después, los datos, las pistas y los tempos de cada formato se leen bien.
- [ ] 5.2 Abrir `.gpx`: buscar primero cómo generar un archivo propio; después, sus datos, pistas y tempos se leen bien. Si no hay forma, parar y hablar con David.
- [ ] 5.3 **Comprobación de David, sin instrumento:** abre un archivo suyo y confirma que el título, el artista, las pistas, los compases, el tempo y la afinación son correctos, y que puede activar y elegir pistas. El archivo no se sube al repositorio.
