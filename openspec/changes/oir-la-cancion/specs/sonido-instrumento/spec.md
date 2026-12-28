# sonido-instrumento Specification Delta

## MODIFIED Requirements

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

### Requirement: Volumen de la guitarra
La app SHALL permitir ajustar el volumen de la guitarra o el bajo del usuario del 0 al 100 %, después del plugin y antes del volumen principal. El control se llama «Mi instrumento». Al principio está al 50 %. SHALL verse en las dos pantallas con el mismo valor.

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
- **THEN** en la preparación ve el 80 %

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
