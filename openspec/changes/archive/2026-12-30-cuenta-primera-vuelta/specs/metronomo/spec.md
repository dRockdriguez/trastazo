## MODIFIED Requirements

### Requirement: Cuenta atrás con sonido
En la app de Mac, cada número de la cuenta atrás SHALL sonar con un clic, más fuerte el primero, también con el metrónomo apagado. SHALL usar el volumen del metrónomo. Con la cuenta atrás desactivada no suena ninguno de estos clics.

#### Scenario: Metrónomo apagado
- **GIVEN** una canción en 4/4 a 120 pulsos por minuto, con el metrónomo apagado y la cuenta atrás activada
- **WHEN** el usuario pulsa «Reproducir»
- **THEN** suenan 4 clics, a los 0,000, 0,500, 1,000 y 1,500 segundos, y a los 2,000 empieza la canción, sin más clics

#### Scenario: Cada vuelta de un trozo
- **GIVEN** la misma canción con un trozo de 6 segundos y la misma configuración
- **WHEN** da 3 vueltas
- **THEN** suenan los 4 clics de la cuenta antes de la primera y ninguno más

#### Scenario: Cien vueltas con el metrónomo encendido
- **GIVEN** un trozo de 6 segundos, con la cuenta atrás activada y el metrónomo encendido
- **WHEN** da 100 vueltas
- **THEN** cada clic de la canción suena a su hora, con un error máximo de 1 ms

#### Scenario: Cuenta atrás desactivada
- **GIVEN** la cuenta atrás desactivada y el metrónomo encendido
- **WHEN** el usuario pulsa «Reproducir»
- **THEN** la canción empieza sin cuenta, y su primer pulso suena una sola vez

#### Scenario: Pausar durante la cuenta
- **GIVEN** la cuenta por el 2
- **WHEN** el usuario pausa
- **THEN** no suena ningún clic más
