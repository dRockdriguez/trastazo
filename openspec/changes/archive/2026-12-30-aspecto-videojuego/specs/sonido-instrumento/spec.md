## MODIFIED Requirements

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
