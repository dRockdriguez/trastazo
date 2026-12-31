## MODIFIED Requirements

### Requirement: La misma app en Windows
En Windows 10 y 11 de 64 bits, la app SHALL hacer lo mismo que la de Mac: preparación, juego, guitarra con plugin, avisos, ajustes recordados, «Copiar medidas» y, en la versión sin ASIO, actualizarse como dice la capacidad `actualizaciones`. Los textos SHALL hablar de Windows donde en Mac hablan del Mac.

#### Scenario: Tests en Windows
- **WHEN** se compila la app en Windows
- **THEN** pasan los mismos tests de `desktop/` que en Linux y en Mac

#### Scenario: Volver a abrirla
- **GIVEN** en Windows, el volumen del instrumento al 80 % y el panel de pistas plegado
- **WHEN** el usuario cierra la app y la vuelve a abrir
- **THEN** los dos están como los dejó y la guitarra está apagada

#### Scenario: Copiar medidas
- **WHEN** el usuario elige «Copiar medidas» en el menú «Medidas» de la ventana
- **THEN** quedan copiadas las mismas medidas que en Mac

#### Scenario: Textos según el sistema
- **WHEN** se muestran los avisos del permiso y del acople en Windows, y después en Mac
- **THEN** en Windows ninguno nombra macOS ni el Mac, y en Mac no cambian

#### Scenario: Sin actualizaciones
- **GIVEN** la versión con ASIO y una versión más nueva publicada
- **WHEN** el usuario abre la app de Windows y entra en una canción
- **THEN** no ve ningún aviso de versión ni «Buscar actualizaciones…»

#### Scenario: Con una versión nueva
- **GIVEN** una versión más nueva publicada con su instalador de Windows
- **WHEN** el usuario abre la app de Windows sin ASIO y entra en una canción
- **THEN** ve el aviso de versión, y el menú de la ventana tiene «Buscar actualizaciones…»
