Los números de criterio son los de «Qué se comprueba» de la issue #57.

## 1. Teclado y menú de pistas

- [x] 1.1 Las pistas como menú: la elegida en ámbar con instrumento y datos debajo, las no tocables sin poder elegirse; con 12 pistas y nombres largos, «Tocar» queda fuera de la lista que se desplaza (criterios 1 y 5). Tests de la preparación.
- [x] 1.2 Flechas eligen pista (saltan las no tocables, dan la vuelta, dejan a la vista la elegida) y Enter toca; sin pista elegida no toca; sobre otros controles hacen lo suyo (criterios 3, 4 y 5). Tests de pantalla.
- [x] 1.3 Esc vuelve del juego a la preparación y de ahí a la biblioteca; no hace nada con «Tu vídeo» ni con la confirmación de quitar salvo cerrar esta, ignora la tecla mantenida y en el navegador no sale de la preparación; espacio sigue igual (criterio 4). Tests de pantalla.
- [x] 1.4 Las teclas abajo a la derecha, con «Volver» solo en la app (criterio 3). Tests de pantalla.

## 2. Sonido y avisos

- [x] 2.1 Botón «Sonido» con el nivel siempre a la vista y panel que empieza cerrado, se abre y se cierra con su botón, con «Sonido» y con Esc, devuelve el foco y conserva todo lo de antes; en el navegador no hay nada (criterios 1, 3 y 4). Tests de sonido, adaptando los que daban el apartado por visible.
- [x] 2.2 Con el panel cerrado se ven los avisos de sonido y grabación, «Volver a intentarlo» y «Cargando el plugin…» (criterio 2). Tests de sonido y grabación.

## 3. Estilo

- [x] 3.1 Letra Jost incluida, con su licencia en `dist/licenses`; `.woff2` y `.jpg` se sirven con su tipo (criterio 9). Verificar con `npm run build` y los tests de `PageServer` de la app.
- [x] 3.2 Añadir `local-de-ensayo.jpg` y `local-de-ensayo-escena.js` (entregados por David, en `~/Downloads`) y poner el fondo en la preparación y la biblioteca, comprobando su origen y metadatos (criterio 9). Verificar en la app sin conexión.
- [x] 3.3 Estilo de preparación y biblioteca según el boceto, sin quitar ningún dato ni control de la biblioteca (criterios 1 y 6). Los tests existentes pasan.
- [x] 3.4 Estilo del juego: «Reproducir» grande y ámbar, luz en los botones que se encienden, deslizadores y paneles; autopista y minimapa sin cambios (criterios 1, 6 y 8). Los tests existentes pasan.
- [x] 3.5 Mismo estilo en avisos, confirmación de quitar, «Cerrando el vídeo…» y «Tu vídeo» (criterio 1). Comprobar cada uno a la vista.
- [x] 3.6 README: aspecto, botón Sonido, teclas, origen y licencia de la letra y del fondo.

## 4. Comprobación

- [x] 4.1 Script de comprobación visual: a 1440×820 nada cortado ni tapado y todos los controles del juego sin desplazar; a 1000×700 se llega a todo; 12 pistas y nombres largos; contraste de 4,5 a 1 (3 a 1 en grandes) (criterios 5, 6 y 7). Ejecutarlo y revisar las capturas.
- [x] 4.2 En la app de Mac: recorrer la preparación solo con el teclado, con el foco siempre visible, y Esc con una lista desplegada (criterios 3 y 4).
- [x] 4.3 En la app de Mac, sin conexión: repasar todo lo que se puede hacer en las dos pantallas y ver fondo y letra (criterios 1, 2 y 9).
- [x] 4.4 Comparar la fluidez con «Copiar medidas», 60 s en `main` y en la rama: 59 imágenes/s o más y como mucho 1 menos (criterio 8).
- [ ] 4.5 **David, en Mac y en Windows:** parece un videojuego y se maneja con comodidad; de paso, Esc con una lista desplegada en Windows (criterio 10).
