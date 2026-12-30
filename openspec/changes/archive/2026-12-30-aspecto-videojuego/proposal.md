## Why

Issue: https://github.com/dRockdriguez/trastazo/issues/57

Los menús y los botones parecen un formulario. David quiere que Trastazo parezca un videojuego y que la preparación se maneje sin ratón.

## What Changes

- La preparación y la biblioteca tienen de fondo el local de ensayo (`local-de-ensayo.jpg`, incluida en la app).
- En la preparación, las pistas son un menú de letras grandes; la elegida se pone en ámbar, con sus datos debajo.
- El apartado Sonido pasa a un botón «Sonido» arriba a la derecha, con el nivel de entrada siempre a la vista. Abre un panel con todo lo de ahora. Los avisos quedan fuera del panel.
- En el juego cambian los botones, los deslizadores y los paneles, no la autopista: «Reproducir» es grande y ámbar, y los botones que se encienden llevan una luz, como un pedal.
- Teclado: en la preparación, flechas para elegir pista, Enter para tocar y Esc para volver a la biblioteca, con las teclas escritas abajo a la derecha; en el juego, Esc vuelve a la preparación.
- Los avisos y la ventana del vídeo grabado siguen el mismo estilo.

Queda fuera:

- Un menú principal como el de Rocksmith.
- Música o sonidos en los menús, fondos animados y carátulas.
- Cambiar la autopista o el minimapa.
- La barra espaciadora, que va en su propia issue y no cambia.

## Capabilities

### New Capabilities

- `aspecto-videojuego`: el estilo de las pantallas, el fondo, la legibilidad, los tamaños de ventana, la fluidez y los recursos incluidos.

### Modified Capabilities

- `pantallas`: menú de pistas, botón y panel de Sonido, avisos a la vista y manejo con el teclado.
- `sonido-instrumento`: en la preparación, «Escuchar mi guitarra» y «Mi instrumento» están dentro del panel Sonido.
- `volumenes`: en la preparación, el volumen principal está dentro del panel Sonido.

## Impact

- `ui/src`: estilos, preparación, biblioteca, juego, Sonido, teclado e imágenes; y sus tests.
- `ui/package.json`: una dependencia con la letra (Jost, licencia OFL 1.1), incluida en la página.
- `desktop/src/PageServer.cpp`: tipos de las imágenes y la letra.
- README.
- Se añaden `local-de-ensayo.jpg` y `local-de-ensayo-escena.js`, entregados por David.
