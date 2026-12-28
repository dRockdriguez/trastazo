---
name: evaluar-deteccion
description: Cómo ejecutar y leer las mediciones del detector de notas con las tomas de guitarra y bajo. Úsala al cambiar la detección o al recibir grabaciones nuevas.
---

# Evaluar la detección

Desde `prototipos/001-deteccion-notas/`:

```bash
uv sync
uv run python evaluar.py CARPETA                                      # grabaciones reales
./descargar_muestras.sh                                               # una vez
uv run python evaluar.py --sintetico cuerda --primera 100
uv run python evaluar.py --sintetico muestras --primera 100
```

Las grabaciones se llaman como la toma (`g1-notas.wav` o `.mp3`); la lista está en `tomas.py`. No se suben a git, porque el repositorio es público: las de David están en los archivos del proyecto de Claude, en `deteccion-notas/grabaciones/`.

## Cómo leerlo

- **Mandan las grabaciones reales.** Las sintéticas detectan errores del código y empeoramientos, nada más.
- **Mira juntos aciertos y aceptaciones falsas.** Relajar un umbral sube ambos.
- **Las semillas 0 a 3 se usaron para ajustar.** Mide con `--primera 100` o más. Las primeras grabaciones de David también se usaron para ajustar.
- **El instante del ataque** en grabaciones reales incluye lo que David se adelanta o se retrasa, así que no mide solo el detector.
- **Desfase** es el retardo de la interfaz de audio. Si pasa de 0,15 s, comprueba que el archivo no esté recortado.
- **Si falla una toma entera**, sospecha primero de la grabación: afinación, efectos en la pista, saturación o principio recortado.
