## Context

La interfaz es TypeScript sin framework (`ui/src`), con todos los estilos en `style.css`. `screen.ts` cambia de pantalla y ya atiende la barra espaciadora; `preparation.ts` pinta las pistas como radios; `sound.ts` crea por duplicado el botón, los volúmenes, el nivel y los avisos (preparación y juego). La página compilada va dentro del ejecutable y la sirve `PageServer.cpp`.

La referencia visual es la imagen de las cuatro pantallas de la issue. La de la biblioteca es orientativa.

## Goals / Non-Goals

**Goals:** cambiar el aspecto sin cambiar lo que hace la app, salvo el panel Sonido y las teclas.

**Non-Goals:** framework de interfaz; tocar `highway.ts`, `stage.ts`, `drum-stage.ts` o `minimap.ts`; teclas nuevas en la biblioteca (las flechas y el «Enter Abrir» de su boceto no están acordados).

## Decisions

- **Letra: Jost**, variable, paquete `@fontsource-variable/jost` (6.0.1), licencia SIL OFL 1.1. Es la del boceto. Vite mete los `woff2` en `dist`, sin pedir nada en ejecución. Lo que no cubra (p. ej. ↑↓ u otros alfabetos) cae en `system-ui`. Alternativa descartada: letra del sistema, distinta en Mac y Windows. La licencia se añade a `LICENSES` de `vite.config.ts`.
- **Fondo:** `local-de-ensayo.jpg` en `ui/src/assets/`, referenciada desde CSS con una capa oscura encima para el contraste. `local-de-ensayo-escena.js` se guarda en `ui/scripts/` como fuente de la imagen y no entra en la compilación. Antes de subirlos se comprueba que la escena no use texturas ni modelos de terceros sin licencia libre y que la imagen no lleve datos personales (el repositorio es público).
- **Tipos en `PageServer.cpp`:** hoy `.jpg` y `.woff2` salen como `application/octet-stream`; se añaden `image/jpeg` y `font/woff2`. `PageServerTests` ya lo exige para cada archivo de la página.
- **Menú de pistas:** se mantienen los radios, con su nombre accesible «Tocar <pista>», ocultos a la vista; la etiqueta es la fila entera. Los datos van bajo la elegida (con el instrumento delante), con los textos de hoy («Tempo inicial: …»). Las no tocables se muestran atenuadas, con su instrumento, sin bajar del contraste. La lista se desplaza por dentro y «Tocar» queda fuera de ella.
- **Panel Sonido:** el botón y el panel van en la columna derecha, no encima del menú. Debajo del botón van los avisos, «Volver a intentarlo», «Cargando el plugin…» y el aviso de grabación; el panel se abre a continuación. Así nada se tapa ni se duplica. El botón lleva su propio medidor, alimentado como los otros. El panel se cierra al salir de la preparación. No se añade otra señal de guitarra encendida al botón: la issue no la pide.
- **Teclado:** un solo manejador de `keydown` en `screen.ts`, junto al de espacio. Ignora repeticiones, modificadores y diálogos abiertos.
  - Flechas arriba y abajo: valen con el foco en la pantalla, en una pista o en un botón; en listas, campos, deslizadores y dentro del panel actúan como siempre. Sin pista elegida, abajo elige la primera y arriba la última. Elegir así guarda la última pista de la canción, como con el ratón.
  - Tab y Mayúsculas + Tab: en la preparación mueve el foco la página, en el orden del documento, por todo lo visible y activado, con las pistas como una sola parada y dando la vuelta. macOS, por defecto, se salta los botones y dejaba el foco sin verse.
  - Enter: toca solo con el foco en la pantalla o en una pista; en cualquier otro control lo acciona.
  - Esc: cierra el panel Sonido si está abierto; si no, hace lo mismo que el botón de volver. En el juego, los paneles «Pistas» y «Leyenda» no cuentan como ventanas: vienen abiertos.
  - «Tu vídeo» sigue sin cerrarse con Esc, para no perder la grabación.
  - La ventana del plugin es nativa y la página no sabe si está abierta: Esc con el foco en la app vuelve como siempre.
- **Juego:** «Reproducir» / «Pausar» se ve como símbolo, como en el boceto, conservando su texto y nombre accesible. La luz de pedal se pinta con CSS según `aria-pressed`, solo en los botones que se encienden y apagan; las carpetas de la biblioteca marcan la elegida en ámbar.
- **Sin coste sobre la autopista:** nada de `backdrop-filter`, sombras animadas ni transiciones encima de ella; el fondo no existe en el juego.
- **Comprobaciones visuales:** jsdom no calcula tamaños ni colores. Un script en `ui/scripts/`, que usa Chrome como `measure-video.mjs` y sin dependencias nuevas, recorre las pantallas a 1440×820 y 1000×700, guarda capturas, avisa de controles fuera de la ventana y mide el contraste de cada texto contra el peor píxel de detrás.
- **Fluidez:** se compara con «Copiar medidas», 60 s en `main` y en la rama. El margen de 1 imagen/s respecto a `main` cubre el ruido de la medida.

## Risks / Trade-offs

- [Con una lista desplegada, el motor web podría entregar Esc también a la página] → se comprueba en la app de Mac y en Chrome; si ocurre, el primer Esc sobre una lista enfocada solo la cierra o le quita el foco. En Windows lo prueba David.
- [La imagen engorda la app] → JPEG a lo sumo de 2560 px de ancho.
- [Otro cambio abierto, `sistema-puntuaciones`, se está archivando] → aquí no se toca ni se modifica `reconocimiento-notas`.
