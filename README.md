# trastazo

Aplicación para practicar guitarra, bajo y batería con partituras de Guitar Pro, al estilo de Rocksmith.

- La guitarra y el bajo entran por una interfaz de audio y suenan a través de un plugin VST3 o AU.
- La batería electrónica entra por MIDI.
- Se puede practicar con bucles y control de velocidad, y habrá un modo juego con puntuación.

El proyecto está empezando. Tiene dos pantallas:

- **Preparación:** se abre la partitura y se elige la pista que se va a tocar. En la app de Mac, también la entrada, la salida y el plugin de la guitarra.
- **Juego:** las notas llegan por una autopista en 3D, con botones para reproducir, pausar y volver al principio. Se puede elegir si la cuerda más grave va abajo o arriba.

Para practicar un trozo:

- Al pulsar un compás en el minimapa, la canción salta a él. Con el teclado, las flechas izquierda y derecha van al compás anterior y al siguiente.
- Al arrastrar por el minimapa, se marca un trozo que se repite hasta pulsar «Quitar repetición».
- La velocidad se elige entre el 50 y el 100 %.
- Antes de empezar y en cada vuelta del trozo hay una cuenta atrás de un compás, que se puede desactivar.

En la app de Mac suena la canción, con sonidos generados a partir de la partitura, y tu guitarra o tu bajo suenan por el plugin que elijas:

- En el panel «Pistas» se enciende, se silencia y se ajusta el volumen de cada una. Para oírte solo a ti, desactiva la que tocas.
- El metrónomo tiene su botón y su volumen. Apagarlo no quita los clics de la cuenta atrás, que tiene su propio botón.
- «Principal» sube o baja todo a la vez, y «Mi instrumento», solo tu guitarra o tu bajo.
- Al bajar la velocidad, el tono no cambia.

La app todavía no puntúa lo que tocas.

## Probar la app de Mac

Hace falta macOS 12 o posterior. Sirve para Mac con Apple Silicon y con Intel.

1. Entra en [App para Mac](https://github.com/dRockdriguez/trastazo/actions/workflows/app-mac.yml) con tu cuenta de GitHub, abre la última ejecución correcta y descarga **Trastazo-mac**.
2. Descomprime el archivo y abre `Trastazo.app`. La app no está firmada con una cuenta de Apple: la primera vez, ve a Ajustes del Sistema, Privacidad y seguridad, y pulsa «Abrir igualmente».
3. En **Sonido**, elige la entrada, la salida y el plugin. Para oír solo la canción basta con la salida. macOS pedirá permiso para usar el micrófono: es la entrada de la guitarra. Con cada versión nueva puede volver a pedirlo.
4. Pulsa «Escuchar mi guitarra». Empieza apagada cada vez que abres la app.

El menú **Medidas** copia las imágenes por segundo y los cortes de audio desde la última vez.

Para compilarla hacen falta CMake 3.22 o posterior y las herramientas de Xcode:

```sh
cd ui && npm ci && npm run build && cd ..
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
