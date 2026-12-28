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

Se usa el sonido MIDI de la pista: guitarras (programas 25 a 32, contando desde 1), bajos (34 a 40) y percusión. El 33 es el contrabajo, que no se puede elegir. alphaTab numera los programas desde 0. Todo lo demás no se puede tocar. El nombre de la pista no sirve, porque cada autor escribe lo que quiere.

### Tempo

El modelo guarda la lista completa: compás, posición dentro del compás y valor. El tempo inicial es el primero de la lista.

### Archivos de prueba hechos por nosotros

Son partituras mínimas inventadas, sin melodías de canciones existentes. Se guardan en el repositorio junto con lo necesario para volver a generarlas. La vía de `.gp` ya está probada; las demás se comprueban en las tareas 5.1 y 5.2:

| Formato | Vía que se probará | Duda |
| --- | --- | --- |
| `.gp` | Escribir la partitura en alphaTex y exportarla con alphaTab | Resuelta en la tarea 1.2: conserva pistas, afinación y tempos a mitad de compás |
| `.gp3`, `.gp4`, `.gp5` | Generarlos con PyGuitarPro, solo como herramienta de desarrollo | Si escribe bien los tres formatos y qué obliga su licencia |
| `.gpx` | Buscar un programa que lo exporte o construir el archivo | No conocemos una vía segura; es el formato con más riesgo |

Un archivo generado y leído por alphaTab puede ocultar un error común a los dos lados. Por eso David abre además un archivo suyo.

Si un formato no se puede generar, no se sube un archivo ajeno ni se da el formato por comprobado: se para y se habla con David.

## Risks / Trade-offs

- [alphaTab puede leer un archivo cortado sin dar error] → Antes de usar alphaTab, el lector comprueba por la firma que el archivo es de Guitar Pro. En un `.gp`, que es un ZIP, exige además la entrada `score.gpif` y el registro final completo, que falta si el archivo está cortado. Después convierte en `ArchivoIlegible` cualquier error de alphaTab y los resultados sin pistas o sin compases. Se prueba con un `.gp` cortado por varios puntos. En `.gpx` y `.gp3` a `.gp5` solo se mira la firma inicial: sus cortes dependen de lo que detecte alphaTab y están sin probar.
- [Una voz puede llevar un sonido MIDI de guitarra y aparecer como guitarra] → Se acepta; el archivo no siempre da un dato mejor.
- [Un formato puede quedarse sin archivo de prueba propio] → Se comprueba pronto si hay vía y, si no, se decide con David.
