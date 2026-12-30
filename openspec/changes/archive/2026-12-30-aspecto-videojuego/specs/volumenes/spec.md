## MODIFIED Requirements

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
