# Spec Delta

## MODIFIED Requirements

### Requirement: Abrir y cerrar el afinador
La app de escritorio SHALL tener un botón «Afinar» en la preparación y en el juego, y MUST NOT tenerlo en la biblioteca ni en el navegador. Al abrirlo en el juego, la canción SHALL pausarse. Al cerrarlo, el usuario SHALL volver a donde estaba. Con una batería elegida como entrada, «Afinar» SHALL estar desactivado.

#### Scenario: Desde la preparación
- **WHEN** el usuario pulsa «Afinar» en la preparación y cierra el afinador
- **THEN** vuelve a la preparación, con la misma pista elegida

#### Scenario: Desde el juego
- **GIVEN** la canción en marcha en el juego
- **WHEN** el usuario pulsa «Afinar» y después cierra el afinador
- **THEN** está en el juego, con la canción en pausa en el punto en el que estaba al abrirlo

#### Scenario: Biblioteca y navegador
- **WHEN** el usuario está en la biblioteca, o usa la página en el navegador
- **THEN** no aparece «Afinar»

#### Scenario: Con batería
- **WHEN** la entrada elegida es una batería, y después una de audio
- **THEN** «Afinar» está desactivado en la preparación y en el juego, y después activado

### Requirement: Señal limpia y sin sonido propio
El afinador SHALL escuchar la señal limpia, también con «Escuchar mi instrumento» apagado. Mientras está abierto, el instrumento MUST NOT oírse por la app. Al cerrarlo, «Escuchar mi instrumento» SHALL estar como antes.

#### Scenario: Con otra mezcla
- **WHEN** la misma entrada llega sin plugin, con un plugin y con cualquier volumen
- **THEN** el resultado del afinador es el mismo

#### Scenario: Guitarra apagada
- **GIVEN** «Escuchar mi instrumento» apagado
- **WHEN** se abre el afinador y se toca
- **THEN** reconoce la cuerda, no se oye el instrumento, y al cerrarlo sigue apagado

#### Scenario: Guitarra encendida
- **GIVEN** «Escuchar mi instrumento» encendido
- **WHEN** se abre el afinador, se toca y se cierra
- **THEN** el instrumento no se oye con el afinador abierto y vuelve a oírse al cerrarlo
