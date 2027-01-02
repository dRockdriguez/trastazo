# sonido-instrumento Specification

## Purpose

Hace sonar el instrumento del usuario por la app: guitarra o bajo, con su interfaz de audio y su plugin, o batería por MIDI.

## Requirements

### Requirement: Elegir entrada y salida
En el apartado Sonido, la app SHALL permitir elegir la entrada, de un solo canal si es de audio, o una batería MIDI, y la salida por la que se oye todo. Con solo la salida elegida SHALL usarla para la canción. La primera vez no elige ninguna, y mientras falte alguna SHALL decir cuál y para qué sirve. La app SHALL usar bloques de 64 muestras o, si la interfaz no los admite, el tamaño admitido más cercano por encima.

#### Scenario: Primera vez
- **GIVEN** un Mac en el que la app no se ha abierto nunca
- **WHEN** el usuario la abre
- **THEN** la app le pide elegir la salida para oír la canción y la entrada para oír su instrumento, y ninguna está elegida
- **AND** el instrumento no suena, tampoco después de elegirlas, hasta que la enciende

#### Scenario: Solo la salida
- **GIVEN** la app recién abierta por primera vez
- **WHEN** el usuario elige una salida y reproduce una partitura
- **THEN** la canción suena, macOS no pide permiso para el micrófono y «Escuchar mi instrumento» está desactivado
- **AND** el aviso solo dice que falta la entrada para oír el instrumento

#### Scenario: Solo la entrada
- **GIVEN** la app recién abierta por primera vez
- **WHEN** el usuario elige una entrada
- **THEN** el aviso solo dice que falta la salida, y no suena nada

#### Scenario: Interfaz con dos entradas
- **GIVEN** una interfaz conectada con dos canales de entrada
- **WHEN** el usuario abre la lista de entradas y elige la segunda
- **THEN** ve las dos por separado, y solo suena lo que entra por la segunda

#### Scenario: Tamaño de bloque
- **WHEN** el usuario elige una interfaz que admite 32, 64 y 128 muestras, y después otra que solo admite 128 y 256
- **THEN** la primera trabaja con 64 y la segunda, con 128

#### Scenario: Interfaz a 44100 Hz
- **WHEN** el usuario elige una interfaz que trabaja a 44100 Hz
- **THEN** la app la usa a 44100 Hz y la guitarra suena por la salida

### Requirement: Escuchar mi instrumento
Un solo botón, «Escuchar mi instrumento», SHALL encender y apagar en la salida el sonido de la entrada elegida, sea de audio o MIDI, y estar en las dos pantallas: en la preparación, dentro del panel Sonido; en el juego, arriba. SHALL estar apagado al abrir la app y desactivado mientras falte la entrada o la salida. Cambiar de entrada o de salida SHALL apagarlo; cambiar de pantalla, no. Sin plugin, la entrada de audio suena sin efectos.

#### Scenario: Encender y apagar
- **GIVEN** entrada y salida elegidas y la guitarra apagada
- **WHEN** el usuario toca, pulsa «Escuchar mi instrumento», sigue tocando y vuelve a pulsarlo
- **THEN** la salida está en silencio, después suena la guitarra por los dos lados, y al final vuelve al silencio

#### Scenario: Cambiar de pantalla
- **GIVEN** la guitarra encendida y la canción en marcha en el juego
- **WHEN** el usuario vuelve a la preparación
- **THEN** la canción se pausa y la guitarra sigue encendida
- **AND** el botón aparece encendido en el juego y en el panel Sonido de la preparación

#### Scenario: Cambiar de interfaz
- **GIVEN** la guitarra encendida
- **WHEN** el usuario elige otra entrada u otra salida
- **THEN** la guitarra queda apagada y se puede volver a encender

#### Scenario: Con batería
- **GIVEN** una batería elegida y conectada, y una salida
- **WHEN** el usuario pulsa «Escuchar mi instrumento» en el juego y golpea la caja
- **THEN** suena la caja, y en el juego y en el panel no hay ningún otro botón para escucharse

#### Scenario: Falta la salida
- **WHEN** hay una batería elegida y ninguna salida
- **THEN** el botón está desactivado

### Requirement: Nivel de entrada
La app SHALL mostrar en las dos pantallas el nivel de la señal que entra, antes del plugin y del volumen, también con el botón apagado. Con batería, SHALL moverse con los golpes, más cuanto más fuertes. SHALL actualizarlo al menos 15 veces por segundo.

#### Scenario: Tocar con la guitarra apagada
- **GIVEN** entrada y salida elegidas y la guitarra apagada
- **WHEN** el usuario toca y después apaga las cuerdas
- **THEN** el nivel sube y vuelve a bajar, sin que suene nada

#### Scenario: Ritmo del nivel
- **WHEN** entra señal durante 2 segundos
- **THEN** la página recibe al menos 30 valores del nivel

#### Scenario: Golpe flojo y fuerte
- **GIVEN** una batería elegida y «Escuchar mi instrumento» apagado
- **WHEN** llega un golpe de fuerza 40 y, cuando el nivel ha bajado, otro de fuerza 127
- **THEN** el nivel sube con los dos, más con el segundo, y después vuelve a bajar

### Requirement: Volumen de mi instrumento
La app SHALL permitir ajustar del 0 al 100 % el volumen del instrumento de la entrada elegida, sea de audio, después del plugin, o MIDI, y antes del volumen principal. El control se llama «Mi instrumento». Al principio está al 50 %. SHALL estar en las dos pantallas con el mismo valor: en la preparación, dentro del panel Sonido.

#### Scenario: Después del plugin
- **GIVEN** la guitarra encendida, un plugin que baja la señal a la mitad, el volumen al 50 %, el principal al 100 % y la canción en pausa
- **WHEN** entra una señal de amplitud 0,8
- **THEN** el plugin recibe 0,8 y por la salida sale 0,2

#### Scenario: Volumen a cero
- **GIVEN** la guitarra encendida y la canción en marcha
- **WHEN** el usuario baja el volumen al 0 %
- **THEN** la guitarra no se oye, la canción sigue sonando y el nivel de entrada se sigue moviendo

#### Scenario: Mismo valor en las dos pantallas
- **GIVEN** el volumen al 50 %
- **WHEN** el usuario lo pone al 80 % en el juego y vuelve a la preparación
- **THEN** al abrir el panel Sonido ve el 80 %

#### Scenario: Con batería
- **GIVEN** una batería elegida y «Escuchar mi instrumento» encendido
- **WHEN** el usuario baja «Mi instrumento» al 0 %
- **THEN** los golpes no se oyen

### Requirement: Elegir un plugin
La app SHALL mostrar los plugins VST3 y AudioUnit instalados, con su nombre y su formato, y permitir elegir uno o ninguno. Solo sirven los de efecto. SHALL poder abrirse la ventana del plugin elegido para ajustar su sonido.

#### Scenario: Elegir y abrir su ventana
- **GIVEN** ToneGrid instalado y ningún plugin elegido
- **WHEN** el usuario elige ToneGrid y pulsa el botón que abre su ventana
- **THEN** la guitarra suena por ToneGrid cuando está encendida, y se ve la ventana de ToneGrid

#### Scenario: Quitar el plugin
- **GIVEN** un plugin elegido y la guitarra encendida
- **WHEN** el usuario elige «Sin plugin»
- **THEN** la guitarra suena sin efectos y el botón que abre la ventana está desactivado

#### Scenario: Plugin que no es un efecto
- **WHEN** el usuario elige un plugin que resulta ser un instrumento o no tiene entrada de audio
- **THEN** la app dice que no sirve para la guitarra y sigue con el plugin que había

### Requirement: Plugin que falta o falla
Si el plugin ya no está o falla al cargar, la app SHALL decirlo con su nombre, seguir funcionando y permitir elegir otro. Si la app se cerró de golpe mientras cargaba un plugin, al abrirla otra vez SHALL no cargarlo y avisar, hasta que el usuario lo elija de nuevo.

#### Scenario: Ya no está
- **GIVEN** ToneGrid guardado como plugin y después desinstalado
- **WHEN** el usuario abre la app
- **THEN** la app dice que no encuentra ToneGrid, y se puede elegir otro y tocar

#### Scenario: Falla al elegirlo
- **GIVEN** un plugin que funciona elegido
- **WHEN** el usuario elige otro que da un error al cargar
- **THEN** la app dice cuál no se ha podido cargar y sigue con el anterior

#### Scenario: Cierra la app al cargarse
- **GIVEN** un plugin guardado que cerró la app de golpe mientras se cargaba
- **WHEN** el usuario la abre dos veces seguidas sin elegir plugin
- **THEN** las dos veces la app se abre, no carga el plugin y dice cuál fue
- **AND** si el usuario vuelve a elegirlo, la app intenta cargarlo con su sonido guardado

### Requirement: Aviso de acople
Si la entrada elegida y la salida son el micrófono y los altavoces del Mac, la app SHALL avisar de que se pueden acoplar, sin impedir usarlos.

#### Scenario: Micrófono y altavoces del Mac
- **WHEN** el usuario elige el micrófono del Mac como entrada y los altavoces del Mac como salida
- **THEN** ve el aviso de acople con la guitarra todavía apagada, y puede encenderla

#### Scenario: Otras combinaciones
- **GIVEN** el aviso de acople a la vista
- **WHEN** el usuario cambia la entrada o la salida por una interfaz externa, o la salida por unos auriculares
- **THEN** el aviso desaparece

#### Scenario: Con batería
- **GIVEN** los altavoces del Mac como salida
- **WHEN** el usuario elige una batería como entrada
- **THEN** no ve el aviso de acople

### Requirement: Interfaz que falta o se desenchufa
Si la entrada o la salida elegida no está conectada o se desenchufa, la app SHALL decir cuál falta en la pantalla que se esté viendo, apagar el instrumento y seguir funcionando. No SHALL usar otra en su lugar. Si solo falta la entrada, la canción SHALL sonar por la salida. Si vuelve a conectarse, SHALL recuperarla con el botón apagado.

#### Scenario: Desenchufar mientras se toca
- **GIVEN** la guitarra encendida y la canción en marcha en el juego
- **WHEN** el usuario desenchufa la interfaz
- **THEN** la app dice qué interfaz falta y el instrumento queda apagado, con su botón desactivado
- **AND** la canción sigue en marcha

#### Scenario: Desenchufar solo la entrada
- **GIVEN** una entrada y una salida de aparatos distintos, con la canción en marcha
- **WHEN** el usuario desenchufa la entrada
- **THEN** la app dice que falta la entrada, y la canción sigue en marcha y vuelve a sonar por la salida

#### Scenario: Abrir la app sin la interfaz
- **GIVEN** una interfaz guardada que no está conectada
- **WHEN** el usuario abre la app
- **THEN** la app dice que falta y no pasa al micrófono ni a los altavoces del Mac
- **AND** el usuario puede elegir otra

#### Scenario: Volver a enchufarla
- **GIVEN** el aviso de que falta la interfaz
- **WHEN** el usuario la enchufa
- **THEN** el aviso desaparece, vuelve a estar en uso y el instrumento sigue apagado hasta que lo enciende

#### Scenario: No se puede abrir
- **WHEN** el usuario elige una interfaz conectada que da un error al abrirse
- **THEN** la app dice que no se ha podido abrir y se puede elegir otra

#### Scenario: No se puede abrir la entrada
- **GIVEN** una salida que funciona
- **WHEN** el usuario elige una entrada de otro aparato que da un error al abrirse
- **THEN** la app dice que no se ha podido abrir la entrada, y la canción suena por la salida

### Requirement: Permiso de macOS
Con una entrada de audio elegida, si macOS no da permiso para usarla, la app SHALL explicar que se activa en Ajustes del Sistema, en Privacidad y seguridad, Micrófono. La canción SHALL sonar igualmente por la salida elegida, y el resto de la app SHALL seguir funcionando.

#### Scenario: Permiso denegado
- **GIVEN** el permiso denegado
- **WHEN** el usuario elige entrada y salida, o abre la app con ellas ya elegidas
- **THEN** ve dónde se activa el permiso y no puede encender «Escuchar mi instrumento»
- **AND** puede pasar al juego y reproducir la canción, que suena por la salida

### Requirement: Tocar sin interfaz ni plugin
La app SHALL permitir usar la autopista sin interfaz de audio y sin plugin.

#### Scenario: Sin elegir nada en Sonido
- **GIVEN** una app sin entrada, salida ni plugin elegidos
- **WHEN** el usuario abre una partitura, elige una pista, pulsa «Tocar» y la reproduce sin cuenta atrás
- **THEN** a los 5 segundos la canción está en el segundo 5,000
- **AND** el botón «Escuchar mi instrumento» está desactivado

### Requirement: Una sola entrada
«Entrada» SHALL reunir lo enchufado en dos grupos, «Audio» (interfaces y micrófonos) y «MIDI» (baterías), también lo que se enchufe con la app abierta, y no SHALL haber lista «Batería». Se usa una sola: al elegir otra SHALL dejar de usar la anterior y dejar apagado «Escuchar mi instrumento».

#### Scenario: Dos grupos
- **GIVEN** la app abierta con una interfaz y sin batería
- **WHEN** el usuario conecta una batería y abre «Entrada»
- **THEN** ve la interfaz en «Audio» y la batería en «MIDI», y no hay lista «Batería»

#### Scenario: Cambiar de entrada
- **GIVEN** la guitarra encendida
- **WHEN** el usuario elige la batería
- **THEN** la guitarra deja de oírse y de medirse, y el botón queda apagado
- **AND** al volver a la de audio, los golpes no suenan ni puntúan

### Requirement: Lo que depende de la entrada
Con una entrada de audio SHALL verse el plugin y el botón de su ventana, y no los pads. Con una MIDI SHALL verse en su lugar la pieza a asignar («Pads»), «Golpear el pad», «Volver a la asignación inicial» y el último golpe. El plugin y las piezas de los pads SHALL conservarse al cambiar.

#### Scenario: Ida y vuelta
- **GIVEN** una interfaz con un plugin elegido y una batería con un pad reasignado
- **WHEN** el usuario elige la batería y después la interfaz
- **THEN** primero ve los pads y no el plugin, y después el plugin, que sigue elegido, y no los pads
- **AND** al volver a la batería, el pad conserva su pieza

### Requirement: Entrada recordada
La app SHALL recordar la entrada elegida, de audio o MIDI, al cerrarla y abrirla. Si no está conectada SHALL decirlo con su nombre, y al enchufarla SHALL recuperarla. Quien tenía elegidas una entrada de audio y una batería SHALL conservar la de audio.

#### Scenario: Batería que no está al abrir
- **GIVEN** la batería «TD-07» elegida y desconectada
- **WHEN** el usuario abre la app y después la conecta
- **THEN** primero ve que «TD-07» no está conectada, y después se usa sin elegirla, con el botón apagado

#### Scenario: Al actualizar
- **GIVEN** ajustes de la versión anterior con una entrada de audio y una batería
- **WHEN** el usuario abre la versión nueva
- **THEN** la elegida es la de audio, y la batería está en «MIDI» y, al elegirla, conserva sus pads

#### Scenario: Solo tenía batería
- **GIVEN** ajustes de la versión anterior con una batería y ninguna entrada de audio
- **WHEN** el usuario abre la versión nueva
- **THEN** la elegida es la batería

### Requirement: Avisos de la entrada elegida
Los avisos de sonido SHALL hablar solo de la entrada elegida, además de la salida, y SHALL decir «tu instrumento». Con una MIDI MUST NOT salir los del micrófono, del acople, de la entrada de audio ni del plugin; con una de audio, los de la batería.

#### Scenario: Con interfaz
- **GIVEN** una interfaz elegida y una batería enchufada
- **WHEN** se desconecta la batería
- **THEN** no sale ningún aviso

#### Scenario: Con batería
- **GIVEN** una batería elegida, permiso denegado y un plugin que falta
- **WHEN** se desconecta la interfaz de audio
- **THEN** no sale ningún aviso de esas tres cosas

#### Scenario: Primera vez
- **WHEN** solo falta la entrada
- **THEN** el aviso dice «Para oír tu instrumento, elige la entrada en Sonido.»

### Requirement: Batería sin micrófono
Con una batería elegida, la app MUST NOT pedir permiso para el micrófono.

#### Scenario: Primera vez con batería
- **GIVEN** un Mac en el que la app nunca ha pedido el permiso
- **WHEN** el usuario elige una salida y una batería
- **THEN** macOS no pide permiso y se puede encender «Escuchar mi instrumento»

### Requirement: Tamaños con las dos clases de entrada
En una ventana de 1440 por 820, el panel Sonido y la cabecera del juego SHALL verse enteros con una entrada de audio y con una MIDI. En una de 1000 por 700 SHALL llegarse a todo.

#### Scenario: Las dos entradas en los dos tamaños
- **WHEN** se miden el panel y la cabecera con cada clase de entrada, a 1440 por 820 y a 1000 por 700
- **THEN** a 1440 se ven enteros y a 1000 se llega a todos los controles
