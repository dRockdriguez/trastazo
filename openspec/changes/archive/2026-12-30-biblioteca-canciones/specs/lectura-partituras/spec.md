# Spec Delta

## MODIFIED Requirements

### Requirement: Abrir archivos de Guitar Pro
La app SHALL abrir archivos de Guitar Pro del ordenador del usuario en los formatos `.gp3`, `.gp4`, `.gp5`, `.gpx` y `.gp`: en el navegador, de uno en uno con «Abrir partitura»; en la app de escritorio, desde la biblioteca, después de añadirlos.

#### Scenario: Cada formato admitido
- **WHEN** el usuario abre un archivo válido de uno de los cinco formatos
- **THEN** la app muestra la partitura de ese archivo
- **AND** el resultado se comprueba por separado para `.gp3`, `.gp4`, `.gp5`, `.gpx` y `.gp`
