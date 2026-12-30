# Design

## Context

La separación (15 unidades por segundo, `UNITS_PER_SECOND` en `highway.ts`) y la antelación (3 s, `VISIBLE_SECONDS` en `scene.ts`) son constantes que comparten guitarra, bajo y batería. `highway.ts` no se puede probar sin WebGL, así que lo que se comprueba con tests tiene que salir de funciones puras.

La zona de la mano y la cámara se calculan hoy con la lista de notas a la vista, es decir, con las de los próximos 3 s.

Ningún prototipo midió separación ni antelación. Los valores son los de la issue. `prototipos/003-autopista-mac` midió la fluidez con la carretera de ahora: 120 imágenes por segundo en el Mac de David, con un mínimo pedido de 59.

## Goals / Non-Goals

**Goals:**

- Que la separación sea solo un dato del dibujo, sin relación con el reloj ni con el motor.
- Que la distancia, la antelación, la siguiente nota y la intensidad se comprueben sin WebGL.

**Non-Goals:**

- Los que la propuesta deja fuera.

## Decisions

### Separación y antelación

- La carretera mide siempre 60 unidades: 4 s al 100 %. Con `separation` de 1 a 2, hay `15 × separation` unidades por segundo y `visibleSeconds(separation) = 4 / separation`.
- Son funciones puras con test, en un módulo aparte, `ui/src/spacing.ts`. Las usan notas, estelas, rayas de compás y batería.
- `View`, en cuerdas y batería, lleva `separation`. `scene.at`, `createDrumScene().at` y `visibleBoundaries` reciben la antelación visible.
- La niebla, el suelo y los carriles se ajustan una vez a la carretera de 60 unidades. Alternativa: cambiar su largo con la separación. Se descarta: obligaría a rehacer la escena al mover el control.
- `VISIBLE_SECONDS` desaparece, y los tests que la usan se cambian.

### Luces a la antelación de ahora

- Cuerdas y carriles en uso siguen en 1,5 s, y los huecos, en 1 s. Caben en los 2 s que se ven al 200 %.
- La zona de la mano usa siempre las notas de los próximos 3 s, aunque se vean 2 o 4. No puede salir de la lista de notas visibles: la vista lleva aparte las de esos 3 s.
- La cámara sigue los trastes de esa misma lista. Si usara las visibles, la separación cambiaría hacia dónde mira, y la cámara queda fuera de este cambio.

### Siguiente nota

- Es todo lo que tiene el primer inicio mayor o igual que los segundos actuales menos 1e-6. Parado o en la cuenta atrás justo sobre una nota, esa es la resaltada. En marcha, el resalte pasa a la siguiente en cuanto cruza la línea.
- No depende de que otra nota siga sonando.
- Cada nota o golpe visible lleva `next: boolean`. No se guarda nada entre fotogramas, así que saltar, repetir o volver al principio sale bien sin más.

### Intensidad

- Función pura de `fade.ts`. La siguiente y lo que ya suena, 1. Las posteriores, siempre por debajo de 1 y nunca más que otra anterior, hasta el 0,12 de ahora al fondo.
- Sustituye al tramo de 0,6 s en el que todas se ven enteras. La distancia se mide sobre la antelación visible, no sobre 3 s.
- Se siguen redondeando a 20 valores para compartir materiales. Por eso dos notas vecinas pueden verse igual, y las posteriores se limitan a 0,95 como mucho.
- El halo sigue el mismo orden y sale de otra función pura. Lo que ya suena conserva el suyo.

### Dibujo del resalte

- Borde blanco grueso y más halo, también en la cuerda al aire y en las cinco formas de la batería. No sirven las líneas de 1 px de WebGL, como las del marco de los acordes: no se ven desde lejos.
- El borde se dibuja por fuera de la nota: no cambia su tamaño ni su color, ni tapa el número.

### Control

- `createPercentageSlider` recibe también `max`. Etiqueta «Separación», nombre accesible «Separación entre notas», de 100 a 200, paso 10, inicial 150, detrás de «Velocidad».
- Cambiarlo no toca el reproductor ni manda `setTransport`.
- En el navegador no se guarda: al recargar la página vuelve al 150 %.

### Recordarla en la app

- Ajuste `noteSpacing` en `Settings`, `SettingsStore` y el estado: entero, de 100 a 200, inicial 150. Fuera de rango se ajusta al límite; ausente o ilegible, 150. La versión del archivo no cambia.
- Orden `{ type: 'setNoteSpacing', spacing: number }`, con el mismo entero. Fuera de rango se ajusta, como los volúmenes; si no es un número, se ignora.
- Igual que `tracksPanelOpen`: la página lo aplica solo con el primer estado, para que uno posterior no mueva el control mientras se usa.
- Los ejemplos de `desktop/protocol/*.json` se actualizan y los usan los tests de los dos lados.
- No toca el hilo de audio.

### Dudas menores resueltas

- La tabla de la issue dice 2,7 s al 150 %. Es 4 / 1,5 = 2,667 s, y los tests usan ese valor.
- El requisito vigente de las rayas de compás ponía de ejemplo una raya a 3 s. Al 150 % ya no se vería, así que el ejemplo dice ahora que la separación está al 100 %.
- Al final de un trozo que se repite, la autopista ya muestra las notas que vienen después del trozo. Si no quedan notas dentro, el resalte cae en la primera de esas hasta que empieza la vuelta. Se deja así: el resalte sigue a lo que se ve.

## Risks / Trade-offs

- [Al 100 % se ven 4 s de notas en lugar de 3, y el borde añade objetos: puede ir menos fluida] → los objetos y materiales se reutilizan, como ahora. David lo comprueba en una canción rápida.
- [En canciones rápidas el resalte cambia muchas veces por segundo y puede parpadear] → solo se ve tocando: lo prueba David.
- [El control nuevo puede no caber en la fila de controles a 1440 px] → se comprueba en la app y, si hace falta, se ajusta el aspecto.
- [La issue 45, ya fusionada, dejó los huecos sin número y las notas cortas en su cuerda mientras suenan] → aquí no se tocan.
