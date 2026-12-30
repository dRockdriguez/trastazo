# Design

## Context

- `NoteJudge` recibe los trozos de canción y la entrada, y da un resultado `(índice, acierto)` por cada paso de una nota. `NoteChecker` lo lleva a la página con el `target` de la lista.
- La página guarda las marcas en `marks.ts`; `scene.ts` las coloca y `highway.ts` las pinta. El halo de una nota en la línea ya está al máximo (`glowAt` = 1, 2,1 × 3 veces la nota).
- **Por qué se pierde la nota del final de un bucle.** Un resultado no sale al pasar la nota: un acierto espera la ventana de análisis (120 ms guitarra, 150 bajo, 160 acordes) y un fallo, al menos los 150 ms del margen. Si antes llega el trozo de la vuelta siguiente, `NoteJudge::song` ve que la canción retrocede (`from < songEnd`) y borra todas las pendientes con `start >= loop.from - 0,5 ms`, es decir, las de todo el trozo, incluidas las que acaban de pasar. No sale ni ✓ ni ✗.
- Además, aunque llegara, `marks.receive` descarta un resultado cuya nota está más de 50 ms por delante de la canción, como si fuera de la vuelta anterior.

## Goals / Non-Goals

**Goals:** contar cada resultado una vez; el destello en el lienzo, para que salga en el vídeo; no tocar el detector.

**Non-Goals:** guardar puntuaciones; cambiar el reconocimiento o `Transport`.

## Decisions

### 1. Lo que ha pasado por la línea se decide siempre
Las pendientes del juez salen de trozos ya recorridos: han llegado a la línea. Al retroceder ya no se borran, sea por el bucle o por un salto. Solo se descartan las de `start >= songEnd - 0,5 ms`: una nota justo en el final del trozo es del compás siguiente, y `SongPlayer` tampoco la toca. Cada ataque sigue gastándose en la pendiente más antigua, así que la última nota de una vuelta y la primera de la siguiente no comparten ataque.

Alternativa descartada: pasar al juez los límites del bucle; no aporta nada a lo anterior.

### 2. Empezar de cero: `target` nuevo y `since`
Para poner la cuenta a cero la página reenvía `setCheckedNotes` con otro `target`, y así ignora los resultados en camino. Lleva `since`: el `startsAt` de la orden que empieza de nuevo (0 al cambiar de pista). El juez descarta las pendientes y no admite trozos anteriores a `since` (margen de 1 ms), porque la canción antigua aún suena los milisegundos de antelación; tras el primer trozo válido lo olvida.

Además, `setNotes` deja de reiniciar el seguimiento de ataques si las cuerdas son las mismas. Si no, la primera nota tras «Volver al principio» sin cuenta atrás caería en el calentamiento y no se contaría.

Alternativas descartadas: que la página adivine qué resultados son antiguos (el índice no lo dice) y un mensaje aparte de reinicio.

### 3. La página cuenta
`marks.ts` guarda correctas e incorrectas y los destellos. Cuenta todo resultado del `target` actual, sin mirar dónde va la canción (se quitan `MAX_EARLY_SECONDS` y el borrado al retroceder). Desaparecen `uncovered`, `visibleMarks` y su test.

La cuenta se pone a cero en las funciones de «Volver al principio» y de reproducir (cuando `seconds >= duration` antes de `play()`), no dentro del manejador del clic, para que valga desde donde se llamen; al cambiar de pista, en `sendCheckedNotes`; al abrir, en `open`. Volver a la preparación y entrar con la misma pista no la borra.

### 4. Redondeo
`correctas = fallos == 0 ? 100 : min(99, round(100 · aciertos / total))`; `incorrectas = 100 - correctas`. Así suman 100 y el 100 solo sale sin fallos.

### 5. Dónde van los porcentajes
Junto a «Compás X de Y», en los controles: «Correctas 80 % · Incorrectas 20 %», o «Correctas — · Incorrectas —». Es HTML, así que no sale en el vídeo y no tapa la autopista. Se oculta en batería, en el navegador y con la guitarra apagada; apagarla no borra la cuenta (la issue no lo pone entre lo que la borra).

### 6. El destello
- Se dibuja aparte de la nota, sobre la línea (`z = 0`), en la cuerda y traste de cada nota del instante, también si la nota corta ya no se ve. En un acorde acertado incluye los cuadrados muertos o ligados que lo acompañan: brillan «todos sus cuadrados».
- Color de la cuerda. Para distinguirse del halo normal: un halo aditivo que empieza ya grande (el doble del normal), más un contorno de la forma de la nota que se abre, y se apaga en 0,4 s. Al aire, la misma idea con su barra.
- El tiempo es el de la página (`frameNow`), no el de la canción: se apaga igual en pausa o a media velocidad. Empieza al máximo en el primer fotograma tras el resultado.

### 7. Plazo de 0,2 s
No cambia cuándo sale un acierto: lo cubren los tests de plazos del juez (`ataque + ventana + 20 ms`). El destello se pinta en el fotograma siguiente.

## Risks / Trade-offs

- [El destello del acorde va justo: unos 195 ms] → Sin fundido de entrada; lo confirma David.
- [Un fallo cuenta hasta 0,35 s después de la línea] → Aceptado; los porcentajes se completan solos tras pausar.
- [Las notas sin audio de su margen (recién encendida la guitarra, o un hueco) no cuentan] → Ya pasa hoy con las marcas; no se pueden juzgar.
- [Otros hilos tocan `playback-panel.ts` y los controles] → Cambios contenidos; ajustar al actualizar la rama.

## Migration Plan

Sin datos que migrar. Se revierte quitando el cambio. El `Purpose` de la spec principal («lo marca en la autopista») se corrige a mano, porque el delta no puede cambiarlo.

## Open Questions

Ninguna.
