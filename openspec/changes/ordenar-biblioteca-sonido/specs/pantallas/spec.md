# Spec Delta

## MODIFIED Requirements

### Requirement: La autopista ocupa casi todo el juego
En el juego, la autopista SHALL ocupar todo el ancho de la ventana y la altura que dejan libre el minimapa y los controles. Los controles de reproducir, repetir, velocidad y separación SHALL verse sin desplazar la página.

#### Scenario: Ventana de 1440 por 820
- **GIVEN** una ventana de 1440 por 820 píxeles
- **WHEN** el usuario pasa al juego
- **THEN** ve a la vez, sin desplazar la página, el minimapa, la autopista a todo el ancho, los controles, con «Separación» junto a «Velocidad», y el botón «Volver a la preparación»
- **AND** en la app ve también «Escuchar mi instrumento», su volumen y el nivel de entrada

### Requirement: Navegador sin apartado Sonido
En el navegador, la app SHALL tener las dos pantallas sin sonido: sin el apartado Sonido, los controles de la guitarra, los volúmenes ni el botón del metrónomo.

#### Scenario: Página de prueba
- **WHEN** el usuario abre la página en el navegador, elige una partitura y una pista y pulsa «Tocar»
- **THEN** puede reproducir la canción en la autopista, activar y desactivar pistas y usar la cuenta atrás, sin que suene nada
- **AND** en ninguna de las dos pantallas ve Sonido, «Escuchar mi instrumento», el nivel de entrada, ningún volumen ni el botón del metrónomo

### Requirement: Botón y panel de Sonido
En la app, la preparación SHALL tener arriba a la derecha un botón «Sonido», con el nivel de entrada siempre a la vista. Al pulsarlo se abre un panel con todo lo del apartado Sonido; se cierra con su botón de cerrar, con «Sonido» o con Esc. Empieza cerrado.

#### Scenario: Abrir y cerrar
- **WHEN** el usuario pulsa «Sonido» y después el botón de cerrar
- **THEN** primero ve entrada, salida, plugin y el botón de su ventana (o los pads, con una batería), «Escuchar mi instrumento», el nivel, «Mi instrumento» y «Principal», y después nada de eso
- **AND** el nivel del botón se ha movido con la señal en los dos casos
