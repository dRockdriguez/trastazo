# pantallas Specification

## Purpose

Separa la preparación de la canción y el juego, para tener a la vista solo lo que hace falta en cada momento.

## Requirements

### Requirement: Preparación y juego
La app SHALL tener las pantallas de preparación y juego, y en la app de escritorio además la biblioteca, y mostrar solo una cada vez. La primera que se ve es la biblioteca en la app y la preparación en el navegador. El botón «Tocar» SHALL llevar al juego y el botón «Volver a la preparación», a la preparación.

#### Scenario: Abrir la página en el navegador
- **WHEN** el usuario abre la página en el navegador
- **THEN** ve la preparación, con el botón para abrir una partitura y el botón «Tocar»
- **AND** no ve la autopista ni sus controles

#### Scenario: Abrir la app
- **WHEN** el usuario abre la app de escritorio
- **THEN** ve la biblioteca, sin la preparación ni el juego

#### Scenario: Ir al juego y volver
- **GIVEN** una partitura abierta y la guitarra elegida
- **WHEN** el usuario pulsa «Tocar» y después «Volver a la preparación»
- **THEN** en el juego ve la autopista de la guitarra y no ve la preparación
- **AND** al volver ve la preparación, con la misma partitura y la misma pista elegida, y no ve el juego

### Requirement: Qué falta para tocar
Mientras no haya una partitura abierta y una de sus pistas elegida, el botón «Tocar» SHALL estar desactivado y la preparación SHALL decir qué falta. La falta de interfaz de audio o de plugin no impide tocar.

#### Scenario: Sin partitura
- **WHEN** el usuario abre la página en el navegador
- **THEN** el botón «Tocar» está desactivado y la app dice que falta abrir una partitura

#### Scenario: Sin pista elegida
- **WHEN** el usuario abre una partitura con guitarra, bajo y batería en la que nunca ha elegido pista
- **THEN** el botón «Tocar» está desactivado y la app dice que falta elegir la pista
- **AND** al elegir la guitarra, el botón se activa y ese texto desaparece

#### Scenario: Partitura que no se puede tocar
- **WHEN** el usuario abre una partitura que solo tiene voz y teclado
- **THEN** el botón «Tocar» está desactivado y la app dice que no hay ninguna pista que se pueda tocar

#### Scenario: Archivo ilegible con otra partitura abierta
- **GIVEN** en el navegador, una partitura abierta con la guitarra elegida
- **WHEN** el usuario abre un archivo dañado
- **THEN** ve el aviso del archivo, y el botón «Tocar» sigue activado con la partitura anterior

### Requirement: Volver a la preparación sin perder el punto
Al volver a la preparación, la canción SHALL quedar en pausa. Si se vuelve al juego sin cambiar de archivo, SHALL seguir en el mismo punto, en pausa, con el mismo trozo marcado, la misma velocidad y las mismas pistas activadas.

#### Scenario: Volver con la canción en marcha
- **GIVEN** una canción en marcha en el segundo 5,000, al 70 % y con un trozo del segundo 4,000 al 10,000
- **WHEN** el usuario vuelve a la preparación, espera 10 segundos y pulsa «Tocar»
- **THEN** la canción está en el segundo 5,000 y en pausa
- **AND** la velocidad sigue al 70 % y el trozo sigue marcado

#### Scenario: Volver durante la cuenta atrás
- **GIVEN** una canción en el segundo 5,000, con la cuenta atrás por el 2
- **WHEN** el usuario vuelve a la preparación y pulsa «Tocar»
- **THEN** la canción está en el segundo 5,000 y en pausa, sin cuenta a la vista

#### Scenario: Cambiar de archivo
- **GIVEN** una canción en el segundo 5,000
- **WHEN** el usuario vuelve a la preparación, abre otra partitura, elige una pista y pulsa «Tocar»
- **THEN** la canción nueva está en el segundo 0,000 y en pausa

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
- **THEN** primero ve entrada, salida, plugin y el botón de su ventana (o los pads, con una batería), «Escuchar mi instrumento», el nivel, «Mi instrumento» y «Principal», y después nada de eso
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
