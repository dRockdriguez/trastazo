## ADDED Requirements

### Requirement: Menú de pistas
En la preparación, las pistas SHALL verse como un menú de letras grandes. La elegida SHALL ponerse en ámbar, con sus datos debajo. Las que no se pueden tocar SHALL verse y no poder elegirse.

#### Scenario: Elegir una guitarra
- **GIVEN** una partitura con guitarra, bajo, batería y voz
- **WHEN** el usuario elige la guitarra
- **THEN** su nombre se pone en ámbar, y debajo ve el instrumento, los compases, el tempo inicial y la afinación
- **AND** las demás no están en ámbar, y la de voz no se puede elegir

#### Scenario: Doce pistas y nombres largos
- **GIVEN** una partitura con 12 pistas que se pueden tocar, con nombres de 80 caracteres, en una ventana de 1000 por 700
- **WHEN** el usuario recorre las 12, con el ratón o con las flechas
- **THEN** llega a todas y la elegida queda a la vista
- **AND** «Tocar» sigue a la vista todo el tiempo

### Requirement: Botón y panel de Sonido
En la app, la preparación SHALL tener arriba a la derecha un botón «Sonido», con el nivel de entrada siempre a la vista. Al pulsarlo se abre un panel con todo lo del apartado Sonido; se cierra con su botón de cerrar, con «Sonido» o con Esc. Empieza cerrado.

#### Scenario: Abrir y cerrar
- **WHEN** el usuario pulsa «Sonido» y después el botón de cerrar
- **THEN** primero ve entrada, salida, plugin, el botón de su ventana, «Escuchar mi guitarra», el nivel, «Mi instrumento» y «Principal», y después nada de eso
- **AND** el nivel del botón se ha movido con la señal en los dos casos

### Requirement: Avisos con el Sonido cerrado
Los avisos de sonido y de grabación SHALL verse en la preparación con el panel Sonido cerrado o abierto, con «Volver a intentarlo» y «Cargando el plugin…» cuando correspondan.

#### Scenario: Falta la interfaz o el plugin
- **GIVEN** el panel Sonido cerrado
- **WHEN** la interfaz elegida no está conectada o el plugin guardado no se encuentra
- **THEN** el usuario ve el aviso sin abrir el panel

#### Scenario: Volver a intentarlo
- **GIVEN** el panel cerrado y una interfaz que no se ha podido abrir
- **WHEN** el usuario pulsa «Volver a intentarlo»
- **THEN** la app vuelve a intentar abrirla

### Requirement: Elegir pista y tocar con el teclado
En la preparación, las flechas arriba y abajo SHALL elegir la pista anterior o siguiente de las que se pueden tocar, dando la vuelta en los extremos, y Enter SHALL tocar, como «Tocar». Sobre otro botón, lista o deslizador, esas teclas SHALL hacer lo propio de ese control. Todo lo de la preparación SHALL poder hacerse solo con el teclado, con lo seleccionado siempre a la vista.

#### Scenario: Elegir y tocar
- **GIVEN** la preparación recién abierta, sin pista elegida, con guitarra, voz y bajo
- **WHEN** el usuario pulsa abajo, abajo y Enter
- **THEN** elige la guitarra, después el bajo, saltando la voz, y pasa al juego

#### Scenario: Sin pista elegida
- **GIVEN** ninguna pista elegida
- **WHEN** el usuario pulsa Enter
- **THEN** sigue en la preparación y ve que falta elegir la pista

#### Scenario: Sonido con el teclado
- **GIVEN** la app sin ratón
- **WHEN** el usuario llega a «Sonido» con el tabulador, pulsa Enter, cambia la entrada y el volumen y pulsa Esc
- **THEN** el panel se abre sin pasar al juego, los cambios se aplican y al cerrarlo el foco vuelve a «Sonido»

#### Scenario: Qué está seleccionado
- **WHEN** el usuario recorre la preparación con el tabulador y las flechas
- **THEN** en cada paso ve qué control tiene el foco y cuál es la pista elegida

### Requirement: Volver con Esc
Esc SHALL volver de la preparación a la biblioteca y del juego a la preparación, como sus botones. Con una lista, el panel Sonido o una ventana abierta, Esc solo SHALL cerrarla. La ventana «Tu vídeo» sigue sin cerrarse con Esc. En el navegador, Esc no sale de la preparación.

#### Scenario: Del juego a la biblioteca
- **GIVEN** la app en el juego, con la canción en marcha
- **WHEN** el usuario pulsa Esc dos veces, soltando entre una y otra
- **THEN** primero ve la preparación, con la canción en pausa, y después la biblioteca

#### Scenario: Lista o ventana abierta
- **GIVEN** el panel Sonido abierto, una lista desplegada o la confirmación de quitar una canción
- **WHEN** el usuario pulsa Esc
- **THEN** solo se cierra eso, y la pantalla no cambia

#### Scenario: Vídeo sin decidir
- **GIVEN** la ventana «Tu vídeo» abierta
- **WHEN** el usuario pulsa Esc
- **THEN** la ventana sigue abierta y la pantalla no cambia

#### Scenario: Tecla mantenida
- **GIVEN** la app en el juego
- **WHEN** el usuario mantiene Esc pulsada y la tecla se repite
- **THEN** llega a la preparación y no sale de ella

### Requirement: Teclas a la vista
La preparación SHALL mostrar abajo a la derecha qué hacen las flechas, Enter y, en la app, Esc.

#### Scenario: App y navegador
- **WHEN** el usuario ve la preparación en la app y en el navegador
- **THEN** en la app lee «Elegir pista», «Tocar» y «Volver» junto a sus teclas, y en el navegador las dos primeras
