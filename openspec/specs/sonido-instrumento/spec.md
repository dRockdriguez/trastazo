# sonido-instrumento Specification

## Purpose

Hace sonar la guitarra del usuario por la app, con su interfaz de audio y su plugin.

## Requirements

### Requirement: Elegir entrada y salida
En el apartado Sonido, la app SHALL permitir elegir la entrada de la guitarra, un solo canal, y la salida por la que se oye todo. Con solo la salida elegida SHALL usarla para la canción. La primera vez no elige ninguna, y mientras falte alguna SHALL decir cuál y para qué sirve. La app SHALL usar bloques de 64 muestras o, si la interfaz no los admite, el tamaño admitido más cercano por encima.

#### Scenario: Primera vez
- **GIVEN** un Mac en el que la app no se ha abierto nunca
- **WHEN** el usuario la abre
- **THEN** la app le pide elegir la salida para oír la canción y la entrada para oír su guitarra, y ninguna está elegida
- **AND** la guitarra no suena, tampoco después de elegirlas, hasta que la enciende

#### Scenario: Solo la salida
- **GIVEN** la app recién abierta por primera vez
- **WHEN** el usuario elige una salida y reproduce una partitura
- **THEN** la canción suena, macOS no pide permiso para el micrófono y «Escuchar mi guitarra» está desactivado
- **AND** el aviso solo dice que falta la entrada para oír la guitarra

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

### Requirement: Encender y apagar la guitarra
El botón «Escuchar mi guitarra» SHALL encender y apagar el sonido de la entrada en la salida, y estar en las dos pantallas: en la preparación, dentro del panel Sonido. SHALL estar apagado al abrir la app y desactivado mientras no haya una entrada y una salida en uso. Cambiar de entrada o de salida SHALL apagar la guitarra; cambiar de pantalla, no. Sin plugin, la guitarra suena sin efectos.

#### Scenario: Encender y apagar
- **GIVEN** entrada y salida elegidas y la guitarra apagada
- **WHEN** el usuario toca, pulsa «Escuchar mi guitarra», sigue tocando y vuelve a pulsarlo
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

### Requirement: Nivel de entrada
La app SHALL mostrar en las dos pantallas el nivel de la señal que entra, antes del plugin y del volumen, también con la guitarra apagada. SHALL actualizarlo al menos 15 veces por segundo.

#### Scenario: Tocar con la guitarra apagada
- **GIVEN** entrada y salida elegidas y la guitarra apagada
- **WHEN** el usuario toca y después apaga las cuerdas
- **THEN** el nivel sube y vuelve a bajar, sin que suene nada

#### Scenario: Ritmo del nivel
- **WHEN** entra señal durante 2 segundos
- **THEN** la página recibe al menos 30 valores del nivel

### Requirement: Volumen de la guitarra
La app SHALL permitir ajustar el volumen de la guitarra o el bajo del usuario del 0 al 100 %, después del plugin y antes del volumen principal. El control se llama «Mi instrumento». Al principio está al 50 %. SHALL estar en las dos pantallas con el mismo valor: en la preparación, dentro del panel Sonido.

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
Si están elegidos a la vez el micrófono y los altavoces del Mac, la app SHALL avisar de que se pueden acoplar, sin impedir usarlos.

#### Scenario: Micrófono y altavoces del Mac
- **WHEN** el usuario elige el micrófono del Mac como entrada y los altavoces del Mac como salida
- **THEN** ve el aviso de acople con la guitarra todavía apagada, y puede encenderla

#### Scenario: Otras combinaciones
- **GIVEN** el aviso de acople a la vista
- **WHEN** el usuario cambia la entrada o la salida por una interfaz externa, o la salida por unos auriculares
- **THEN** el aviso desaparece

### Requirement: Interfaz que falta o se desenchufa
Si la entrada o la salida elegida no está conectada o se desenchufa, la app SHALL decir cuál falta en la pantalla que se esté viendo, apagar la guitarra y seguir funcionando. No SHALL usar otra en su lugar. Si solo falta la entrada, la canción SHALL sonar por la salida. Si vuelve a conectarse, SHALL recuperarla con la guitarra apagada.

#### Scenario: Desenchufar mientras se toca
- **GIVEN** la guitarra encendida y la canción en marcha en el juego
- **WHEN** el usuario desenchufa la interfaz
- **THEN** la app dice qué interfaz falta y la guitarra queda apagada, con su botón desactivado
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
- **THEN** el aviso desaparece, vuelve a estar en uso y la guitarra sigue apagada hasta que la enciende

#### Scenario: No se puede abrir
- **WHEN** el usuario elige una interfaz conectada que da un error al abrirse
- **THEN** la app dice que no se ha podido abrir y se puede elegir otra

#### Scenario: No se puede abrir la entrada
- **GIVEN** una salida que funciona
- **WHEN** el usuario elige una entrada de otro aparato que da un error al abrirse
- **THEN** la app dice que no se ha podido abrir la entrada, y la canción suena por la salida

### Requirement: Permiso de macOS
Si macOS no da permiso para usar la entrada, la app SHALL explicar que se activa en Ajustes del Sistema, en Privacidad y seguridad, Micrófono. La canción SHALL sonar igualmente por la salida elegida, y el resto de la app SHALL seguir funcionando.

#### Scenario: Permiso denegado
- **GIVEN** el permiso denegado
- **WHEN** el usuario elige entrada y salida, o abre la app con ellas ya elegidas
- **THEN** ve dónde se activa el permiso y no puede encender la guitarra
- **AND** puede pasar al juego y reproducir la canción, que suena por la salida

### Requirement: Tocar sin interfaz ni plugin
La app SHALL permitir usar la autopista sin interfaz de audio y sin plugin.

#### Scenario: Sin elegir nada en Sonido
- **GIVEN** una app sin entrada, salida ni plugin elegidos
- **WHEN** el usuario abre una partitura, elige una pista, pulsa «Tocar» y la reproduce sin cuenta atrás
- **THEN** a los 5 segundos la canción está en el segundo 5,000
- **AND** el botón «Escuchar mi guitarra» está desactivado
