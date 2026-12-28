# Proposal

Issue: https://github.com/dRockdriguez/trastazo/issues/26

## Why

En la app de Mac suena la guitarra del usuario, pero la canción no: no se puede practicar con acompañamiento ni seguir el pulso de oído.

## What Changes

- **Suena la canción:** al reproducir en la app de Mac suenan las pistas activadas, con sonidos generados a partir de la partitura. También las que no se pueden tocar, como piano o voz, y los sonidos de batería que no se dibujan.
- **«Activada»** enciende o silencia cada pista al momento, sin parar la canción. La pista que se toca también suena si está activada.
- **Velocidad:** al bajarla, la canción va más lenta con el mismo tono.
- **Metrónomo:** un clic en cada pulso, más fuerte en el primero del compás. Su botón empieza encendido y solo calla los clics durante la canción.
- **Cuenta atrás con sonido:** si está activada, sus clics suenan siempre, también con el metrónomo apagado.
- **Volúmenes** del 0 al 100 %: principal, uno por pista, metrónomo y «Mi instrumento», que es el volumen de la guitarra que ya había.
- **Se recuerdan** el principal, el del metrónomo y el del instrumento. Los de las pistas vuelven a su valor inicial al abrir otra partitura.
- **La canción suena sin guitarra:** basta con elegir una salida. El aviso de Sonido dice qué falta de verdad.

**Queda fuera:**

- Usar la grabación original.
- Elegir otros sonidos y exportar el audio.
- Imitar los efectos de cada guitarra de la partitura.
- Sonido en la página de prueba del navegador.

## Capabilities

### New Capabilities

- `sonido-cancion`: qué suena de la partitura, cuándo, y qué pasa al pausar, saltar, repetir o cambiar la velocidad.
- `metronomo`: los clics de la canción y los de la cuenta atrás.
- `volumenes`: el volumen principal, el de cada pista y el del metrónomo.

### Modified Capabilities

Las tres nacen en el cambio `app-de-escritorio`, implementado y sin archivar. Hay que archivarlo antes que este.

- `sonido-instrumento`: basta una salida para oír la canción, los avisos dicen qué falta, y el volumen de la guitarra pasa a llamarse «Mi instrumento».
- `app-escritorio`: se recuerdan también el volumen principal y el del metrónomo.
- `pantallas`: en el navegador tampoco están los volúmenes nuevos ni el botón del metrónomo.

## Impact

- `ui/src`: el reproductor, la lectura de notas, la línea de tiempo, el puente con la app, el panel de pistas y los controles.
- `desktop/src`: el motor de audio, el control del sonido, los aparatos, los ajustes y el protocolo.
- `desktop/protocol`: mensajes nuevos y casos de prueba compartidos.
- Un banco de sonidos que ya viene con la dependencia alphaTab, incluido en la app con su licencia, y un sintetizador para leerlo.
- `README.md`.
- No toca la detección. Nada se importa de `prototipos/`.
