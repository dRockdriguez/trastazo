## Why

Issue: https://github.com/dRockdriguez/trastazo/issues/72

La app de Mac ya se actualiza sola (issue 32); la de Windows obliga a descargar y ejecutar el instalador a mano en cada versión.

## What Changes

- La app de Windows mira al abrirse si hay una versión más nueva y enseña en la biblioteca y en la preparación el mismo aviso que en Mac.
- «Actualizar» y «Buscar actualizaciones…», en el menú de la ventana, abren [WinSparkle](https://github.com/vslavik/winsparkle): novedades, descarga, comprobación de la firma e instalación silenciosa, con la app otra vez abierta al final.
- Al publicar una versión, el instalador de Windows se firma con la clave que ya se usa en Mac y se anuncia en un archivo propio. Cada sistema se anuncia por separado.
- La versión con ASIO no busca actualizaciones ni lleva WinSparkle.

Queda fuera: actualizar sin preguntar, volver a una versión anterior, las versiones de prueba, actualizar la versión con ASIO y firmar la app con un certificado.

## Capabilities

### New Capabilities

Ninguna.

### Modified Capabilities

- `actualizaciones`: pasa a cubrir también la app de Windows sin ASIO.
- `app-windows`: la app de Windows deja de ser «la de Mac salvo actualizarse sola».

## Impact

- `desktop/`: código portable nuevo para leer el anuncio, adaptador `Updater_windows.cpp`, `CMakeLists.txt`, menú en `Main.cpp`, `installer/Trastazo.iss`.
- `scripts/`: `publish-appcast.mjs`, `test-windows-installer.mjs` y una prueba de actualización en Windows.
- `.github/workflows/app-windows.yml`: firma, anuncio y prueba. `app-mac.yml` no cambia.
- Dependencia nueva, solo en Windows: WinSparkle 0.9.4 (licencia MIT).
- `ui/` no cambia: el aviso ya existe.
- `README.md`.
