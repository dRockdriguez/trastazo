# Spec Delta

## MODIFIED Requirements

### Requirement: Una sola app para Mac
La app de escritorio SHALL incluir todo lo que hace la página de prueba, sin navegador, servidor ni conexión a internet. SHALL funcionar en Mac con Apple Silicon y con Intel.

#### Scenario: Sin conexión
- **GIVEN** un Mac sin conexión a internet
- **WHEN** el usuario abre la app, añade un archivo `.gp`, elige la canción y una pista y pulsa «Tocar»
- **THEN** ve la autopista y puede reproducir, repetir un trozo y cambiar la velocidad

#### Scenario: Los dos procesadores
- **WHEN** se genera la app
- **THEN** el mismo archivo contiene la versión de Apple Silicon y la de Intel
