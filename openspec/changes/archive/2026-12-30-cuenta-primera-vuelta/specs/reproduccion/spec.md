## MODIFIED Requirements

### Requirement: Cuenta atrás
Con la cuenta atrás activada, la app SHALL contar un compás en pantalla, de mayor a menor, solo al pulsar «Reproducir». Las demás vueltas del trozo SHALL empezar al acabar la anterior, sin cuenta ni pausa. Mientras cuenta, la canción está quieta. Pausar cancela la cuenta sin mover la canción.

#### Scenario: Empezar un 4/4
- **GIVEN** una canción en 4/4 a 120 pulsos por minuto, en pausa en el segundo 0,000
- **WHEN** el usuario pulsa «Reproducir»
- **THEN** ve 4, 3, 2 y 1, medio segundo cada uno, con la canción en el segundo 0,000
- **AND** 3 segundos después de pulsar, no se ve la cuenta y la canción está en el segundo 1,000

#### Scenario: Vuelta del trozo
- **GIVEN** una canción en 4/4 a 120 pulsos por minuto, con el trozo del segundo 4,000 al 10,000
- **WHEN** la canción llega al final del trozo
- **THEN** no se ve ninguna cuenta
- **AND** 1 segundo después de llegar al final, está en el segundo 5,000

#### Scenario: Pausar en una vuelta posterior
- **GIVEN** el mismo trozo, en su segunda vuelta
- **WHEN** el usuario pausa y vuelve a pulsar «Reproducir»
- **THEN** ve la cuenta atrás antes de seguir, y no en la vuelta siguiente

#### Scenario: Pausar durante la cuenta
- **GIVEN** una canción en el segundo 5,000, con la cuenta por el 2
- **WHEN** el usuario pausa
- **THEN** la cuenta desaparece y la canción queda en pausa en el segundo 5,000
- **AND** al reproducir otra vez, la cuenta empieza en el 4

#### Scenario: Batería
- **GIVEN** la pista de batería elegida
- **WHEN** el usuario pulsa «Reproducir»
- **THEN** ve la cuenta atrás
