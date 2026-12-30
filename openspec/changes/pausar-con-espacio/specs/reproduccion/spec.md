## ADDED Requirements

### Requirement: Pausar y seguir con la barra espaciadora
En la pantalla de juego, la barra espaciadora SHALL hacer lo mismo que el botón «Reproducir» / «Pausar», con cualquier instrumento, en la app y en el navegador, sin volver a accionar el botón o control que se haya usado antes. Mantenerla pulsada SHALL contar como una sola pulsación. En la preparación y con un diálogo abierto NO SHALL poner en marcha la canción.

#### Scenario: Pausar y seguir
- **GIVEN** una canción que se reproduce sin cuenta atrás
- **WHEN** el usuario pulsa espacio en el segundo 3,000, espera 10 segundos y vuelve a pulsarlo
- **THEN** la canción ha estado quieta en el 3,000 y un segundo después está en el 4,000

#### Scenario: Cuenta atrás
- **GIVEN** una canción en 4/4 a 120 pulsos por minuto, en pausa, con la cuenta atrás activada
- **WHEN** el usuario pulsa espacio
- **THEN** se cuenta un compás antes de seguir
- **AND** si vuelve a pulsarlo durante la cuenta, la cuenta desaparece y la canción no se mueve

#### Scenario: Canción terminada
- **GIVEN** una canción que ha terminado
- **WHEN** el usuario pulsa espacio
- **THEN** empieza de nuevo, como con el botón

#### Scenario: Después de usar un control
- **GIVEN** el foco en «Metrónomo», en otro botón o en otro control del juego
- **WHEN** el usuario pulsa y suelta espacio
- **THEN** la canción se pausa o sigue y el control no cambia

#### Scenario: Tecla mantenida
- **GIVEN** una canción en pausa
- **WHEN** el usuario mantiene espacio pulsado y la tecla se repite
- **THEN** la canción se pone en marcha una sola vez

#### Scenario: Grabando
- **GIVEN** «Grabar vídeo» encendido
- **WHEN** el usuario pulsa espacio dos veces
- **THEN** la primera empieza la grabación y la segunda la termina

#### Scenario: Fuera del juego
- **GIVEN** la preparación, o la ventana «Tu vídeo» abierta
- **WHEN** el usuario pulsa espacio
- **THEN** la canción no se pone en marcha
