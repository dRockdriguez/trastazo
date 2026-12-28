# Design

## Context

`reproductor.ts` calcula el segundo de la canción a partir de un punto y de la hora a la que se empezó, sin temporizadores. `minimapa.ts` solo dibuja y `panel-de-reproduccion.ts` lo une todo en cada fotograma. Motivación y alcance: ver `proposal.md`.

## Goals / Non-Goals

**Goals:**

- Que `reproductor.ts` siga siendo lógica pura, con la hora inyectada, para poder cambiarla después por la del audio.
- Que el resultado no dependa de cuántos fotogramas se pinten.

**Non-Goals:**

- Preparar el sonido o el cambio de velocidad del audio.

## Decisions

### Reproductor

Se ocupa de saltar, del trozo, de la velocidad y de la cuenta. Guarda el punto, la cuenta que falta y la hora desde la que cuentan. Cada orden calcula primero el estado actual, lo guarda como nuevo punto de partida y después aplica el cambio. Así, cambiar la velocidad no mueve la canción.

- El tiempo transcurrido se multiplica por la velocidad y gasta primero la cuenta y luego la canción. Cambiar la velocidad durante la cuenta afecta a lo que queda de ella.
- El trozo va de un segundo inclusive a otro exclusive. Se repite solo si el punto de partida es anterior a su final. Las vueltas se calculan con el resto de dividir entre cuenta más trozo. Alternativa: detectar el final en cada fotograma, que acumula retraso y falla si la pestaña deja de pintar.
- Un trozo de duración 0, posible con una anacrusa vacía, se ignora.
- Durante la cuenta, el reproductor está en marcha: el botón dice «Pausar».
- Recibe una función que da la cuenta para un segundo. Recién creado está al 100 % y sin cuenta; el panel le pone los valores elegidos.

### Cuenta atrás

`lector.ts` añade a `Partitura` el compás escrito, numerador y denominador, de cada compás. alphaTab los da en `timeSignatureNumerator` y `timeSignatureDenominator`. `linea-de-tiempo.ts` da, para un segundo, cuántos pulsos se cuentan y cuánto dura cada uno al 100 %: `4 / denominador` negras al tempo de ese punto. No se usa la duración del compás, porque en una anacrusa es más corta.

En un cambio de tempo manda el nuevo. La búsqueda lleva un margen de redondeo, para no coger el anterior.

El número se muestra en un elemento propio del panel, encima de la autopista o del aviso, para que se vea también con la batería.

### Minimapa

Avisa al panel con dos funciones, saltar y marcar trozo, y no conoce el reproductor. Trabaja con índices de los compases que se tocan; el panel los pasa a segundos con `limitesDeCompas`.

- Usa eventos de puntero con captura, así que se puede soltar fuera; en ese caso cuenta el bloque del extremo. La canción no se mueve hasta soltar, y si el navegador cancela el gesto no pasa nada.
- Al llegar a 5 px el gesto ya es arrastrar, aunque se vuelva al punto inicial. El hueco entre bloques es del bloque de su izquierda.
- `role="slider"`, con foco: el valor es el número de orden del compás, de 1 al total, y el texto sigue siendo «Compás 4 de 8». Sustituye al porcentaje de `progressbar`.
- La flecha izquierda va al compás anterior aunque se esté a mitad de uno. En el primero va a su principio, y la derecha en el último no hace nada.

### Dónde vive cada elección

El trozo vive en el reproductor, que se crea al abrir un archivo y no cambia con la pista. La velocidad y la cuenta atrás viven en el panel, como el orden de las cuerdas. «Quitar repetición» se ve también con la batería, donde el trozo sigue activo.

### Supuestos menores

- Marcar un trozo con la canción en marcha y fuera de él es como saltar: sin cuenta.
- Saltar o volver al principio durante la cuenta la empieza de nuevo en el punto nuevo, con su compás y su tempo.
- Activar o quitar la cuenta atrás, o quitar el trozo, no corta una cuenta ya empezada.

## Risks / Trade-offs

- [La cuenta activada al principio cambia los tiempos de los tests de pantalla] → Los que no tratan de ella la desactivan al empezar, sin cambiar lo que comprueban.
- [Una nota de adorno suena antes de su compás, así que al saltar a él no se ve llegar] → Se acepta: se salta al principio del compás, que es lo acordado.
- [En canciones muy largas los bloques son estrechos y cuesta acertar] → Las flechas permiten ajustar el salto. David lo comprueba en la tarea 5.1.
- [jsdom no calcula medidas ni captura el puntero] → Los tests ponen el ancho del minimapa a mano, y el gesto real se comprueba en el navegador.
