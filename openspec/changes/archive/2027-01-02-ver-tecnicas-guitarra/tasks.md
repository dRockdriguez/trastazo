## 1. Leer las técnicas

- [x] 1.1 Bending de una nota: puntos en negras y valores en cuartos de tono, con la partitura de prueba `articulations.gp` en `generate.mjs`. Una nota sin técnicas no tiene `techniques`.
- [x] 1.2 Bending previo y bending que sigue en notas ligadas, con y sin puntos propios.
- [x] 1.3 Vibrato normal y amplio, con su tramo dentro de la cadena ligada; el de la palanca no cuenta.
- [x] 1.4 Slide con destino: traste e instante, también si el slide está en la última nota ligada.
- [x] 1.5 Slide de entrada y de salida sin destino.
- [x] 1.6 Letra H, P o T: hammer-on, pull-off, tapping y ligado con la mano izquierda.
- [x] 1.7 Palm mute y armónicos.
- [x] 1.8 Varias técnicas en una nota y, en un acorde, cada nota solo las suyas.
- [x] 1.9 `timeline`: tiempos de las técnicas en segundos, con cambio de tempo y con repetición.

## 2. Comprobación y destello

- [x] 2.1 `checkedGroups`: las notas con bending no se comprueban; en un acorde cuentan las demás; un acorde entero con bending no cuenta; con otras técnicas se comprueban como ahora.
- [x] 2.2 `squaresAt`: las notas con bending no destellan; las demás, como ahora.
- [x] 2.3 Pantalla: con una pista con bendings, los porcentajes y destellos salen solo de las demás notas.

## 3. Escena y formas

- [x] 3.1 Las notas cortas con bending, vibrato o slide llevan estela; las demás cortas, no. La zona de la mano no cambia por ello.
- [x] 3.2 Estela del bending: alcanza cada punto en su instante y sube hacia arriba con los dos órdenes de cuerdas.
- [x] 3.3 Cifras de cuánto se estira (¼ a 3), en cada máximo, también con la nota sonando.
- [x] 3.4 Flecha y estela ya arriba en el bending previo; sin flecha en el normal.
- [x] 3.5 Onda del vibrato, mayor en el amplio, solo en su tramo y sumada al bending.
- [x] 3.6 Estela del slide hasta el traste y el instante del destino, también hacia abajo y con cuerda al aire.
- [x] 3.7 Trazos cortos de los slides sin destino.
- [x] 3.8 Cabeza más pequeña con H, P o T, marca PM, estela apagada y rombo de los armónicos, también combinados.
- [x] 3.9 La separación (100, 150 y 200 %) no cambia los instantes de ningún punto.

## 4. Dibujo y leyenda

- [x] 4.1 `highway`: cintas de las estelas, cifras, marcas, flecha, trazos, cabeza pequeña y rombo (con su borde de «próxima»), comparados a ojo con el boceto en el navegador, con las dos órdenes de cuerdas y las tres separaciones; una pista sin técnicas se ve como antes. Ampliar `demo.gp` con cada técnica.
- [x] 4.2 Leyenda de guitarra y bajo con bending, bending previo, vibrato, slide, H/P/T, palm mute y armónico; la de batería no cambia.

## 5. Formatos

- [x] 5.1 Generar `articulations.gpx`, `.gp3`, `.gp4` y `.gp5` (PyGuitarPro 0.11 en un entorno temporal) y comprobar que dan las mismas técnicas que el `.gp`, salvo las que el formato no guarda.

## 6. Pruebas de David (con el instrumento)

- [x] 6.1 **David (con el instrumento):** en una canción conocida, cada técnica se entiende a tiempo para tocarla.
- [x] 6.2 **David (con el instrumento):** la autopista sigue a 59 imágenes por segundo o más.
