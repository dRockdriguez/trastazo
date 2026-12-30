# metronomo Specification

## Purpose

Marca el pulso de la canción y el de la cuenta atrás con clics, para poder tocar a tiempo.

## Requirements

### Requirement: Marcar los pulsos
En la app de Mac, con el metrónomo encendido, SHALL sonar un clic en cada pulso de la canción, más fuerte en el primero de cada compás. Hay un pulso por cada unidad del denominador: 6 en un 6/8. En una anacrusa se cuentan desde el final del compás y ninguno es fuerte. El error máximo SHALL ser de 1 ms.

#### Scenario: Cambio de tempo
- **GIVEN** una canción en 4/4 a 120 pulsos por minuto y a 90 desde el compás 3, que empieza en el segundo 4,000
- **WHEN** se reproduce al 100 % y sin cuenta atrás
- **THEN** hay un clic cada 0,500 segundos hasta el 3,500, y después en el 4,000, 4,667, 5,333, 6,000 y 6,667
- **AND** son fuertes los del 0,000, 2,000, 4,000 y 6,667

#### Scenario: 3/4 y 6/8
- **GIVEN** un compás de 3/4 y otro de 6/8, a 120 negras por minuto
- **WHEN** suenan
- **THEN** el primero tiene 3 clics, uno cada 0,500 segundos, y el segundo, 6, uno cada 0,250
- **AND** solo es fuerte el primero de cada compás

#### Scenario: Anacrusa
- **GIVEN** una canción en 4/4 a 120 pulsos por minuto que empieza con una anacrusa de una negra
- **WHEN** se reproduce sin cuenta atrás
- **THEN** suena un clic flojo en el 0,000 y uno fuerte en el 0,500

#### Scenario: Al 50 %
- **GIVEN** una canción a 120 pulsos por minuto, al 50 %
- **WHEN** se reproduce
- **THEN** hay un clic por segundo, con el mismo sonido que al 100 %

### Requirement: Apagar el metrónomo
El juego SHALL tener un botón que enciende y apaga los clics de la canción, sin pararla. SHALL empezar encendido cada vez que se abre la app y mantenerse al cambiar de pista y de archivo.

#### Scenario: Apagarlo en marcha
- **GIVEN** la canción en marcha con el metrónomo encendido
- **WHEN** el usuario lo apaga
- **THEN** a los 20 ms no suena ningún clic y la canción sigue sonando

#### Scenario: Volver a encenderlo
- **GIVEN** el metrónomo apagado en el segundo 5,200 de una canción a 120 pulsos por minuto
- **WHEN** el usuario lo enciende
- **THEN** el primer clic suena en el 5,500

#### Scenario: Todas las pistas desactivadas
- **GIVEN** todas las pistas desactivadas, la guitarra apagada y el metrónomo encendido
- **WHEN** la canción se reproduce
- **THEN** solo suenan los clics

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
