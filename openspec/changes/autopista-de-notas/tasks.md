# Tasks

Cada tarea se hace con TDD, un comportamiento cada vez: test que falla, código mínimo y limpieza. Está terminada cuando pasan los tests de los comportamientos que nombra y todos los anteriores. Los archivos de prueba nuevos son ejercicios inventados y se generan con `generar.mjs`.

Ninguna tarea exige que David pruebe con el instrumento. La 5.1 exige que la pruebe en el navegador.

## 1. Leer las notas

- [x] 1.1 Notas de cada pista: compás, posición, duración, cuerda y traste en bajos de 4 y 5 cuerdas y guitarras de 6 y 7; un acorde da varias notas en la misma posición; las de adorno van donde las pone alphaTab; las pistas que no son de guitarra ni bajo no llevan notas.
- [x] 1.2 Notas ligadas: alargan la anterior, también de un compás al siguiente, y no aparecen como nota nueva.
- [x] 1.5 Swing: las corcheas con swing llevan la posición y la duración con las que suenan.
- [x] 1.3 Los cinco formatos: `quinteto` da las notas correctas en `.gp3`, `.gp4`, `.gp5`, `.gpx` y `.gp`.
- [x] 1.4 Recorrido y duración de los compases: repetición, dos casillas, Da Capo al Fine y anacrusa.

## 2. Tiempo

- [x] 2.1 De notas a segundos, con 1 ms de error máximo: canción con tres tempos, trozo repetido, casillas, salto, cambio de tempo dentro de una repetición y duración de una nota larga y de una ligada.
- [x] 2.2 De segundo a compás escrito: compases 4, 1 y 5 en los segundos 7, 9 y 17 de `repeticiones.gp`.
- [x] 2.3 Reproductor con la hora controlada por el test: reproducir, pausar y seguir en el mismo punto, volver al principio y pararse al final.

## 3. Escena, sin WebGL

- [x] 3.1 Profundidad: la nota se acerca y está en la línea en su instante; la estela termina de pasar cuando acaba la nota.
- [x] 3.2 Cuerdas y trastes: 4, 5, 6 y 7 cuerdas; un color distinto por cuerda; el número de traste, o una X en las notas muertas; la cuerda al aire ocupa todo el ancho.
- [x] 3.3 Orden de las cuerdas: la grave empieza abajo; al cambiarlo pasa arriba y cada cuerda conserva su color.
- [x] 3.4 Acordes: las notas simultáneas forman un grupo y las sueltas, no.

## 4. Pantalla

- [x] 4.1 Controles: al elegir una guitarra o un bajo aparecen los botones y el compás actual, que cambia al avanzar.
- [x] 4.2 Cambios de pista y de archivo: otra pista sigue en el mismo punto; otro archivo empieza al principio y en pausa; un archivo ilegible no cambia nada.
- [x] 4.3 Botón del orden de las cuerdas: cambia el orden sin mover la canción, y la elección se mantiene al cambiar de pista y de archivo.
- [ ] 4.4 Pintar la escena con Three.js 0.188.0. Se comprueba en el navegador, con `quinteto.gp` y `repeticiones.gp`, que se ve lo que dice la escena. Se miden las imágenes por segundo y se anotan en `design.md`.
- [x] 4.5 Avisos en el lugar de la autopista: batería elegida y navegador sin WebGL. En los dos casos se siguen viendo la partitura, las pistas y los datos de la elegida. Se actualiza el `README.md` con lo que la app ya hace.

## 5. Comprobación

- [ ] 5.1 **Comprobación de David, sin instrumento:** en el navegador, con un archivo suyo, confirma que las notas, los trastes y las cuerdas son los de su partitura, que los acordes, las estelas y las repeticiones se ven bien, y que funcionan los botones, el compás, el cambio de pista y el orden de las cuerdas. El archivo no se sube al repositorio.
