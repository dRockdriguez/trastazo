## MODIFIED Requirements

### Requirement: La autopista ocupa casi todo el juego
En el juego, la autopista SHALL ocupar todo el ancho de la ventana y la altura que dejan libre el minimapa y los controles. Los controles de reproducir, repetir, velocidad y separación SHALL verse sin desplazar la página.

#### Scenario: Ventana de 1440 por 820
- **GIVEN** una ventana de 1440 por 820 píxeles
- **WHEN** el usuario pasa al juego
- **THEN** ve a la vez, sin desplazar la página, el minimapa, la autopista a todo el ancho, los controles, con «Separación» junto a «Velocidad», y el botón «Volver a la preparación»
- **AND** en la app ve también «Escuchar mi guitarra», su volumen y el nivel de entrada
