# afinador Specification

## Purpose

Deja afinar la guitarra o el bajo dentro de la app de escritorio, con la afinación que pide la canción.

## Requirements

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

### Requirement: Afinación que se pide
Con una pista de guitarra o de bajo elegida, el afinador SHALL pedir las cuerdas de la afinación de esa pista. Sin pista elegida o con una de batería, SHALL dejar elegir guitarra o bajo, con afinación estándar.

#### Scenario: Drop D
- **GIVEN** una pista de guitarra en Drop D elegida
- **WHEN** se abre el afinador
- **THEN** la sexta cuerda pide Re

#### Scenario: Bajo de 5 cuerdas
- **GIVEN** una pista de bajo de 5 cuerdas elegida
- **WHEN** se abre el afinador
- **THEN** salen las cinco cuerdas

#### Scenario: Sin pista o con batería
- **WHEN** se abre el afinador sin pista elegida o con una de batería
- **THEN** se puede elegir guitarra (Mi La Re Sol Si Mi) o bajo (Mi La Re Sol)

### Requirement: Reconocer la cuerda
El afinador SHALL reconocer solo la cuerda que suena y decir si hay que tensar o aflojar, con una aguja y la diferencia en centésimas de semitono respecto a La = 440 Hz.

#### Scenario: Un semitono alta o baja
- **WHEN** suena cada cuerda al aire de una guitarra y de un bajo de 5 cuerdas, un semitono alta o baja
- **THEN** reconoce la cuerda correcta

### Requirement: Fijar una cuerda
El usuario SHALL poder fijar una cuerda pulsándola. Con una cuerda fijada, el afinador SHALL comparar siempre con ella.

#### Scenario: Más cerca de otra
- **GIVEN** la sexta cuerda fijada
- **WHEN** suena una nota más cercana a la quinta
- **THEN** la diferencia que se muestra es respecto a la sexta

### Requirement: Cuerda afinada
Una cuerda SHALL darse por afinada a 3 centésimas o menos. SHALL marcarse con color y texto, y quedar señalada para ver cuáles faltan.

#### Scenario: A 3 centésimas
- **WHEN** una cuerda suena a 3 centésimas de su nota
- **THEN** sale afinada y queda señalada, también después de dejar de sonar

#### Scenario: A 5 centésimas
- **WHEN** una cuerda suena 5 centésimas baja, y otra vez 5 centésimas alta
- **THEN** la primera vez pide tensar y la segunda, aflojar

### Requirement: Exactitud
Con señales de afinación conocida, el afinador SHALL equivocarse como mucho en 1 centésima, también en el Si grave del bajo.

#### Scenario: Señales conocidas
- **WHEN** suenan señales de frecuencia conocida desde el Si grave del bajo (30,87 Hz) hasta el Mi agudo de la guitarra (329,63 Hz)
- **THEN** la frecuencia medida se aparta de la real 1 centésima como mucho

### Requirement: Rapidez y silencio
La aguja SHALL responder en menos de 0,3 s tras tocar. En silencio o con ruido MUST NOT marcar ninguna nota.

#### Scenario: Tocar una cuerda
- **WHEN** se toca una cuerda, también el Si grave del bajo
- **THEN** la aguja responde en menos de 0,3 s

#### Scenario: Silencio y ruido
- **WHEN** por la entrada no llega nada, o llega solo ruido
- **THEN** no se marca ninguna nota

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

### Requirement: Sin entrada o sin permiso
Si falta la entrada o el permiso del micrófono, el afinador SHALL decirlo y explicar cómo arreglarlo.

#### Scenario: Permiso denegado
- **GIVEN** el permiso del micrófono denegado
- **WHEN** se abre el afinador
- **THEN** dice que falta el permiso y dónde se activa en ese sistema

#### Scenario: Entrada que falta
- **GIVEN** ninguna entrada elegida, o la elegida desenchufada
- **WHEN** se abre el afinador
- **THEN** dice que falta la entrada y cómo arreglarlo
