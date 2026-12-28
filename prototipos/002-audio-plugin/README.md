# 002: audio y plugin

## Pregunta

¿Se puede tocar a través de ToneGrid dentro de una app propia, en el Mac de David, sin retardo apreciable y sin cortes?

## Límite

| Medida | Límite | Origen |
| --- | --- | --- |
| Retardo de ida y vuelta: interfaz medida con cable, más el que declara el plugin | < 12 ms | diseño técnico |
| Cortes en 5 minutos seguidos tocando | 0 | diseño técnico; los 5 minutos son propuesta |

Un corte es un bloque de audio que el sistema da por perdido o que tarda en calcularse más de lo que dura.

**No responde** a si funcionan otros plugins, a cuánto tarda el detector en C++, ni a si la app aguanta con la autopista de notas dibujándose a la vez.

## Cómo funciona

- Una sola entrada de la interfaz pasa por el plugin y sale por los altavoces. Arranca en silencio para que no se acople.
- El retardo se mide emitiendo seis ráfagas de ruido por la salida y buscándolas en la entrada, con un cable de una a otra. El plugin no interviene en esa medida: se le suma el retardo que él mismo declara.
- Si no hay cable, la app enseña el retardo que declara la interfaz, pero ese dato no sirve para cumplir el límite.

```bash
cmake -B build -G Ninja -DCMAKE_BUILD_TYPE=Release
cmake --build build
ctest --test-dir build --output-on-failure
```

GitHub genera la app para Mac en cada pull request que toque esta carpeta (flujo `Prototipos`).

## Prueba en el Mac

1. Elige la interfaz de audio como entrada y salida, con 48000 Hz y 64 muestras.
2. Pon la escucha directa de la interfaz en USB, para oír solo lo que sale de la app.
3. **Plugin:** conecta la guitarra, carga ToneGrid y pulsa «Escuchar».
4. **Cortes:** pulsa «Prueba de 5 minutos» y toca hasta que termine.
5. **Retardo:** quítate los auriculares, une con un cable una salida y la entrada de la guitarra, y pulsa «Medir retardo».
6. Pulsa «Copiar resultado».

## Resultado

**Funciona, con cero cortes. El retardo real queda sin medir**, porque la prueba se hizo sin el cable (28 de diciembre de 2026).

Equipo: MacBook Pro con M1 Pro, macOS 27.2.1, interfaz M-Audio («USB AUDIO CODEC») a 44100 Hz con bloques de 64 muestras, y ToneGrid 1.1.89 en formato AU.

| Medida | Límite | Resultado |
| --- | --- | --- |
| Cortes en 5 minutos | 0 | 0, cumple. El bloque más lento usó el 18 % del tiempo disponible |
| Retardo de ida y vuelta medido con cable | < 12 ms | sin medir |

**Corrección posterior:** esos «0 cortes» solo cuentan los bloques que tardaron más de lo que duran. No incluyen los que CoreAudio da por perdidos, porque en Mac `getXRunCount` de JUCE 9.0.7 devuelve siempre -1. La app de escritorio sí los cuenta y repite la prueba de 5 minutos.

Lo que declaran los aparatos suma 8,9 ms: 8,1 ms la interfaz y 0,8 ms ToneGrid. No basta para dar el límite por cumplido, porque una interfaz puede tardar más de lo que declara. David tocó con esa configuración y le pareció perfecto.

No se probó ToneGrid en VST3 ni a 48000 Hz.

## Decisión

Seguir con JUCE y con el plugin dentro de la app. El retardo se medirá al hacer la calibración, que necesita esa misma medida.

## Para la spec

- No dar por hecho los 48000 Hz: la interfaz de David trabajó a 44100 Hz.
- 64 muestras por bloque funciona en este equipo.
- La app arranca en silencio y tiene que dejar claro cómo activar el sonido: David cargó ToneGrid, vio moverse la entrada y no oía nada.
- Sumar al retardo de la interfaz el que declara el plugin.
- Cargar AU y VST3.
