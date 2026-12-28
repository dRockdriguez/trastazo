# trastazo

Aplicación para practicar guitarra, bajo y batería con partituras de Guitar Pro, al estilo de Rocksmith.

- La guitarra y el bajo entran por una interfaz de audio y suenan a través de un plugin VST3 o AU.
- La batería electrónica entra por MIDI.
- Habrá un modo práctica, con bucles y control de velocidad, y un modo juego con puntuación.

El proyecto está empezando. Por ahora solo abre partituras y deja elegir las pistas.

## Probar la interfaz

Hace falta [Node.js](https://nodejs.org) 22 o posterior:

```sh
cd interfaz
npm install
npm run dev
```

Después se abre en el navegador la dirección que aparece. Los tests se ejecutan con `npm test`.
