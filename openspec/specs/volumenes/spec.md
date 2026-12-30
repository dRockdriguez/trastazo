# volumenes Specification

## Purpose

Permite equilibrar lo que se oye en la app de Mac: la canción, el metrónomo, el instrumento del usuario y el conjunto.

## Requirements

### Requirement: Volumen principal
La app de Mac SHALL tener un volumen principal, del 0 al 100 %, que sube o baja a la vez las pistas, los clics y el instrumento del usuario. La primera vez SHALL estar al 100 %. Está en las dos pantallas con el mismo valor: en la preparación, dentro del panel Sonido.

#### Scenario: A cero y de vuelta
- **GIVEN** la canción, el metrónomo y la guitarra sonando, con el bajo al 30 %, el metrónomo al 50 % y el instrumento al 80 %
- **WHEN** el usuario pone el principal a 0 y después al 100 %
- **THEN** a 0 no suena nada, y la canción sigue avanzando
- **AND** al subirlo, cada cosa suena como antes, con los demás controles en su sitio

#### Scenario: A la mitad
- **GIVEN** la guitarra encendida, sin plugin, con el instrumento al 50 % y la canción en pausa
- **WHEN** entra una señal de 0,8 y el usuario pone el principal al 50 %
- **THEN** la salida pasa de 0,4 a 0,2

### Requirement: Volumen de cada pista
En la app de Mac, cada pista SHALL tener su volumen, del 0 al 100 %, junto a la casilla «Activada». Al abrir una partitura, todos SHALL estar al 100 %. Se conserva al desactivar la pista y al cambiar de pantalla o de pista elegida.

#### Scenario: Bajar una pista
- **GIVEN** la guitarra, el bajo, el metrónomo y el instrumento del usuario sonando
- **WHEN** el usuario pone el bajo al 50 %
- **THEN** el bajo suena a la mitad de amplitud y lo demás suena igual

#### Scenario: Desactivar y volver a activar
- **GIVEN** el bajo al 30 %
- **WHEN** el usuario lo desactiva y lo vuelve a activar
- **THEN** su control sigue en el 30 % y suena al 30 %

#### Scenario: Mover el control con la pista desactivada
- **GIVEN** el bajo desactivado
- **WHEN** el usuario pone su volumen al 60 %
- **THEN** sigue sin sonar, y al activarlo suena al 60 %

#### Scenario: Otra partitura
- **GIVEN** el bajo al 30 % y la batería desactivada
- **WHEN** el usuario abre otra partitura
- **THEN** todas sus pistas están activadas y al 100 %

### Requirement: Volumen del metrónomo
En el juego de la app de Mac, el metrónomo SHALL tener su volumen, del 0 al 100 %, al lado del botón que lo apaga. SHALL servir para los clics de la canción y los de la cuenta atrás. La primera vez SHALL estar al 50 %.

#### Scenario: Canción y cuenta
- **WHEN** el usuario baja el volumen del metrónomo del 50 al 25 %
- **THEN** los clics de la canción y los de la cuenta atrás suenan a la mitad de amplitud, y las pistas y el instrumento, igual

#### Scenario: Moverlo con el metrónomo apagado
- **GIVEN** el metrónomo apagado
- **WHEN** el usuario mueve su volumen
- **THEN** el metrónomo sigue apagado

### Requirement: Cambios de volumen al momento y sin chasquidos
Al mover un volumen, activar o desactivar una pista, o apagar el metrónomo, el cambio SHALL completarse en 20 ms o menos dentro del audio generado, de forma gradual y sin parar la canción.

#### Scenario: Del 100 al 0 %
- **GIVEN** una señal constante de amplitud 1,0 en una pista, en los clics o en la guitarra
- **WHEN** su volumen, o el principal, pasa del 100 al 0 %
- **THEN** a los 20 ms hay silencio, y ninguna muestra se separa de la anterior más de 0,01

#### Scenario: Muchas pistas a la vez
- **WHEN** suenan a la vez todas las pistas, los clics y la guitarra
- **THEN** la salida no pasa nunca de 1 ni baja de -1
