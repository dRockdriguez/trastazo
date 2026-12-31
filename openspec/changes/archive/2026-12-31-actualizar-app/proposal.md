# Proposal

Issue: https://github.com/dRockdriguez/trastazo/issues/32

## Why

Para pasar a una versión nueva hay que descargar el instalador y volver a arrastrar la app a mano, y nada avisa de que existe.

## What Changes

- **Aviso:** al abrirse, la app mira si hay una versión más nueva publicada. Si la hay, la preparación enseña su número y el botón **Actualizar**. Nunca aparece en el juego.
- **Actualizar:** el botón enseña las novedades; solo al confirmar se descarga, se cierra la app, se sustituye y se vuelve a abrir. Se usa Sparkle, con cada instalador firmado con una clave EdDSA propia.
- **Menú:** el menú de la app gana **Buscar actualizaciones…**.
- **Fuera de Aplicaciones:** abierta desde el instalador, explica que hay que moverla para poder actualizarla.
- **Publicar** se hace igual que ahora: GitHub firma el instalador de Mac y anuncia la versión cuando ya está subido.

**Queda fuera:**

- Actualizar sin preguntar, volver a una versión anterior y las versiones de prueba.
- Windows: la app de Windows se compila y se comporta como hasta ahora, sin avisos, sin menú y sin nada sobre actualizaciones.
- La cuenta de pago de Apple, y por tanto evitar que macOS vuelva a pedir el micrófono.

## Capabilities

### New Capabilities

- `actualizaciones`: avisar de una versión nueva, instalarla en Mac y publicarla de forma que la app la encuentre.

### Modified Capabilities

- `app-windows`: la app de Windows hace lo mismo que la de Mac, salvo actualizarse sola.

## Impact

- `desktop/`: Sparkle 2.11.2 (dependencia nueva, solo en Mac), un controlador de actualizaciones y su protocolo, el menú de la app y el `Info.plist` (dirección del anuncio, clave pública e idioma español).
- `ui/src`: un puente y un aviso, en archivos propios; `screen.ts` solo lo coloca en la preparación.
- `scripts/`: firma y anuncio de cada versión; `package-mac.sh` comprueba lo que añade Sparkle.
- `.github/workflows/app-mac.yml`: al publicar, firma y anuncia. En GitHub aparece una versión fija, `appcast`, que no se borra.
- David: un secreto con la clave privada y una copia guardada. La primera versión con esto se instala a mano.
- `README.md`. No toca el audio, la detección ni los ajustes. Nada se importa de `prototipos/`.
