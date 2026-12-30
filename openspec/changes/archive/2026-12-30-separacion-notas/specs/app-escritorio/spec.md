## MODIFIED Requirements

### Requirement: Recordar la configuración
La app SHALL recordar entre una vez y otra la entrada, la salida, el plugin con su sonido, los volúmenes principal, del metrónomo y del instrumento, la separación entre las notas, y si el panel de pistas quedó plegado. La guitarra SHALL empezar siempre apagada y el metrónomo, encendido. La partitura y los volúmenes de sus pistas no se recuerdan.

#### Scenario: Volver a abrirla
- **GIVEN** una interfaz elegida, un plugin con el sonido cambiado en su ventana, el instrumento al 80 %, el principal al 70 %, el metrónomo apagado y al 20 %, la separación al 180 %, el panel de pistas plegado y la guitarra encendida
- **WHEN** el usuario cierra la app y la vuelve a abrir
- **THEN** la interfaz, el plugin con ese sonido, los tres volúmenes, la separación y el panel plegado están como los dejó
- **AND** la guitarra está apagada, el metrónomo está encendido y no hay ninguna partitura abierta

#### Scenario: Ajustes de la versión anterior
- **GIVEN** unos ajustes guardados sin volumen principal, ni del metrónomo, ni separación, con el instrumento al 80 %
- **WHEN** el usuario abre la app
- **THEN** el principal está al 100 %, el metrónomo, al 50 %, el instrumento, al 80 % y la separación, al 150 %

#### Scenario: Ajustes ilegibles
- **GIVEN** un archivo de ajustes dañado
- **WHEN** el usuario abre la app
- **THEN** la app se abre como la primera vez

#### Scenario: Separación guardada que no vale
- **GIVEN** unos ajustes con la separación al 90 %, al 250 % o con un texto en lugar de un número, y el instrumento al 80 %
- **WHEN** el usuario abre la app
- **THEN** la separación está al 100, al 200 o al 150 %, en ese orden
- **AND** el instrumento sigue al 80 %
