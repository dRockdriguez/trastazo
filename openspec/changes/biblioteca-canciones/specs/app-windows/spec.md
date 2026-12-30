# Spec Delta

## MODIFIED Requirements

### Requirement: Instalar y desinstalar
`Trastazo-Setup.exe` SHALL instalar la app con un acceso en el menú Inicio y permitir desinstalarla. Si falta WebView2, SHALL descargarlo e instalarlo. La app SHALL abrirse sin instalar nada más a mano.

#### Scenario: Windows limpio
- **GIVEN** un Windows sin Trastazo
- **WHEN** se ejecuta el instalador y se abre la app desde su acceso del menú Inicio
- **THEN** la app sigue abierta y enseña la biblioteca

#### Scenario: Sin WebView2
- **GIVEN** un Windows sin WebView2 y con conexión a internet
- **WHEN** se ejecuta el instalador
- **THEN** WebView2 queda instalado y la app enseña la biblioteca

#### Scenario: Desinstalar
- **GIVEN** la app instalada
- **WHEN** se desinstala
- **THEN** ya no están el programa, su acceso ni su entrada en la lista de aplicaciones
