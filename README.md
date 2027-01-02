# trastazo

Aplicación para practicar guitarra, bajo y batería con partituras de Guitar Pro, al estilo de Rocksmith.

- La guitarra y el bajo entran por una interfaz de audio y suenan a través de un plugin VST3 o AU.
- La batería electrónica entra por MIDI.
- Se puede practicar con bucles y control de velocidad, y habrá un modo juego con puntuación.

El proyecto está empezando. La app tiene tres pantallas; el navegador, solo las dos últimas:

- **Biblioteca:** las canciones guardadas en la app. Es lo primero que se ve.
- **Preparación:** se elige la pista que se va a tocar. En el navegador, aquí se abre la partitura; en la app, además se eligen la entrada, la salida y, con guitarra o bajo, el plugin.
- **Juego:** las notas llegan por una autopista en 3D, con botones para reproducir, pausar y volver al principio. La barra espaciadora también pausa y reanuda. Se puede elegir si la cuerda más grave va abajo o arriba.

La app y la página tienen aspecto de videojuego, con un local de ensayo detrás de la biblioteca y de la preparación.

- En la preparación, las pistas son un menú: la elegida se ve en ámbar, con sus datos debajo.
- En la app, **Sonido** está arriba a la derecha, con el nivel de entrada siempre a la vista. El botón abre un panel con la entrada, la salida, el plugin (o los pads, con una batería), «Escuchar mi instrumento» y los volúmenes. Los avisos se ven también con el panel cerrado.
- Con el teclado, las flechas arriba y abajo eligen la pista, Enter toca y Esc cierra el panel Sonido o vuelve a la pantalla anterior. La ventana «Tu vídeo» no se cierra con Esc.

Para practicar un trozo:

- Al pulsar un compás en el minimapa, la canción salta a él. Con el teclado, las flechas izquierda y derecha van al compás anterior y al siguiente.
- Al arrastrar por el minimapa, se marca un trozo que se repite hasta pulsar «Quitar repetición».
- La velocidad se elige entre el 50 y el 100 %.
- Con «Separación» se elige cuánto se separan las notas en la autopista, entre el 100 y el 200 %.
- Antes de empezar hay una cuenta atrás de un compás, que se puede desactivar. Las vueltas del trozo van seguidas, sin cuenta.

En la app de Mac y Windows suena la canción, con sonidos generados a partir de la partitura, y tu instrumento:

- «Entrada» reúne todo lo enchufado: las interfaces y los micrófonos, en «Audio», y las baterías, en «MIDI». Se usa una sola cada vez, y la app recuerda la elegida.
- Con una de audio, la guitarra o el bajo suenan por el plugin que elijas. Con una batería, sus golpes suenan con los sonidos de la canción, se pueden cambiar las piezas de los pads y no hace falta permiso para el micrófono.
- Un solo botón, «Escuchar mi instrumento», en el panel Sonido y arriba en el juego, enciende y apaga lo que suena de esa entrada. Cambiar de entrada o de salida lo apaga.

- En el panel «Pistas» se enciende, se silencia y se ajusta el volumen de cada una. Para oírte solo a ti, desactiva la que tocas.
- Cada pista cambia de sonido donde lo marca la partitura, por ejemplo de guitarra limpia a distorsión.
- El metrónomo tiene su botón y su volumen. Apagarlo no quita los clics de la cuenta atrás, que tiene su propio botón.
- «Principal» sube o baja todo a la vez, y «Mi instrumento», solo lo que tocas.
- Al bajar la velocidad, el tono no cambia.

En el juego, la app comprueba lo que tocas y cuenta las notas o los golpes correctos e incorrectos: la guitarra y el bajo, con una entrada de audio y «Escuchar mi instrumento» encendido; la batería, con ella elegida en «Entrada».

## Afinador

En la app de Mac y Windows, el botón **Afinar** está en la preparación, junto a «Sonido», y en el juego, donde además pausa la canción. Se cierra con «Cerrar» o con Esc. Con una batería elegida está desactivado.

- Pide las cuerdas de la afinación de la pista elegida, también las de bajo de 5 cuerdas o Drop D. Sin pista o con una de batería, eliges guitarra o bajo, con afinación estándar. La cejilla no se tiene en cuenta.
- Reconoce solo la cuerda que suena y dice «Tensa» o «Afloja», con una aguja y la diferencia en centésimas de semitono respecto a La = 440 Hz. A 3 centésimas o menos sale «Afinada» y la cuerda queda señalada, para ver cuáles faltan. La marca se quita si vuelve a sonar desafinada, y todas se borran al cerrar.
- Al pulsar una cuerda se fija, y se compara siempre con ella. Al pulsarla otra vez se suelta.
- Escucha la señal limpia, aunque «Escuchar mi instrumento» esté apagado, y mientras está abierto tu instrumento no suena por la app. El monitor directo de la interfaz no pasa por la app y no se puede silenciar desde ella.
- Si falta la entrada o el permiso del micrófono, dice cómo arreglarlo.

## Biblioteca

- «Añadir canciones» admite uno o varios archivos `.gp3`, `.gp4`, `.gp5`, `.gpx` o `.gp`. La app guarda una copia de cada uno y no toca el original, que después puedes mover o borrar. Avisa de los que no puede leer o guardar y de los que ya estaban, aunque tengan otro nombre.
- Al pulsar el título de una canción se abre en la preparación, con la última pista que elegiste en ella. «Volver a la biblioteca» te trae de vuelta.
- De cada una se ven el artista, los instrumentos, las veces tocada, el tiempo tocado y la última vez. El tiempo no cuenta las pausas ni la cuenta atrás. La canción suma una vez tocada cuando llega al final y ha sonado al menos la mitad.
- «Buscar» mira en el título y el artista de todas las carpetas, sin distinguir mayúsculas ni tildes. «Ordenar por» ordena por título, artista, veces tocada o última vez.
- «Añadir carpeta» copia a la biblioteca una carpeta del ordenador con su nombre, sus subcarpetas (también las vacías) y sus partituras, sin modificar la original. Ignora lo oculto y los demás archivos. Una carpeta que ya existe en el mismo sitio se completa, y una canción que ya estaba no se duplica: solo cambia de carpeta si estaba en «Sin carpeta». Mientras añade se puede cancelar, y al terminar dice cuántas ha añadido, cuántas ya estaban y cuáles no ha podido leer. Para traer partituras nuevas, vuelve a añadir la carpeta.
- Las carpetas forman un árbol que se pliega y despliega: se crean, también como subcarpetas, se renombran y se borran. Al elegir una se ven sus canciones y las de sus subcarpetas. Para mover canciones, márcalas, elige el destino en «Mover a» y pulsa «Mover». Al borrar una carpeta se borran también sus subcarpetas, con confirmación, y las canciones pasan a «Sin carpeta».
- «Quitar» pide confirmación y borra la copia y los datos de la canción, no el original.

La biblioteca se guarda en tu ordenador, en esta carpeta:

| Sistema | Carpeta |
| --- | --- |
| Mac | `~/Library/Application Support/trastazo/library/` |
| Windows | `%APPDATA%\trastazo\library\` |

Dentro están `library.json`, con las canciones, las carpetas y sus datos, y `songs/`, con las copias. Al desinstalar la app, la biblioteca se conserva. Para hacer una copia de seguridad, copia la carpeta entera con la app cerrada.

Para probar la app con 500 canciones, `node scripts/seed-library.mjs <carpeta>` crea una biblioteca de prueba en la carpeta que le indiques. Se niega si allí ya hay un `library.json`.

## Probar la app de Mac

Hace falta macOS 12 o posterior, y macOS 13.3 o posterior para grabar vídeo. Sirve para Mac con Apple Silicon y con Intel.

1. Descarga `Trastazo.dmg` de la [última versión](https://github.com/dRockdriguez/trastazo/releases/latest), ábrelo y arrastra Trastazo a Aplicaciones.
2. Abre la app. No está firmada con una cuenta de Apple: la primera vez, ve a Ajustes del Sistema, Privacidad y seguridad, y pulsa «Abrir igualmente».
3. Al abrir una canción, pulsa **Sonido** y elige la entrada, la salida y el plugin. Para oír solo la canción basta con la salida. Con una entrada de audio, macOS pedirá permiso para usar el micrófono: así llega la guitarra. Con cada versión nueva puede volver a pedirlo.
4. Pulsa «Escuchar mi instrumento». Empieza apagado cada vez que abres la app.

La primera vez que enciendas «Grabar vídeo», macOS pedirá permiso para usar la cámara. Si dijiste que no, se cambia en Ajustes del Sistema, Privacidad y seguridad, Cámara.

El menú **Medidas** copia las imágenes por segundo y los cortes de audio desde la última vez.

## Actualizar la app de Mac

Al abrirse, la app mira si hay una versión más nueva. Si la hay, la biblioteca y la preparación lo avisan con el botón «Actualizar», que enseña las novedades y deja instalarla o dejarlo para luego. No se descarga nada sin confirmarlo. También se puede buscar con **Trastazo**, «Buscar actualizaciones…», en la barra de menús.

La primera versión que sabe actualizarse se instala a mano, como se explica arriba. Para actualizarse, la app tiene que estar en Aplicaciones, no abierta desde `Trastazo.dmg`.

## Actualizar la app de Windows

Avisa igual que la de Mac, y también se puede buscar con **Trastazo**, «Buscar actualizaciones…», en el menú de la ventana. Al confirmar, descarga el instalador, se cierra, se actualiza y se vuelve a abrir.

La primera versión que sabe actualizarse se instala a mano, como se explica abajo. La versión con ASIO no se actualiza sola.

## Probar la app de Windows

Hace falta Windows 10 o 11, de 64 bits.

1. Descarga `Trastazo-Setup.exe` de la [última versión](https://github.com/dRockdriguez/trastazo/releases/latest) y ábrelo. No está firmado: si Windows avisa de que ha protegido tu PC, pulsa «Más información» y «Ejecutar de todas formas».
2. Abre Trastazo desde el menú Inicio.
3. Al abrir una canción, pulsa **Sonido** y elige la entrada, la salida y el plugin, que tiene que ser VST3. Para oír solo la canción basta con la salida.
4. Pulsa «Escuchar mi instrumento». Empieza apagado cada vez que abres la app.

La app usa el modo de Windows con menos retardo en tu interfaz. Si es el exclusivo, mientras Trastazo está abierto los demás programas no suenan por ella.

Para grabar vídeo, Windows tiene que dejar que las aplicaciones de escritorio usen la cámara: Configuración, Privacidad y seguridad (en Windows 10, Privacidad), Cámara.

El menú **Medidas** está arriba, dentro de la ventana. La app se quita en Configuración, Aplicaciones.

## Publicar una versión

1. Entra en [crear una versión](https://github.com/dRockdriguez/trastazo/releases/new).
2. En la etiqueta, escribe el número nuevo, como `v0.1.0`, y elige crearla desde `main`.
3. Pulsa «Publish release».

GitHub compila la app para los dos sistemas, pasa los tests y añade `Trastazo.dmg` y `Trastazo-Setup.exe` a esa versión. Tarda cerca de media hora: hasta entonces, la versión aparece sin los instaladores. También vale con subir la etiqueta: `git tag v0.1.0 && git push origin v0.1.0`.

Al terminar la parte de cada sistema, la versión se anuncia a sus apps instaladas, aunque la del otro falle. Las apps comprueban que el instalador esté firmado con la clave de Trastazo. No se anuncian los borradores, las versiones de prueba ni las más viejas que la anunciada. Las novedades que enseña la app son la descripción de la versión en GitHub en ese momento: escríbela antes de publicar o mientras compila. Si la cambias después, repite el trabajo «Publicar la versión» de «App para Mac» y de «App para Windows».

Hay un anuncio por sistema, `appcast.xml` (Mac) y `appcast-windows.xml`, en la versión [`appcast`](https://github.com/dRockdriguez/trastazo/releases/tag/appcast), que se crea sola. **No la borres:** sin ella las apps instaladas no encuentran las versiones nuevas.

La firma usa el secreto `SPARKLE_PRIVATE_KEY` del repositorio, y las dos apps llevan su clave pública, `desktop/sparkle-public-key.txt`. Guarda una copia de la clave privada fuera de GitHub. Si se pierde, las apps instaladas no aceptarán ninguna versión nueva: hay que crear otro par de claves con `generate_keys` de [Sparkle](https://sparkle-project.org), cambiar el secreto y la clave pública, publicar y volver a instalar a mano una vez.

El instalador de cada cambio fusionado, sin publicar, queda en [App para Mac](https://github.com/dRockdriguez/trastazo/actions/workflows/app-mac.yml) y [App para Windows](https://github.com/dRockdriguez/trastazo/actions/workflows/app-windows.yml), dentro de cada ejecución.

## Generarla en tu Mac

La primera vez, instala lo necesario con [Homebrew](https://brew.sh) y descarga el código:

```sh
xcode-select --install
brew install cmake node
git clone https://github.com/dRockdriguez/trastazo.git
```

Después, cada vez que quieras la última versión, abre con doble clic `scripts/build-mac.command`. Actualiza el código, compila la app y te enseña en el Finder el instalador, `Trastazo.dmg`. Ábrelo y arrastra Trastazo a Aplicaciones.

Los tests de `desktop/` se compilan y se pasan así:

```sh
(cd ui && npm ci && npm run build)
cmake -S desktop -B desktop/build -DCMAKE_BUILD_TYPE=Release
cmake --build desktop/build --parallel
ctest --test-dir desktop/build --output-on-failure
```

## Probar la interfaz en el navegador

Es igual que la app, pero sin sonido ni biblioteca. La autopista necesita un navegador con WebGL 2. Hace falta [Node.js](https://nodejs.org) 22 o posterior:

```sh
cd ui
npm install
npm run dev
```

Después se abre en el navegador la dirección que aparece. Los tests se ejecutan con `npm test` y el linter con `npm run lint`.

## Sonidos

Los instrumentos son de [GeneralUser GS](https://www.schristiancollins.com), de S. Christian Collins, en la versión reducida que incluye [alphaTab](https://github.com/CoderLine/alphaTab). Su licencia permite usarlo en programas y va dentro de la app.

## Vídeo

El vídeo se crea con [Mediabunny](https://mediabunny.dev), con licencia MPL 2.0. Si el sistema no puede codificar el sonido en AAC, se usa su codificador, `@mediabunny/aac-encoder`, que lleva parte de [FFmpeg](https://ffmpeg.org), con licencia LGPL 2.1. Las licencias van dentro de la app.

## Aspecto

La letra es [Jost](https://github.com/indestructible-type/Jost), de The Jost Project Authors, con licencia SIL Open Font License 1.1, del paquete `@fontsource-variable/jost`. Va incluida, con su licencia, y no se pide nada a internet.

El fondo es propio: `ui/src/assets/local-de-ensayo.jpg`, generado a partir de `ui/scripts/local-de-ensayo-escena.js`, una escena de Three.js con las formas y las texturas creadas por código.

Para revisar las pantallas, `npm run build && node scripts/check-visual.mjs --output <carpeta>`, en `ui/`, guarda una captura de cada una a 1440×820 y 1000×700, y avisa de controles fuera de la vista y de textos con poco contraste. Necesita Google Chrome.
