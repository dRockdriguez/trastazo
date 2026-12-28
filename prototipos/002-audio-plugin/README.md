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

Pendiente de la prueba de David.
