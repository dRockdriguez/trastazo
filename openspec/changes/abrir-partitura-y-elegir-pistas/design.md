# Design

## Context

Todavía no hay código de la app. La interfaz será TypeScript y más adelante irá dentro de la ventana web de JUCE. Este cambio se ejecuta en un navegador, sin audio ni JUCE. Motivación y alcance: ver `proposal.md`.

## Goals / Non-Goals

**Goals:**

- Que el resto de la app use un modelo de partitura propio y no dependa de alphaTab.
- Poder comprobar la lógica sin abrir una ventana.

**Non-Goals:**

- Conectar con JUCE, empaquetar la app o elegir su aspecto definitivo.

## Decisions

### Proyecto en `interfaz/`, con Vite y Vitest

La carpeta propia deja sitio al motor en C++. Vite sirve la página y Vitest ejecuta los tests con la misma configuración. La pantalla se hace con TypeScript y HTML, sin framework: es una lista con interruptores. Alternativa: empezar con React; se puede decidir cuando la interfaz lo pida.

### Tres piezas

- **Lector:** recibe los bytes del archivo y devuelve una partitura propia o un error. Es el único sitio que usa alphaTab.
- **Selección:** guarda qué pistas están activadas y cuál se toca, como dos datos independientes.
- **Pantalla:** muestra lo anterior y recoge los clics.

Primero se lee el archivo entero y solo si sale bien se sustituye la partitura abierta. Así un fallo no puede dejarla a medias.

### Leer con alphaTab, limitado a Guitar Pro

alphaTab (MPL-2.0) lee los cinco formatos; escribir un lector propio sería mucho más trabajo. También lee formatos que no son de Guitar Pro, como MusicXML, así que el lector debe rechazarlos y no aceptar todo lo que alphaTab entienda. Se fija la versión exacta en `package.json`.

### Tipo de instrumento

Se usa el sonido MIDI de la pista: guitarras (programas 25 a 32, contando desde 1), bajos (34 a 40) y percusión, que se reconoce por el canal 10 o porque alphaTab la marca como tal. El 33 es el contrabajo, que no se puede elegir. alphaTab numera los programas desde 0. Todo lo demás no se puede tocar. El nombre de la pista no sirve, porque cada autor escribe lo que quiere.

### Tempo

El modelo guarda la lista completa: compás, posición dentro del compás y valor. El tempo inicial es el primero de la lista.

### Archivos de prueba hechos por nosotros

Son partituras mínimas inventadas, sin melodías de canciones existentes. Se guardan en el repositorio junto con lo necesario para volver a generarlas. Las vías de los cinco formatos ya están probadas:

| Formato | Vía | Resultado |
| --- | --- | --- |
| `.gp` | Escribir la partitura en alphaTex y exportarla con alphaTab | Resuelta en la tarea 1.2: conserva pistas, afinación y tempos a mitad de compás |
| `.gp3`, `.gp4`, `.gp5` | Generarlos con PyGuitarPro 0.11 (`generar_antiguos.py`) | Resuelta en la tarea 5.1: genera los tres. Su licencia es LGPL-3.0; solo se usa como herramienta y no se incluye en la app |
| `.gpx` | Construir con `generar_variantes.py` el contenedor de Guitar Pro 6, con y sin comprimir, y el XML de `quinteto.gp` | Resuelta en la tarea 5.2. Ninguno de los dos lo ha escrito Guitar Pro 6 |

Un archivo generado y leído por alphaTab puede ocultar un error común a los dos lados. Por eso David abre además un archivo suyo.

Si un formato no se puede generar, no se sube un archivo ajeno ni se da el formato por comprobado: se para y se habla con David.

## Risks / Trade-offs

- [alphaTab puede leer un archivo cortado sin dar error] → Antes de usar alphaTab, el lector comprueba por la firma que el archivo es de Guitar Pro. En un `.gp`, que es un ZIP, exige además la entrada `score.gpif` y el registro final completo, que falta si el archivo está cortado. Después convierte en `ArchivoIlegible` cualquier error de alphaTab y los resultados sin pistas o sin compases. Se prueba con un `.gp` cortado por varios puntos. En `.gpx` y `.gp3` a `.gp5` solo se mira la firma inicial y el resto depende de alphaTab. Los cortes a los 100 bytes y por la mitad se rechazan en todos los formatos. Solo se leen sin error algunos cortes del final: hasta 4 bytes en el `.gp3` de prueba, 1 en el `.gp5` y el relleno del último sector en el `.gpx`. En esos casos los datos leídos son los mismos que los del archivo completo.
- [Una voz puede llevar un sonido MIDI de guitarra y aparecer como guitarra] → Se acepta; el archivo no siempre da un dato mejor.
- [Los `.gpx` de prueba los construimos nosotros] → Falta abrir uno guardado por Guitar Pro 6, si David tiene alguno, en la tarea 5.3.
- [Un archivo con algún byte cambiado, sin estar cortado, puede leerse con datos distintos y sin aviso] → Se acepta: `.gp3` a `.gp5` no traen con qué comprobarlo.
- [Para no perder tempos de `.gp3` a `.gp5`, el lector intercepta un método interno de alphaTab mientras lee] → Está en una sola función, la versión de alphaTab es exacta y los tests de `tempos-dificiles` fallan si deja de funcionar.
