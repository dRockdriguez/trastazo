# trastazo

Aplicación para practicar guitarra, bajo y batería con partituras de Guitar Pro, al estilo de Rocksmith.

- La guitarra y el bajo entran por una interfaz de audio y suenan a través de un plugin VST3 o AU.
- La batería electrónica entra por MIDI.
- Se puede practicar con bucles y control de velocidad, y habrá un modo juego con puntuación.

El proyecto está empezando. Tiene dos pantallas:

- **Preparación:** se abre la partitura y se elige la pista que se va a tocar. En la app, también la entrada, la salida y el plugin de la guitarra.
- **Juego:** las notas llegan por una autopista en 3D, con botones para reproducir, pausar y volver al principio. La barra espaciadora también pausa y reanuda. Se puede elegir si la cuerda más grave va abajo o arriba.

Para practicar un trozo:

- Al pulsar un compás en el minimapa, la canción salta a él. Con el teclado, las flechas izquierda y derecha van al compás anterior y al siguiente.
- Al arrastrar por el minimapa, se marca un trozo que se repite hasta pulsar «Quitar repetición».
- La velocidad se elige entre el 50 y el 100 %.
- Con «Separación» se elige cuánto se separan las notas en la autopista, entre el 100 y el 200 %.
- Antes de empezar hay una cuenta atrás de un compás, que se puede desactivar. Las vueltas del trozo van seguidas, sin cuenta.

En la app de Mac y Windows suena la canción, con sonidos generados a partir de la partitura, y tu guitarra o tu bajo suenan por el plugin que elijas:

- En el panel «Pistas» se enciende, se silencia y se ajusta el volumen de cada una. Para oírte solo a ti, desactiva la que tocas.
- Cada pista cambia de sonido donde lo marca la partitura, por ejemplo de guitarra limpia a distorsión.
- El metrónomo tiene su botón y su volumen. Apagarlo no quita los clics de la cuenta atrás, que tiene su propio botón.
- «Principal» sube o baja todo a la vez, y «Mi instrumento», solo tu guitarra o tu bajo.
- Al bajar la velocidad, el tono no cambia.

La app todavía no puntúa lo que tocas.

## Probar la app de Mac

Hace falta macOS 12 o posterior, y macOS 13.3 o posterior para grabar vídeo. Sirve para Mac con Apple Silicon y con Intel.

1. Descarga `Trastazo.dmg` de la [última versión](https://github.com/dRockdriguez/trastazo/releases/latest), ábrelo y arrastra Trastazo a Aplicaciones.
2. Abre la app. No está firmada con una cuenta de Apple: la primera vez, ve a Ajustes del Sistema, Privacidad y seguridad, y pulsa «Abrir igualmente».
3. En **Sonido**, elige la entrada, la salida y el plugin. Para oír solo la canción basta con la salida. macOS pedirá permiso para usar el micrófono: es la entrada de la guitarra. Con cada versión nueva puede volver a pedirlo.
4. Pulsa «Escuchar mi guitarra». Empieza apagada cada vez que abres la app.

La primera vez que enciendas «Grabar vídeo», macOS pedirá permiso para usar la cámara. Si dijiste que no, se cambia en Ajustes del Sistema, Privacidad y seguridad, Cámara.

El menú **Medidas** copia las imágenes por segundo y los cortes de audio desde la última vez.

## Probar la app de Windows

Hace falta Windows 10 o 11, de 64 bits.

1. Descarga `Trastazo-Setup.exe` de la [última versión](https://github.com/dRockdriguez/trastazo/releases/latest) y ábrelo. No está firmado: si Windows avisa de que ha protegido tu PC, pulsa «Más información» y «Ejecutar de todas formas».
2. Abre Trastazo desde el menú Inicio.
3. En **Sonido**, elige la entrada, la salida y el plugin, que tiene que ser VST3. Para oír solo la canción basta con la salida.
4. Pulsa «Escuchar mi guitarra». Empieza apagada cada vez que abres la app.

La app usa el modo de Windows con menos retardo en tu interfaz. Si es el exclusivo, mientras Trastazo está abierto los demás programas no suenan por ella.

Para grabar vídeo, Windows tiene que dejar que las aplicaciones de escritorio usen la cámara: Configuración, Privacidad y seguridad (en Windows 10, Privacidad), Cámara.

El menú **Medidas** está arriba, dentro de la ventana. La app se quita en Configuración, Aplicaciones.

## Publicar una versión

1. Entra en [crear una versión](https://github.com/dRockdriguez/trastazo/releases/new).
2. En la etiqueta, escribe el número nuevo, como `v0.1.0`, y elige crearla desde `main`.
3. Pulsa «Publish release».

GitHub compila la app para los dos sistemas, pasa los tests y añade `Trastazo.dmg` y `Trastazo-Setup.exe` a esa versión. Tarda cerca de media hora: hasta entonces, la versión aparece sin los instaladores. También vale con subir la etiqueta: `git tag v0.1.0 && git push origin v0.1.0`.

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

Es igual que la app, pero sin sonido. La autopista necesita un navegador con WebGL 2. Hace falta [Node.js](https://nodejs.org) 22 o posterior:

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
