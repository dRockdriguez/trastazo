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

`detector.py` busca el ataque y analiza los 120 ms siguientes (150 ms en bajo). En las notas sueltas mira si la onda se repite con el periodo esperado y descarta la octava. En los acordes reparte el espectro entre notas y mira cuánto corresponde a las pedidas.

```bash
uv sync
uv run pytest
uv run python guia.py SALIDA                                 # metrónomos y tablaturas para grabar
uv run python evaluar.py CARPETA                             # grabaciones reales
uv run python evaluar.py --sintetico cuerda --primera 100
./descargar_muestras.sh && uv run python evaluar.py --sintetico muestras --primera 100
```

## Resultado

**Provisional: faltan las grabaciones de David, que son las que deciden.**

Audio artificial, 5 versiones de cada toma. `cuerda` es una cuerda simulada; `muestras` monta las tomas con notas sueltas grabadas de instrumentos eléctricos.

| Medida | Límite | cuerda | muestras |
| --- | --- | --- | --- |
| Notas sueltas reconocidas | ≥ 95 % | 98,2 % | 96,0 % |
| Acordes reconocidos | ≥ 85 % | 92,7 % | 98,2 % |
| Notas equivocadas aceptadas | ≤ 5 % | 0,3 % | 0,5 % |
| Acordes equivocados aceptados | ≤ 10 % | 3,4 % | 2,2 % |
| Notas no repetidas aceptadas | ≤ 5 % | 0,4 % | 3,2 % |
| Ruidos aceptados | ≤ 5 % | 0,1 % | 0,1 % |

Los umbrales se ajustaron con estas mismas dos fuentes (semillas 0 a 3) y se midieron con semillas nuevas, así que las cifras son optimistas. Las técnicas no se simulan: en audio artificial todas las notas llevan ataque.

Puntos débiles ya visibles:

- Notas rápidas de bajo: 90 % con muestras.
- Acordes que comparten casi todas las notas: con muestras, Mi menor se acepta en 7 de cada 10 Do. Con cuerda simulada, un Mi5 pasa por Mi o Mi menor en 8 de cada 10.

## Decisión

Pendiente de las grabaciones.
