# Design

## Context

Se apoya en `oir-la-cancion`, implementado y sin archivar. Su diseño supone que «una pista usa un solo instrumento, el del principio»: **este cambio sustituye ese supuesto** y el riesgo que lo acompaña. Como los requisitos de aquel aún no están en `openspec/specs`, aquí son todos ADDED con nombre propio, y este cambio se archiva después de aquel.

Hoy el programa MIDI va en la pista de `loadSong`, y `BankSynth` carga las zonas de un solo programa al preparar.

## Goals / Non-Goals

**Goals:**

- Que el sonido de una nota dependa solo de dónde está escrita.
- Que el hilo de audio siga sin reservar memoria ni esperar.

**Non-Goals:**

- Los cambios de volumen, balance y banco (variaciones) que traiga el archivo se siguen ignorando, como hasta ahora.

## Decisions

### Cada nota lleva su programa

- alphaTab da los cambios como `beat.automations` de tipo `AutomationType.Instrument`, con el programa en `value`, en cualquier pentagrama y voz. Salen del «Sound» de .gp y .gpx y de la tabla de mezcla de .gp3, .gp4 y .gp5. El sonido inicial es `track.playbackInfo.program`.
- `note-reader.ts` reúne los de toda la pista, ordenados por compás y posición, y da a cada `Sound` el último que no pase de su posición, con `ROUNDING_MARGIN`. Si no hay ninguno, el inicial.
- Se comparan posiciones escritas: el `playbackStart` del beat de la nota y el del cambio, los dos sin swing. Con swing una nota puede sonar antes o después de donde está escrita, y no debe cruzar el cambio por eso.
- En un compás con el signo de repetir (%), cuenta la posición en ese compás, no en el que copia.
- Un adorno que se toca sobre el pulso del cambio ya usa el sonido nuevo, aunque alphaTab ponga el cambio en la nota principal. Los que van antes del pulso conservan el anterior.
- La percusión usa siempre el inicial.
- `timeline.ts` copia el programa a cada `SoundEvent`. Repeticiones, saltos y trozos salen bien sin más.

Alternativa: mandar al motor los cambios como eventos. Se descarta porque obligaría a recalcular el sonido vigente en cada salto y cada vuelta.

### Protocolo

```ts
{ type: 'loadSong',
  duration: number,
  tracks: { percussion: boolean, gain: number,
            notes: [start: number, duration: number, key: number, velocity: number, program: number][] }[],
  clicks: [second: number, strong: boolean][] }
```

- `program` va de 0 a 127. Si falta o no vale, se ignora la orden entera, como con los demás campos.
- Página y motor van en la misma app, así que no hace falta admitir el formato anterior.

### Motor

- `SongSynth::prepare` recibe la lista de programas de la pista, sin repetir, en lugar de uno. Los carga en el hilo de mensajes. `noteOn` recibe también el programa y solo busca entre los cargados; con uno que no esté, no suena nada.
- `SongPlayer` saca la lista de las notas de cada pista. Puede estar vacía.
- `BankSynth` guarda las zonas de cada programa. Una voz ya encendida conserva su zona, así que el cambio no la toca: sigue y cae como siempre.
- Las 64 voces siguen siendo de toda la pista. Los grupos exclusivos solo cortan notas del mismo programa; si no, una nota nueva podría cortar otra del sonido anterior.
- Dos notas del mismo tono siguen sin sonar a la vez: la segunda termina la primera, aunque cambie el sonido.

### Dudas menores resueltas

- Un cambio con un programa fuera de 0 a 127 se descarta al leer y sigue el sonido anterior. Si llegara al motor, dejaría muda toda la canción, que hoy sí suena.
- El nombre y el tipo de la pista siguen saliendo del instrumento inicial.
- Los tiempos de los escenarios se calculan con el tempo. No hay límites de audio nuevos: valen los de `oir-la-cancion`.

## Risks / Trade-offs

- [Dos sonidos distintos de Guitar Pro pueden tener el mismo programa MIDI, y entonces el cambio no se oye] → Es consecuencia de no imitar amplis ni pedales.
- [Un cambio puede oírse más fuerte o más flojo que el sonido anterior, según el banco] → Lo escucha David en la 4.2.
- [Abrir una canción decodifica más muestras] → Solo las de los programas que usan sus notas, y cada una una vez.
