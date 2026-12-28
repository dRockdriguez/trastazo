# Tasks

Cada tarea se hace con TDD, un comportamiento cada vez: test que falla, código mínimo y limpieza. Está terminada cuando pasan los tests de los comportamientos que nombra y todos los anteriores (`npm test` y `npm run tipos` en `interfaz/`).

Ninguna tarea exige que David pruebe con el instrumento. La 5.1 exige que la pruebe en el navegador.

## 1. Saltar y trozo en el reproductor

- [ ] 1.1 Saltar a un segundo: en pausa sigue en pausa y en marcha sigue desde ahí.
- [ ] 1.2 Repetir un trozo: vuelve al principio al llegar al final, también tras varias vueltas sin consultar y si acaba con la canción; marcarlo mueve la canción solo si está fuera; saltar más allá sigue hasta el final; quitarlo no la mueve; un trozo de duración 0 se ignora.
- [ ] 1.3 Trozo con los controles que ya existen: «Volver al principio» va al segundo 0 y conserva el trozo; reproducir con la canción terminada empieza en el trozo o, si no hay, en 0.

## 2. Velocidad

- [ ] 2.1 Velocidad en el reproductor: al 50 % un compás de 2 segundos dura 4; cambiarla en marcha o en pausa no mueve la canción; también vale para las vueltas del trozo.

## 3. Cuenta atrás

- [ ] 3.1 Compás escrito en `Partitura`: numerador y denominador de cada compás en `anacrusa.gp` (4/4, 4/4, 3/4 y 6/8), y 4/4 en `quinteto` en los cinco formatos.
- [ ] 3.2 Cuenta para un segundo dado en la línea de tiempo: 4 pulsos de 0,5 s en 4/4 a 120; 6 de 0,25 s en 6/8; completa en la anacrusa; al tempo nuevo justo donde cambia, y al que toca dentro de una repetición.
- [ ] 3.3 Cuenta en el reproductor: al reproducir, al seguir tras una pausa y en cada vuelta del trozo; canción quieta y números de mayor a menor; a la velocidad elegida; pausar la cancela; no la hay al saltar ni al volver al principio en marcha; se puede desactivar; y los supuestos menores de `design.md`.

## 4. Minimapa y panel

- [ ] 4.1 Gestos del minimapa: pulsar salta al compás; 4 px es pulsar y 5 px, arrastrar; arrastrar en los dos sentidos, en un solo compás y soltando fuera; el trozo marcado se ve.
- [ ] 4.2 Minimapa accesible: `slider` con foco, valor y texto del compás; las flechas saltan de compás y no se salen de los extremos.
- [ ] 4.3 Saltar y repetir desde el panel: el minimapa mueve la canción; «Quitar repetición» se ve solo si hay trozo; cambiar de pista lo conserva y abrir otro archivo lo quita.
- [ ] 4.4 Velocidad y cuenta en el panel: control del 50 al 100 % en pasos de 5, al 100 % al principio; botón de la cuenta atrás, activada al principio; números en pantalla, también con la batería; las dos elecciones se mantienen al cambiar de pista y de archivo; las notas se ven con 3 segundos de canción de antelación al 50 %. Se actualiza el `README.md` con lo que la app ya hace.

## 5. Comprobación

- [ ] 5.1 **Comprobación de David, sin instrumento:** en el navegador, con un archivo suyo, confirma que acierta al pulsar y arrastrar en el minimapa, que el trozo se repite, que la velocidad cambia sin perder el punto y que la cuenta atrás se lee bien y da tiempo a prepararse. El archivo no se sube al repositorio.
