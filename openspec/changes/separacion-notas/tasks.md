# Tasks

Cada tarea se hace con TDD, un comportamiento cada vez: test que falla, código mínimo y limpieza. Está terminada cuando pasan sus tests y todos los anteriores: en `ui/`, `npm test`, `npm run lint` y `npm run typecheck`; en `desktop/`, `ctest`. Entre paréntesis, los criterios de «Qué se comprueba» de la issue.

Solo el grupo 7 exige que David pruebe con el instrumento.

## 1. Separación y antelación

- [ ] 1.1 Separación en guitarra, bajo, batería, estelas y rayas (criterios 1, 2 y 3): al 200 %, el doble de distancia que al 100 %, y al 100 %, 15 unidades por segundo; en la línea en su instante, con 1 ms de error máximo, al 100, 150 y 200 %; notas, golpes y rayas aparecen 4, 2,667 y 2 s antes. `highway.ts` y `drum-stage.ts` usan las funciones probadas, y el suelo y la niebla llegan a las 60 unidades. Hasta la 3.1, la separación es fija, al 150 %.
- [ ] 1.2 Luces a la antelación de ahora con las tres separaciones (criterio 11): cuerdas y carriles, 1,5 s; huecos, 1 s; zona de la mano y cámara, con las notas de los próximos 3 s, aunque se vean 2 o 4.

## 2. Siguiente nota y su intensidad

- [ ] 2.1 Qué notas son las siguientes, en cuerdas y en batería (criterios 7, 8 y 10): solo la próxima; pasa a la siguiente al cruzar la línea, también si la anterior sigue sonando; el acorde entero, con cuerdas al aire; todos los golpes del mismo instante, con el bombo; parado justo sobre una nota, esa; después de saltar, de empezar otra vuelta de un trozo y de volver al principio, la que toca desde ahí; tras la última nota, ninguna.
- [ ] 2.2 Intensidad y halo (criterio 9): la siguiente y las que suenan, al 100 %; las posteriores, a menos; ninguna más intensa ni con más halo que otra anterior, con semicorcheas a 160 y las tres separaciones; alrededor del 12 % al fondo.

## 3. Control en el juego

- [ ] 3.1 «Separación» detrás de «Velocidad», de 100 a 200 en pasos de 10 y al 150 % la primera vez, con guitarra, bajo y batería (criterios 4, 5 y 6): moverlo en marcha cambia la vista en el siguiente fotograma, sin parar ni mover la canción y sin mandar `setTransport`; cambiar la velocidad no lo cambia; se mantiene al cambiar de pista, de archivo y de pantalla. En `README.md`, una línea sobre el control.

## 4. Recordarla en la app de escritorio

- [ ] 4.1 `noteSpacing` en `Settings`, `SettingsStore`, `SoundProtocol` y `SoundController` (criterio 6): se guarda al cambiarlo y se recupera al volver a abrir; 150 si falta o es ilegible, sin perder los demás ajustes; 90 se queda en 100 y 250, en 200; sale en el estado; `setNoteSpacing` se lee, y se ignora si no trae un número. Ejemplos nuevos en `desktop/protocol/*.json`.
- [ ] 4.2 En la página (criterio 6): el primer estado pone el control y la autopista en la separación guardada, sin mandar órdenes; los siguientes no lo mueven; mover el control manda `setNoteSpacing` con su valor.

## 5. Resalte y leyenda

- [ ] 5.1 Dibujo del resalte (criterios 7 y 8): borde blanco grueso y más halo en nota pisada, nota muerta, cuerda al aire y las cinco formas de batería, sin cambiar el tamaño de la nota ni tapar su número. Es aspecto y no lleva test previo: se comprueba en el navegador.
- [ ] 5.2 Leyenda (criterio 12): una entrada nueva que explica el resalte en la lista de guitarra y bajo y otra en la de batería.

## 6. Comprobación en la app

- [ ] 6.1 En una ventana de 1440 por 820, con los controles de la app de escritorio a la vista, el control nuevo y los demás se ven sin desplazar la página (criterio 13), también con un trozo marcado. Si no caben, se ajusta el aspecto. Recorrido con guitarra, bajo y batería: mover la separación en marcha, saltar, repetir un trozo y volver al principio, sin errores en la consola.

## 7. Pruebas de David

- [ ] 7.1 **David, con el instrumento:** tocando una canción rápida, las notas siguientes se leen mejor que antes, y el resalte ayuda y no parpadea de forma molesta (criterio 14).
- [ ] 7.2 **David, con el instrumento:** con la separación al 200 % en una canción rápida, la autopista va fluida (criterio 15).
