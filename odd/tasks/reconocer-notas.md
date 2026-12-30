# Reconocer las notas al tocar (issue #43)

Rama `feature/reconocer-notas`. Entrega: un pull request (`ask-on-risk` si pasa de unas 400 líneas). Plan detallado en `openspec/changes/reconocer-notas/`. TDD obligatorio.

## Specs

Texto de la issue https://github.com/dRockdriguez/trastazo/issues/43.

Comportamiento:

- En el juego, con una pista de guitarra o bajo y **Escuchar mi guitarra** encendido, la app comprueba si el usuario toca cada nota de la partitura.
- Al pasar por la línea, cada nota queda marcada con **✓** si la acierta o con **✗** si la falla. Lleva símbolo porque el verde y el rojo ya son colores de cuerda.
- **Acierto:** suena la nota pedida y se ataca a menos de 150 ms de su momento, antes o después. Vale en cualquier cuerda y traste, porque el audio no los distingue. Tocar la nota correcta a destiempo cuenta como fallo.
- **Acorde:** lleva una sola marca. Se acierta si suena al menos el 70 % de sus notas.
- **Sin marca:** las notas muertas y las que no se vuelven a picar, como ligados y slides. El detector aún no las reconoce y saldrían como fallos falsos.
- Se compara con la afinación de la pista, así que hay que afinar como pide la partitura.

Criterios:

- **S1** La nota correcta a tiempo da ✓. Otra nota, la misma en otra octava, no tocar o atacar a más de 150 ms da ✗.
- **S2** Cada ataque vale para una sola nota: si la partitura pide dos iguales seguidas y se toca una, la otra es ✗.
- **S3** El ✓ sale menos de 0,2 s después del ataque. El ✗, menos de 0,35 s después de que la nota pase por la línea.
- **S4** Con las grabaciones de David, reconoce al menos el 95 % de las notas sueltas y el 85 % de los acordes. Da por buenas como mucho el 5 % de las notas equivocadas, el 10 % de los acordes equivocados y el 5 % de los ruidos.
- **S5** Las notas muertas, los ligados y los slides no llevan marca.
- **S6** Al repetir un trozo, saltar o volver al principio, las marcas de lo que se va a tocar se borran.
- **S7** A menos velocidad, el margen sigue siendo de 150 ms.
- **S8** Con la guitarra apagada, con batería o en el navegador, no hay marcas y todo sigue como ahora.
- **S9** El plugin, su volumen y la canción que suena por la app no cambian el resultado.
- **S10** La leyenda explica ✓ y ✗.
- **S11** **David:** tocando una canción con guitarra y otra con bajo, las marcas coinciden con lo que ha tocado.
- **S12** **David:** tocando 5 minutos con ToneGrid, hay 0 cortes y la autopista va a 59 imágenes por segundo o más.

Fuera de alcance:

- Puntos, rachas, porcentajes y resumen final.
- Decir si se iba adelantado o atrasado, o qué nota se ha tocado en su lugar.
- Marcar notas de más que no están en la partitura.
- La batería: la app aún no recibe MIDI, y eso va en su propia spec.
- Un afinador y la calibración con cable. De momento se descuenta el retardo que declara la interfaz de audio.

Lo que se sabe: el prototipo `prototipos/001-deteccion-notas` cumple los límites de S4 (97,1 % en notas y 90,9 % en acordes), pero se ajustó con esas mismas grabaciones. Confunde acordes que comparten casi todas las notas, como La5 y La menor.

## Tasks

| ID | Tarea | Specs | Ruta | Estado | Evidencia |
| --- | --- | --- | --- | --- | --- |
| T0 | Plan en OpenSpec | S1-S12 | delegada | hecha | `validate --strict` válido |
| T1 | Grupo 0: cmake y dependencias | | en línea | hecha | tests C++ en verde antes de tocar código |
| T2 | Grupos 1-4: detector, medida, juez y motor | S1-S4, S6, S7, S9 | delegada (C++, en paralelo con T3) | hecha | `ae407ad`; 97,1 % notas, 90,9 % acordes |
| T3 | Grupos 5.2, 6 y 7: puente, qué se comprueba y marcas | S1, S5, S6, S8, S10 | delegada (UI, en paralelo con T2) | hecha | `12c0073`; 798 tests en verde |
| T4 | Tarea 5.1: protocolo en el motor | S8 | delegada | en curso | |
| T5 | Grupo 8: comprobación, revisiones y pull request | S1-S10 | en línea | hecha | PR #52 fusionado |
| T6 | Grupo 9: pruebas de David | S11, S12 | David | hecha | casillas 11 y 12 marcadas; issue #43 cerrada |

El detalle de cada grupo está en `openspec/changes/reconocer-notas/tasks.md`.

## Log

- **L1** «quiero trabajar en la issue https://github.com/dRockdriguez/trastazo/issues/43»
- **L2** (2026-12-30) «pues crea el documento de ODD SI»
- Issue en `en progreso`, rama creada desde `main` al día. No había cambios de OpenSpec por archivar.
- Ruta: T2 y T3 se delegan en paralelo (unidades grandes, sin archivos compartidos). En cada una el mismo agente hace rojo y verde, porque `tester` e `implementador` no existen en este entorno.
- Entrega: un solo pull request (una issue, un tema), aunque pasa de 400 líneas.
- Riesgo: ítem 4 (hilo de análisis y callback de audio). Revisan `revisor`, `revisor-audio` y `evaluador-deteccion`.
- `revisor`: S6 fallaba al saltar en marcha; corregido con test (RED y GREEN observados). Revisión nativa no disponible: `lens_context_budget_exceeded`.
- `revisor-audio` sin bloqueantes (cuatro leves). `evaluador-deteccion`: S4 cumplido (97,1 / 90,9 / 0,4 / 6,5 / 1,0 %); sin alinear cada toma, acordes 81,8 %. S3 comprobado solo con audio y reloj simulados.
- **L3** (2026-12-30) «vale, es un poco complicado, deberíamos ser algo más flexibles a la hora de determinar si está bien o mal» y «en los dos» (notas sueltas y acordes). Margen 100 → 150 ms, plazo del ✗ 0,3 → 0,35 s. Medida: notas 99,4 %, acordes 95,5 %, equivocadas 0,6 %, acordes equivocados 7,0 %, ruidos 1,0 %; notas no repetidas aceptadas 8,0 % (antes 4,0 %).
- David marcó las casillas 11 y 12 («ya he chequeado las marcas», «todo bien»). Sacado un `.DS_Store` que se coló en un commit.
