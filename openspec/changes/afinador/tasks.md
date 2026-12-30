Cada tarea se hace con TDD. Solo la 5.3 exige que David pruebe con el instrumento.

## 1. Medir la frecuencia (C++)

- [ ] 1.1 `TunerPitch`: exactitud de 1 centésima con señales de 29,14 a 349,23 Hz a 44,1, 48 y 96 kHz, también con el fundamental débil y sin confundir la octava (criterio 4)
- [ ] 1.2 `TunerPitch`: cada cuerda al aire de guitarra y de bajo de 5 cuerdas, un semitono alta y baja (criterio 3)
- [ ] 1.3 `TunerPitch`: silencio y ruido no dan ninguna frecuencia (criterio 7)

## 2. Motor y puente (C++)

- [ ] 2.1 `Tuner` en `AudioEngine`: mide la entrada limpia con la guitarra encendida o apagada, igual sin plugin, con plugin y con cualquier volumen (criterios 8 y 9)
- [ ] 2.2 Con el afinador abierto el instrumento no suena, y al cerrarlo «Escuchar mi guitarra» está como antes (criterio 9)
- [ ] 2.3 Respuesta en menos de 0,3 s, también con el Si grave; sin muestras o al reabrir no sale una medida vieja (criterio 7)
- [ ] 2.4 Orden `setTunerOpen` y aviso `tunerReading` en `SoundProtocol`, `SoundController` y `Bridge`, con sus ejemplos en `desktop/protocol/`; `null` sin entrada (criterio 10)

## 3. Cuerdas y centésimas (`ui/`)

- [ ] 3.1 Afinación de la pista (Drop D, medio tono abajo, 5 cuerdas) o guitarra y bajo estándar sin pista o con batería, con nombres y números de cuerda (criterio 2)
- [ ] 3.2 Cuerda más cercana, también a un semitono, y cuerda fijada (criterios 3 y 6)
- [ ] 3.3 Centésimas, «Afinada» a 3 o menos, «Tensa» o «Afloja» a 5, y mediana de las últimas 3 medidas (criterios 5 y 12)

## 4. Pantalla (`ui/`)

- [ ] 4.1 Orden y aviso nuevos en `sound-bridge.ts`, contra los ejemplos de `desktop/protocol/`; al cargar la página, el afinador se cierra (criterio 9)
- [ ] 4.2 «Afinar» en la preparación y en el juego, no en la biblioteca ni en el navegador; abre y cierra el diálogo, pausa la canción y vuelve al mismo punto, con ratón y Esc (criterios 1 y 11)
- [ ] 4.3 El diálogo: cuerdas según la pista o selector de guitarra y bajo, fijar y soltar una cuerda (criterios 2 y 6)
- [ ] 4.4 Aguja, centésimas y texto, que cambian al llegar la medida y desaparecen sin ella; marca de cuerda afinada (criterios 5 y 7)
- [ ] 4.5 Avisos de entrada y permiso que faltan, con la explicación de cada sistema (criterio 10)

## 5. Cierre

- [ ] 5.1 README: el afinador
- [ ] 5.2 Comprobar `npm run lint`, `npm test`, `npm run build`, la compilación y `ctest` de `desktop/`, y `openspec validate afinador --strict`
- [ ] 5.3 **David (con el instrumento):** afinar la guitarra y el bajo, comprobar que la aguja no baila y que coincide con otro afinador de confianza (criterio 12)
