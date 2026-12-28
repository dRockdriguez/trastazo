---
name: prototipo
description: Crea o cierra un prototipo desechable que responde a una pregunta con un límite medible. Úsala para todo lo que dependa del audio, la latencia, los plugins o la sensación al tocar, antes de escribir una spec.
---

# Prototipo

Un prototipo compra una respuesta, no código. Vive en `prototipos/NNN-nombre/` y la app nunca importa nada de ahí.

1. **Antes de programar**, escribe en su `README.md`:
   - **Pregunta:** una sola, que se pueda contestar con sí o no.
   - **Límite:** números y cómo se miden. No se cambian después de ver el resultado; si hay que cambiarlos, lo decide David.
   - **Qué no responde.**
2. **Constrúyelo** con lo más rápido que valga para responder. Sin spec y sin la cadena de subagentes. Prueba solo lo que haría falsa la medición.
3. **Mide.** Usa datos distintos de los que sirvieron para ajustar. Si depende de tocar, la medida que cuenta es la de David con su instrumento.
4. **Cierra** el README con:
   - **Resultado:** tabla con lo medido frente al límite, y con qué datos.
   - **Decisión:** seguir, cambiar de enfoque o abandonar.
   - **Para la spec:** los números y reglas que hay que llevar a OpenSpec.

El código definitivo se escribe de nuevo a partir de la spec.
