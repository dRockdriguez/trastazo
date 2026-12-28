# 001: detección de notas

## Pregunta

¿Se puede comprobar, con la señal limpia de guitarra y bajo, si han sonado las notas y los acordes que pide la partitura?

## Límite

| Medida | Límite | Origen |
| --- | --- | --- |
| Notas sueltas reconocidas | ≥ 95 % | diseño técnico |
| Acordes de 3 o más notas reconocidos (al menos el 70 % de sus notas) | ≥ 85 % | diseño técnico; el 70 % es propuesta |
| Notas equivocadas dadas por buenas | ≤ 5 % | propuesta |
| Acordes equivocados dados por buenos | ≤ 10 % | propuesta |
| Notas no repetidas dadas por tocadas | ≤ 5 % | propuesta |
| Ruidos dados por nota o acorde | ≤ 5 % | propuesta |

Los límites de aceptaciones falsas son necesarios: un detector que siempre dijera que sí cumpliría los dos primeros. Un ataque cuenta si cae a menos de 100 ms del esperado.

**No responde** a cuánto retardo tiene la interfaz de audio, si el detector funciona en tiempo real en C++, ni si se distinguen técnicas, cuerdas o trastes.

## Cómo funciona

`detector.py` busca los ataques cercanos al momento esperado y analiza lo que suena después de cada uno: 120 ms en guitarra, 150 ms en bajo y 160 ms en acordes. En las notas sueltas mira si la onda se repite con el periodo esperado y descarta la octava. En los acordes reparte el espectro entre notas y mira cuánto corresponde a las pedidas.

```bash
uv sync
uv run pytest
uv run python guia.py SALIDA                                 # metrónomos y tablaturas para grabar
uv run python evaluar.py CARPETA                             # grabaciones reales
uv run python evaluar.py --sintetico cuerda --primera 100
./descargar_muestras.sh && uv run python evaluar.py --sintetico muestras --primera 100
```

## Resultado

**Cumple los límites con las grabaciones de David** (28 de diciembre de 2026, 8 tomas en MP3 a 256 kbps), después de corregir el detector con esas mismas grabaciones.

| Medida | Límite | Primera pasada | Corregido | Casos |
| --- | --- | --- | --- | --- |
| Notas sueltas reconocidas | ≥ 95 % | 92,4 % | 97,1 % | 170 |
| Acordes reconocidos | ≥ 85 % | 50,0 % | 90,9 % | 22 |
| Notas equivocadas aceptadas | ≤ 5 % | 0,5 % | 0,4 % | 1700 |
| Acordes equivocados aceptados | ≤ 10 % | 0,0 % | 5,5 % | unos 200 |
| Notas no repetidas aceptadas | ≤ 5 % | 24,0 % | 2,0 % | 50 |
| Ruidos aceptados | ≤ 5 % | 0,7 % | 1,0 % | unos 5000 |

La cifra corregida es optimista: los ajustes se eligieron viendo estas tomas. Falta repetirla con una grabación que el detector no haya visto.

**La toma de acordes** se grabó con la serie completa dos veces, no con dos rasgueos seguidos por acorde. La tabla usa el orden que se tocó y `tomas.py` ya lo recoge. Con el orden equivocado la primera pasada daba 4,5 %.

**Qué falló en la primera pasada y cómo se corrigió**

- Antes de casi cada nota hay un roce de púa o de dedo. El detector tomaba ese roce por la nota. Ahora prueba todos los ataques cercanos.
- El volumen cambiaba cuántos ataques se veían. Ahora se miden respecto a lo que ha sonado en el último segundo.
- Los acordes se confundían con graves que la guitarra no puede dar, y se analizaban antes de que terminara el rasgueo.

**Qué falla todavía**

- De las 5 notas sueltas perdidas, 4 se tocaron a más de 100 ms del clic y se reconocen al ampliar el margen. Solo una es un fallo del detector. De los 2 acordes perdidos, uno también es por tiempo.
- Ligados: 2 notas sin picar no se detectan, porque no tienen ataque.
- Acordes que comparten casi todas las notas: La5 se acepta si se pide La menor.

**Audio artificial** (semillas 100 a 104)

| Medida | Límite | cuerda | muestras |
| --- | --- | --- | --- |
| Notas sueltas reconocidas | ≥ 95 % | 97,9 % | 92,2 % |
| Acordes reconocidos | ≥ 85 % | 95,5 % | 99,1 % |
| Notas equivocadas aceptadas | ≤ 5 % | 0,3 % | 0,4 % |
| Acordes equivocados aceptados | ≤ 10 % | 6,2 % | 2,9 % |
| Notas no repetidas aceptadas | ≤ 5 % | 0,0 % | 0,0 % |
| Ruidos aceptados | ≤ 5 % | 1,0 % | 1,0 % |

Las notas rápidas de bajo con muestras bajan al 80 %, frente al 98,4 % en la grabación real. Se dio prioridad a la grabación real.

## Decisión

Seguir con este enfoque. Queda abierto hasta medirlo con una grabación nueva, a ser posible un fragmento de una canción.

## Para la spec

- Comprobar todos los ataques dentro del margen, no solo el más cercano.
- El resultado se puede mostrar entre 120 y 160 ms después del ataque.
- Con el margen de 100 ms del diseño, parte de los fallos serán del músico. En estas tomas el 95 % de las notas cae a menos de 110 ms del clic.
- Los ligados necesitan otra regla: cambio de tono sin ataque.
- Un acorde se da por bueno con el 70 % de sus notas; así no distingue La5 de La menor.
