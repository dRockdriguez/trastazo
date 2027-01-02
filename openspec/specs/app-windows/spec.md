# app-windows Specification

## Purpose

Lleva a Windows la app de escritorio, con su instalador y con los aparatos de audio de Windows.

## Requirements

### Requirement: La misma app en Windows
En Windows 10 y 11 de 64 bits, la app SHALL hacer lo mismo que la de Mac: preparación, juego, guitarra con plugin, avisos, ajustes recordados, «Copiar medidas» y, en la versión sin ASIO, actualizarse como dice la capacidad `actualizaciones`. Los textos SHALL hablar de Windows donde en Mac hablan del Mac.

#### Scenario: Tests en Windows
- **WHEN** se compila la app en Windows
- **THEN** pasan los mismos tests de `desktop/` que en Linux y en Mac

#### Scenario: Volver a abrirla
- **GIVEN** en Windows, el volumen del instrumento al 80 % y el panel de pistas plegado
- **WHEN** el usuario cierra la app y la vuelve a abrir
- **THEN** los dos están como los dejó y la guitarra está apagada

#### Scenario: Copiar medidas
- **WHEN** el usuario elige «Copiar medidas» en el menú «Medidas» de la ventana
- **THEN** quedan copiadas las mismas medidas que en Mac

#### Scenario: Textos según el sistema
- **WHEN** se muestran los avisos del permiso y del acople en Windows, y después en Mac
- **THEN** en Windows ninguno nombra macOS ni el Mac, y en Mac no cambian

#### Scenario: Sin actualizaciones
- **GIVEN** la versión con ASIO y una versión más nueva publicada
- **WHEN** el usuario abre la app de Windows y entra en una canción
- **THEN** no ve ningún aviso de versión ni «Buscar actualizaciones…»

#### Scenario: Con una versión nueva
- **GIVEN** una versión más nueva publicada con su instalador de Windows
- **WHEN** el usuario abre la app de Windows sin ASIO y entra en una canción
- **THEN** ve el aviso de versión, y el menú de la ventana tiene «Buscar actualizaciones…»

### Requirement: Instalar y desinstalar
`Trastazo-Setup.exe` SHALL instalar la app con un acceso en el menú Inicio y permitir desinstalarla. Si falta WebView2, SHALL descargarlo e instalarlo. La app SHALL abrirse sin instalar nada más a mano.

#### Scenario: Windows limpio
- **GIVEN** un Windows sin Trastazo
- **WHEN** se ejecuta el instalador y se abre la app desde su acceso del menú Inicio
- **THEN** la app sigue abierta y enseña la biblioteca

#### Scenario: Sin WebView2
- **GIVEN** un Windows sin WebView2 y con conexión a internet
- **WHEN** se ejecuta el instalador
- **THEN** WebView2 queda instalado y la app enseña la biblioteca

#### Scenario: Desinstalar
- **GIVEN** la app instalada
- **WHEN** se desinstala
- **THEN** ya no están el programa, su acceso ni su entrada en la lista de aplicaciones

### Requirement: Publicar los dos instaladores
Al crear una versión en GitHub, SHALL aparecer en ella `Trastazo.dmg` y `Trastazo-Setup.exe`, con el mismo número. Si falla uno, el otro SHALL publicarse igual. La app de Windows SHALL compilarse al fusionar en `main`, al crear una versión o a mano, y no en cada pull request.

#### Scenario: Versión nueva
- **WHEN** se crea la versión `v0.2.0` y terminan las dos compilaciones
- **THEN** esa versión tiene los dos instaladores, y las dos apps dicen que son la 0.2.0

#### Scenario: Falla uno
- **WHEN** se crea una versión y falla la compilación de uno de los dos sistemas
- **THEN** la versión tiene el instalador del otro

#### Scenario: Los dos a la vez
- **GIVEN** una etiqueta sin versión creada en GitHub
- **WHEN** los dos sistemas intentan crear la versión al mismo tiempo
- **THEN** hay una sola versión, con los dos instaladores

### Requirement: Versión con ASIO y versión sin ASIO
La app SHALL poder compilarse con ASIO y sin él. La versión publicada SHALL ir sin ASIO y ofrecer solo los aparatos normales de Windows. La versión con ASIO es solo para David: no SHALL publicarse ni quedar en GitHub de forma que otra persona pueda usarla.

#### Scenario: Sin ASIO
- **GIVEN** un PC con una interfaz que tiene driver ASIO
- **WHEN** el usuario abre las listas de entrada y de salida de la versión sin ASIO
- **THEN** ve los aparatos normales de Windows y ninguno de ASIO

#### Scenario: Con ASIO
- **GIVEN** el mismo PC
- **WHEN** David abre las listas en la versión con ASIO
- **THEN** ve los aparatos normales y, distinguida por su nombre, la interfaz ASIO
- **AND** la guitarra suena con cualquiera de los dos

#### Scenario: Al crear una versión
- **WHEN** se crea una versión en GitHub
- **THEN** el instalador de Windows que se publica es el que va sin ASIO

### Requirement: Entrada y salida de la misma interfaz ASIO
Con ASIO, la entrada y la salida SHALL ser de la misma interfaz: al elegir una, SHALL ponerse también la otra. Si después se elige un aparato normal en un lado, el otro SHALL quedar sin elegir, con el aviso de lo que falta. La app SHALL ofrecer solo las interfaces ASIO conectadas.

#### Scenario: Elegir una entrada ASIO
- **GIVEN** una salida normal de Windows elegida
- **WHEN** el usuario elige la entrada 2 de una interfaz ASIO
- **THEN** la salida pasa a ser esa interfaz

#### Scenario: Elegir una salida ASIO
- **WHEN** el usuario elige como salida una interfaz ASIO que no es la de la entrada
- **THEN** la entrada pasa a ser la primera de esa interfaz
- **AND** si la entrada 2 de esa interfaz ya estaba elegida, sigue siendo la 2

#### Scenario: Pasar a un aparato normal
- **GIVEN** una interfaz ASIO en la entrada y en la salida
- **WHEN** el usuario elige una salida normal de Windows
- **THEN** la entrada queda sin elegir y la app avisa de que falta para oír la guitarra

#### Scenario: Driver sin interfaz
- **GIVEN** un driver ASIO instalado y su interfaz desenchufada
- **WHEN** el usuario abre la app
- **THEN** esa interfaz no está entre las que se pueden elegir

### Requirement: Bloques y modo de menor retardo
La app SHALL usar bloques de 64 muestras o, si el aparato no los admite, el tamaño admitido siguiente. Con los aparatos normales de Windows, SHALL usar el modo que dé el bloque más corto y, si ese no se puede abrir, el siguiente.

#### Scenario: Tamaño de bloque
- **WHEN** el usuario elige un aparato que admite 32, 64 y 128 muestras, y después otro que solo admite 128 y 256
- **THEN** el primero trabaja con 64 y el segundo, con 128

#### Scenario: Dos modos
- **GIVEN** un aparato a 48000 Hz que en modo compartido admite 480 muestras y en exclusivo, 128
- **WHEN** el usuario lo elige
- **THEN** se abre en modo exclusivo con 128
- **AND** si los dos modos admiten 128, se abre en compartido

#### Scenario: El mejor modo no se abre
- **GIVEN** el mismo aparato, con el modo exclusivo ocupado por otra app
- **WHEN** el usuario lo elige
- **THEN** se abre en modo compartido con 480, sin aviso de error

### Requirement: Aparato que se desenchufa en Windows
Si se desenchufa la interfaz en uso, normal o ASIO, la app SHALL decir cuál falta, apagar la guitarra y no pasar a otra. Al volver a conectarla, SHALL recuperarla con la guitarra apagada.

#### Scenario: Desenchufar mientras se toca
- **GIVEN** la guitarra encendida por una interfaz y la canción en marcha
- **WHEN** el usuario la desenchufa
- **THEN** la app dice qué interfaz falta, la guitarra queda apagada y no se abre ningún otro aparato
- **AND** la canción sigue en marcha

#### Scenario: Volver a enchufarla
- **GIVEN** el aviso de que falta la interfaz
- **WHEN** el usuario la enchufa
- **THEN** el aviso desaparece y la guitarra sigue apagada hasta que la enciende

### Requirement: Plugins en Windows
En Windows, la app SHALL mostrar los plugins VST3 instalados, abrir la ventana del elegido y recordar su sonido. No SHALL mostrar AudioUnit, que solo existe en Mac.

#### Scenario: Cargar un VST3
- **GIVEN** un plugin VST3 de efecto que guarda un valor
- **WHEN** la app lo carga en Windows, se cambia el valor y se carga otra vez con el sonido guardado
- **THEN** la guitarra pasa por él y el valor es el que se guardó

#### Scenario: ToneGrid
- **GIVEN** ToneGrid instalado en VST3
- **WHEN** David lo elige, cambia su sonido en su ventana y vuelve a abrir la app
- **THEN** ToneGrid está elegido y suena como lo dejó

### Requirement: Permiso del micrófono en Windows
Si Windows no deja usar el micrófono, la app SHALL explicar que se activa en Configuración, en Privacidad y seguridad, Micrófono, también para las aplicaciones de escritorio. El resto SHALL seguir funcionando y la canción, sonando por la salida elegida.

#### Scenario: Permiso denegado
- **GIVEN** el acceso al micrófono desactivado en Windows, para todo o solo para las aplicaciones de escritorio
- **WHEN** el usuario elige entrada y salida, o abre la app con ellas ya elegidas
- **THEN** ve dónde se activa y no puede encender la guitarra
- **AND** puede reproducir la canción, que suena por la salida

#### Scenario: Permiso concedido o sin decidir
- **WHEN** ninguno de esos ajustes de Windows dice que esté denegado
- **THEN** no aparece el aviso

### Requirement: Aviso de acople en Windows
Si están elegidos a la vez el micrófono y los altavoces del PC, la app SHALL avisar de que se pueden acoplar, sin impedir usarlos. No SHALL avisar con aparatos USB, Bluetooth o ASIO, con auriculares ni con el sonido de una pantalla.

#### Scenario: Micrófono y altavoces del PC
- **WHEN** el usuario elige el micrófono y los altavoces internos del PC
- **THEN** ve el aviso de acople, que habla del PC, y puede encender la guitarra

#### Scenario: Otras combinaciones
- **GIVEN** el aviso de acople a la vista
- **WHEN** el usuario cambia la salida por unos auriculares, una pantalla HDMI o una interfaz USB
- **THEN** el aviso desaparece

### Requirement: Fluidez y sonido sin cortes en Windows
Al tocar durante 5 minutos con el plugin en el PC de David, la autopista SHALL ir a 59 imágenes por segundo o más, de media, y el sonido SHALL tener 0 cortes, con ASIO y sin él.

#### Scenario: Cinco minutos con ToneGrid
- **GIVEN** la versión con ASIO, ToneGrid y la guitarra encendida
- **WHEN** David toca 300 segundos de canción con su interfaz en ASIO, y otros 300 con ella como aparato normal
- **THEN** «Copiar medidas» da en las dos pruebas 59 imágenes por segundo o más y 0 cortes

#### Scenario: Comparar el retardo
- **WHEN** David toca con ASIO y sin él en su interfaz
- **THEN** dice si nota el retardo en cada caso, sin un límite en milisegundos
