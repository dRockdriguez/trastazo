# actualizaciones Specification

## Purpose

Avisa en las apps de Mac y Windows de que hay una versión nueva y la instala sin tener que reinstalar a mano.

## Requirements

### Requirement: Aviso de versión nueva
Al abrirse, la app de Mac y la de Windows SHALL mirar si hay una versión más nueva publicada en GitHub para su sistema. Si la hay, la biblioteca y la preparación SHALL enseñar un aviso con su número y el botón «Actualizar». Si no la hay, no SHALL enseñar nada.

#### Scenario: Hay una versión más nueva
- **GIVEN** la app 0.2.0 y la 0.3.0 publicada con su instalador
- **WHEN** el usuario abre la app y entra en una canción
- **THEN** la preparación dice que está la versión 0.3.0 y tiene el botón «Actualizar»

#### Scenario: Aviso en la biblioteca
- **GIVEN** la app 0.2.0 y la 0.3.0 publicada con su instalador
- **WHEN** el usuario abre la app
- **THEN** la biblioteca dice que está la versión 0.3.0 y tiene el botón «Actualizar»

#### Scenario: Ya está la última
- **GIVEN** la app 0.3.0 y la 0.3.0 como última publicada
- **WHEN** el usuario abre la app y entra en una canción
- **THEN** no ve ningún aviso de versión

#### Scenario: Página en el navegador
- **WHEN** el usuario abre la página en el navegador
- **THEN** no ve ningún aviso de versión

### Requirement: Nunca mientras se toca
El aviso SHALL verse solo en la biblioteca y en la preparación. La app no SHALL abrir por su cuenta ninguna ventana de actualización.

#### Scenario: La respuesta llega con el juego abierto
- **GIVEN** la app en el juego antes de saber si hay versión nueva
- **WHEN** resulta que la hay
- **THEN** en el juego no aparece nada
- **AND** al volver a la preparación se ve el aviso

### Requirement: Nada sin confirmarlo
La app no SHALL descargar ni instalar nada sin que el usuario lo confirme. «Actualizar» SHALL enseñar las novedades, con la opción de instalar o dejarlo para luego. Lo que se deja para luego SHALL volver a avisarse la próxima vez que se abra la app.

#### Scenario: Ver las novedades
- **GIVEN** el aviso de la 0.3.0
- **WHEN** el usuario pulsa «Actualizar»
- **THEN** ve las novedades de la 0.3.0 en español y todavía no se ha descargado el instalador

#### Scenario: Dejarlo para luego
- **GIVEN** la ventana de las novedades
- **WHEN** el usuario la cierra o la deja para luego, y vuelve a abrir la app
- **THEN** no se ha instalado nada y el aviso de la 0.3.0 vuelve a salir

#### Scenario: No instalar esta versión
- **GIVEN** la ventana de las novedades
- **WHEN** el usuario pulsa «No instalar esta versión» y vuelve a abrir la app
- **THEN** el aviso de la 0.3.0 vuelve a salir

#### Scenario: Sin descarga automática
- **WHEN** el usuario ve la ventana de las novedades
- **THEN** no hay ninguna casilla para instalar actualizaciones sin preguntar

### Requirement: Instalar y volver a abrir
Al confirmar, la app SHALL descargar la versión, cerrarse, sustituirse y volver a abrirse, conservando la interfaz, el plugin con su sonido, los volúmenes y la biblioteca de canciones. En Windows SHALL hacerlo sin enseñar las pantallas del instalador ni pedir permisos de administrador. Antes de cerrarse SHALL preguntar por un vídeo sin guardar, como siempre.

#### Scenario: Actualizar
- **GIVEN** la app 0.2.0 en Aplicaciones, con una interfaz, un plugin con el sonido cambiado, el instrumento al 80 % y el principal al 70 %
- **WHEN** el usuario confirma la instalación de la 0.3.0
- **THEN** la app se cierra, se abre sola y es la 0.3.0
- **AND** la interfaz, el plugin con ese sonido y los dos volúmenes están como estaban

#### Scenario: Actualizar en Windows
- **GIVEN** la app 0.2.0 instalada en Windows, con el instrumento al 80 %, el principal al 70 % y una canción en la biblioteca
- **WHEN** el usuario confirma la instalación de la 0.3.0
- **THEN** la app se cierra, se instala sin pantallas del instalador, se abre sola y es la 0.3.0
- **AND** los dos volúmenes y la canción están como estaban

#### Scenario: Vídeo sin guardar
- **GIVEN** un vídeo grabado sin guardar
- **WHEN** la instalación va a cerrar la app
- **THEN** la app pregunta si se guarda, se descarta o se cancela, y el vídeo no se pierde sin elegirlo

### Requirement: Buscar desde el menú
El menú de la app de Mac y el de la ventana de la app de Windows SHALL incluir «Buscar actualizaciones…», que mira en ese momento y dice el resultado.

#### Scenario: Con la última
- **GIVEN** la última versión instalada y conexión
- **WHEN** el usuario elige «Buscar actualizaciones…»
- **THEN** la app dice que está al día

#### Scenario: Hay una nueva
- **GIVEN** la 0.3.0 publicada y la app 0.2.0
- **WHEN** el usuario elige «Buscar actualizaciones…»
- **THEN** ve las novedades de la 0.3.0, con la opción de instalarla

### Requirement: Sin internet
Sin conexión, la app SHALL abrirse igual y no mostrar errores. Solo al buscar desde el menú SHALL decir que no ha podido comprobarlo.

#### Scenario: Abrir sin conexión
- **GIVEN** un Mac sin conexión
- **WHEN** el usuario abre la app
- **THEN** ve la biblioteca y ningún error ni aviso

#### Scenario: Buscar sin conexión
- **GIVEN** un Mac sin conexión
- **WHEN** el usuario elige «Buscar actualizaciones…»
- **THEN** la app dice que no ha podido comprobarlo

### Requirement: Solo lo auténtico y completo
La app SHALL instalar solo un archivo descargado entero y firmado con la clave de Trastazo. En otro caso no SHALL instalarlo, SHALL decirlo y SHALL seguir la versión que había.

#### Scenario: Descarga cortada
- **GIVEN** una descarga confirmada
- **WHEN** la conexión se corta a la mitad
- **THEN** la app dice que ha fallado, y al volver a abrirla sigue siendo la versión anterior

#### Scenario: Archivo que no es auténtico
- **GIVEN** un instalador firmado con otra clave, o cambiado en un byte después de firmarlo
- **WHEN** el usuario confirma la instalación
- **THEN** no se instala y sigue la versión que había

### Requirement: Solo versiones con su instalador
La app no SHALL ofrecer una versión cuyo instalador firmado para su sistema no esté subido. Publicar una versión SHALL anunciarla a cada sistema solo después de subir su instalador.

#### Scenario: Versión creada sin el instalador de Mac
- **GIVEN** la app de Mac 0.2.0 y la versión 0.3.0 creada en GitHub, sin `Trastazo.dmg` todavía o solo con el de Windows
- **WHEN** el usuario abre la app y después elige «Buscar actualizaciones…»
- **THEN** no sale el aviso, y el menú dice que está al día

#### Scenario: Versión creada sin el instalador de Windows
- **GIVEN** la app de Windows 0.2.0 y la versión 0.3.0 creada en GitHub, sin `Trastazo-Setup.exe` todavía o solo con el de Mac
- **WHEN** el usuario abre la app y después elige «Buscar actualizaciones…»
- **THEN** no sale el aviso, y el menú dice que está al día

#### Scenario: Falla la compilación de Mac o la firma
- **WHEN** se publica la 0.3.0 y falla la compilación de Mac, o falta la clave o no corresponde a la de la app
- **THEN** la 0.3.0 no se anuncia a las apps de Mac y para ellas sigue anunciada la anterior

#### Scenario: Borradores, versiones de prueba y versiones viejas
- **GIVEN** anunciada la 0.3.0
- **WHEN** se publica un borrador, una versión marcada como de prueba o se repite la publicación de la 0.2.0
- **THEN** la anunciada sigue siendo la 0.3.0

### Requirement: Abierta fuera de Aplicaciones
Si la app de Mac se abre desde el instalador, sin copiarla a Aplicaciones, SHALL explicar en la biblioteca y en la preparación que hay que moverla para poder actualizarla.

#### Scenario: Abierta desde el instalador
- **GIVEN** `Trastazo.dmg` abierto
- **WHEN** el usuario abre Trastazo desde él y entra en una canción
- **THEN** la preparación dice que la arrastre a Aplicaciones y la abra desde allí para poder actualizarla
- **AND** puede tocar igual

#### Scenario: Buscar desde el menú
- **GIVEN** la app abierta desde el instalador
- **WHEN** el usuario elige «Buscar actualizaciones…»
- **THEN** la app explica que hay que copiarla a Aplicaciones

### Requirement: Cada sistema se anuncia por separado
Un fallo al compilar, firmar, subir o anunciar la versión de un sistema no SHALL impedir que la del otro se publique y se anuncie.

#### Scenario: Falla Windows
- **WHEN** se publica la 0.3.0 y falla la compilación o la firma de Windows
- **THEN** las apps de Mac la ofrecen y las de Windows siguen con la anterior anunciada

#### Scenario: Falla Mac
- **WHEN** se publica la 0.3.0 y falla la compilación o la firma de Mac
- **THEN** las apps de Windows la ofrecen y las de Mac siguen con la anterior anunciada

#### Scenario: Los dos anuncian a la vez la primera versión
- **GIVEN** que todavía no existe la versión `appcast` de GitHub
- **WHEN** los dos sistemas intentan crearla al mismo tiempo
- **THEN** hay una sola, con los dos anuncios

### Requirement: La versión con ASIO no se actualiza
La app de Windows compilada con ASIO no SHALL buscar actualizaciones, enseñar el aviso ni tener «Buscar actualizaciones…» en su menú.

#### Scenario: Con ASIO y una versión nueva publicada
- **GIVEN** la versión con ASIO y una versión más nueva publicada
- **WHEN** el usuario abre la app y entra en una canción
- **THEN** no ve ningún aviso de versión ni «Buscar actualizaciones…»
