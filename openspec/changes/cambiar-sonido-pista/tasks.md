# Tasks

Cada tarea se hace con TDD, un comportamiento cada vez: test que falla, código mínimo y limpieza. Está terminada cuando pasan sus tests y todos los anteriores: en `ui/`, `npm test`, `npm run lint` y `npm run typecheck`; en `desktop/`, `ctest`.

Ninguna tarea exige la guitarra. La 4.2 la prueba David de oído en su Mac.

## 1. Lectura en la página

- [ ] 1.1 `note-reader.ts` y `score-reader.ts`: cada sonido lleva su programa. Cambio al principio y a mitad de compás; la nota en la misma posición ya usa el nuevo; varios cambios seguidos; cambio en otra voz o pentagrama; nota ligada que cruza el cambio; compás con %; swing; percusión, siempre el inicial; programa fuera de 0 a 127, descartado; pista sin cambios, todo con el inicial; el nombre del instrumento no cambia. Partitura propia `sound-changes.gp`, creada con `ui/tests/scores/generate.mjs`.
- [ ] 1.2 `timeline.ts`: el programa llega a cada `SoundEvent`; en una repetición escrita, cada vuelta usa el de su compás; los instantes, tonos e intensidades no cambian.

## 2. Protocolo y envío

- [ ] 2.1 `loadSong` con el programa en cada nota y no en la pista, en `sound-commands.json`, `sound-bridge.ts`, `playback-panel.ts` y `SoundProtocol`: la página manda el ejemplo y el motor lo lee; una nota sin programa, o con uno fuera de 0 a 127, hace que se ignore la orden entera. Hasta la 3.2, `SongPlayer` prepara cada pista con el programa de su primera nota.

## 3. Motor

- [ ] 3.1 `SongSynth` y `BankSynth`: con dos programas preparados, cada nota suena con el suyo; una nota larga sigue igual, muestra a muestra, al encender otra de otro programa, y cae sola; un grupo exclusivo no corta notas de otro programa; un programa sin preparar no suena; con un solo programa suena igual que antes; encender notas de varios programas no reserva memoria.
- [ ] 3.2 `SongPlayer`, con el sintetizador falso: prepara los programas distintos de cada pista, también si no tiene notas y al volver a abrir el aparato; cada nota se enciende con el suyo; la que cruza el cambio se apaga en su instante; saltar antes y después del cambio, y 3 vueltas de un trozo que lo contiene, dan el sonido de cada punto.

## 4. Comprobación

- [ ] 4.1 Recorrido en la app con `sound-changes.gp`: reproducir, saltar por encima del cambio y repetir un trozo que lo contiene, sin errores en la consola. En `README.md`, una línea que diga que cada pista cambia de sonido donde lo marca la partitura.
- [ ] 4.2 **Prueba de David, en su Mac y sin guitarra:** con una canción suya que pase de limpio a distorsión, el cambio se oye en su sitio, sin chasquidos, también al saltar y al repetir un trozo; las pistas sin cambios suenan como antes.

## Workflow follow-up

- Archivar `oir-la-cancion` antes que este cambio.
