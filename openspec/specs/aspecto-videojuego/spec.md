# aspecto-videojuego Specification

## Purpose

Da a Trastazo el aspecto de un videojuego, legible, cómodo en ventanas de distinto tamaño y sin depender de internet.

## Requirements

### Requirement: Fondo del local de ensayo
La preparación y la biblioteca SHALL tener de fondo la imagen del local de ensayo. El juego no la tiene.

#### Scenario: Cada pantalla
- **WHEN** el usuario pasa por la biblioteca, la preparación y el juego
- **THEN** ve el local de ensayo detrás de la biblioteca y de la preparación, y no en el juego

### Requirement: Estilo de los controles
Los botones, deslizadores, listas, paneles y avisos SHALL compartir un mismo estilo, también la ventana del vídeo grabado y la confirmación de quitar una canción. En el juego, «Reproducir» SHALL ser ámbar y el botón más grande, y los botones que se encienden SHALL llevar una luz, encendida o apagada según su estado. La autopista y el minimapa no cambian.

#### Scenario: Reproducir y botones con luz
- **GIVEN** el juego con «Cuenta atrás» encendido y «Cuerda grave arriba» apagado
- **WHEN** el usuario mira los controles y pulsa «Cuerda grave arriba»
- **THEN** «Reproducir» es ámbar y mayor que los demás botones
- **AND** las dos luces quedan encendidas, y antes de pulsar solo lo estaba la de «Cuenta atrás»

#### Scenario: Avisos y vídeo grabado
- **WHEN** aparecen un aviso, la confirmación de quitar una canción y la ventana «Tu vídeo»
- **THEN** los tres usan los mismos colores, letra y botones que el resto

#### Scenario: La autopista y el minimapa
- **WHEN** se compara el mismo punto de una canción antes y después del cambio
- **THEN** las notas, las cuerdas y los bloques del minimapa se dibujan con las mismas formas y colores

### Requirement: No se pierde ninguna función
Todo lo que se podía hacer en la preparación y en el juego antes del cambio de aspecto SHALL poder hacerse después.

#### Scenario: Preparación en la app
- **WHEN** el usuario recorre la preparación de la app
- **THEN** puede volver a la biblioteca, elegir la pista, ver sus datos, elegir entrada, salida y plugin, abrir la ventana del plugin, reintentar una interfaz que no se abrió, encender la guitarra, ajustar «Mi instrumento» y «Principal» y pulsar «Tocar»

#### Scenario: Juego
- **WHEN** el usuario recorre el juego de la app
- **THEN** puede usar todos sus controles de antes: volver, volúmenes, guitarra, pistas, leyenda, minimapa, reproducir, volver al principio, orden de las cuerdas, cuenta atrás, metrónomo, grabar vídeo, cámara, velocidad, separación y quitar repetición
- **AND** ve el compás, los porcentajes de correctas e incorrectas, el nivel de entrada y los avisos

#### Scenario: Navegador
- **WHEN** el usuario abre la página en el navegador
- **THEN** puede abrir una partitura, elegir la pista, tocar y usar los controles del juego que ya tenía, sin nada de sonido

### Requirement: Textos legibles
Todos los textos, sobre el fondo o sobre cualquier panel, botón o lista, SHALL tener un contraste de al menos 4,5 a 1, o 3 a 1 en los grandes (desde 24 px, o 18,66 px en negrita).

#### Scenario: Medida en las tres pantallas
- **GIVEN** la biblioteca, la preparación y el juego, con y sin el panel Sonido abierto y con un aviso a la vista
- **WHEN** se mide cada texto contra el píxel menos favorable de lo que tiene detrás
- **THEN** ninguno baja de 4,5 a 1, ni los grandes de 3 a 1

### Requirement: Ventanas de distinto tamaño
En una ventana de 1440 por 820 no SHALL cortarse ni taparse nada, y en el juego todos los controles SHALL verse sin desplazar la página. En una de 1000 por 700 SHALL poder llegarse a todo.

#### Scenario: 1440 por 820
- **GIVEN** una ventana de 1440 por 820, con guitarra encendida, repetición marcada y «Grabar vídeo» encendido
- **WHEN** el usuario pasa por la biblioteca, la preparación con Sonido abierto y el juego
- **THEN** nada aparece cortado ni tapado, y en el juego ve todos los controles sin desplazar la página

#### Scenario: 1000 por 700
- **GIVEN** una ventana de 1000 por 700
- **WHEN** el usuario pasa por las mismas pantallas
- **THEN** llega a todos los controles y textos

### Requirement: La autopista va igual de fluida
El nuevo aspecto NO SHALL restar fluidez a la autopista.

#### Scenario: Antes y después
- **GIVEN** la app en el mismo Mac, con la misma canción, pista y ventana
- **WHEN** suena 60 segundos con la versión anterior y con la nueva
- **THEN** la nueva da 59 imágenes por segundo o más de media, y como mucho 1 menos que la anterior

### Requirement: Sin internet y con recursos libres
Las imágenes y la letra SHALL ir incluidas en la app y en la página, y ser propias o de uso libre. Ninguna pantalla SHALL pedir nada a internet.

#### Scenario: Sin conexión
- **GIVEN** un ordenador sin conexión
- **WHEN** el usuario abre la app
- **THEN** ve el fondo y la letra

#### Scenario: Licencia
- **WHEN** se compila la página
- **THEN** la licencia de la letra va con las demás licencias, y el README dice de dónde salen la letra y el fondo

### Requirement: Aspecto de videojuego en Mac y en Windows
La app SHALL parecer un videojuego y manejarse con comodidad en Mac y en Windows.

#### Scenario: Prueba de David
- **WHEN** David usa la app en Mac y en Windows
- **THEN** le parece un videojuego y la maneja con comodidad
