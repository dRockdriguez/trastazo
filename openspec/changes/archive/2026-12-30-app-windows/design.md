# Design

## Context

La app de Mac está hecha en `app-de-escritorio` y `oir-la-cancion`, sin archivar. `SoundController` y `DeviceSession` no dependen del sistema; sí dependen `JuceAudioDevices`, que usa un solo `AudioIODeviceType`, y `Platform.h`. `JuceAudioDevices.cpp` hoy solo se compila en la app, no en los tests.

Los prototipos 002 y 003 se midieron en el Mac de David: 64 muestras, 0 cortes y 120 imágenes por segundo. En Windows no hay nada medido. Los límites son los de la issue, y los comprueba David. Motivación y alcance: ver `proposal.md`.

## Goals / Non-Goals

**Goals:**

- Que la elección de aparatos, modos y avisos se pruebe en Linux, con tipos falsos.
- Que en Mac no cambie nada.

**Non-Goals:**

- Medir o garantizar el retardo sin ASIO.
- Decidir si se reparte con ASIO.

## Decisions

### Compilación

- En Windows se usa `src/Platform_windows.cpp`, `/utf-8` y el CRT estático, para no necesitar el instalador de Visual C++.
- WebView2 va enlazado estático: paquete `Microsoft.Web.WebView2` de api.nuget.org, con versión fija y SHA256, con FetchContent y `JUCE_WEBVIEW2_PACKAGE_LOCATION`.
- La opción `TRASTAZO_ASIO`, apagada, pone `JUCE_ASIO=1`. Solo para Windows x64.
- Los datos de WebView2 van en `%LOCALAPPDATA%\trastazo\WebView2` y los ajustes, en `%APPDATA%\trastazo\settings.json`, con el mismo formato que en Mac.
- Fuera de Mac, el menú «Medidas» se pinta dentro de la ventana, con `DocumentWindow::setMenuBar`.

### Familias de aparatos

`JuceAudioDevices` trabaja con familias. Cada una tiene un sufijo para el nombre, uno o varios `juce::AudioIODeviceType` (modos) y si la entrada y la salida son el mismo aparato. Se le inyectan, junto con las funciones que describen los aparatos, y así entra en los tests.

| Sistema | Familias |
| --- | --- |
| Mac | CoreAudio |
| Windows | WASAPI: compartido de baja latencia, exclusivo y, de reserva, compartido normal |
| Windows con `TRASTAZO_ASIO` | La anterior y ASIO, con sufijo « (ASIO)» |

- **Modo:** `chooseBlockSize` da el bloque de cada modo y se abre el más corto en tiempo. Si empatan, el primero, el compartido. Si no se abre, se prueba el siguiente. El de reserva convierte frecuencias: sirve cuando la entrada y la salida no comparten ninguna.
- **Listas de los modos:** cada modo WASAPI tiene la suya y avisa por su cuenta. Con el primer aviso se ponen todas al día.
- **Frecuencia:** la actual del aparato. En WASAPI es 0 hasta abrirlo, y entonces se usa la que ofrece el primer modo, que es la de Windows. Con un solo modo, o si no ofrece ninguna, 44100 Hz.
- **ASIO conectado:** JUCE lista los drivers instalados, no los conectados. Se da por conectado el que se deja abrir y tiene canales. Se comprueba al arrancar, cuando WASAPI avisa de un cambio y cuando el abierto se para. El que está en uso no se vuelve a comprobar.
- **ASIO que tarda en estar listo:** tras un aviso de WASAPI, o si el abierto se para y al comprobarlo falta, los drivers que faltan se comprueban otra vez a los 1 y 3 segundos, y nada más. Un aviso nuevo vuelve a empezar. Si llega mientras se abre o se comprueba un driver, se atiende en la comprobación siguiente, que los mira todos y avisa.
- **Aviso de un driver ASIO:** es que pide reiniciarse. Solo se comprueba el abierto, si se ha parado; los demás no.
- **ASIO que no se abre:** falla la salida, aunque haya entrada. Si fallara la entrada, `DeviceSession` probaría la salida sola, que es el mismo driver, y cada intento puede tardar 3 segundos.
- **Entrada y salida juntas:** `InputDevice` y `OutputDevice` ganan `sharesBothSides`. Al elegir una entrada de ese tipo, la salida pasa a ser el mismo aparato. Al elegir una salida, la entrada conserva el canal si ya era ese aparato; si no, el primero. Al pasar un lado a un aparato normal, el otro queda sin elegir: no se elige nada por el usuario.
- **Cortes:** en Windows, `OverloadCounter` recibe el aparato abierto y usa su `getXRunCount`; −1 cuenta como 0. Se suman a los bloques lentos que ya cuenta el motor. Al cerrarse el aparato se conserva el último valor hasta abrir otro, para que «Copiar medidas» no los pierda. En WASAPI, JUCE solo cuenta los de la entrada: la prueba de 5 minutos sin ASIO se valida también de oído.

### Acople y permiso

Dos funciones puras, probadas en todos los sistemas. `Platform_windows.cpp` solo lee los valores.

- **Interno:** recibe `PKEY_Device_EnumeratorName` y `PKEY_AudioEndpoint_FormFactor`. Es interno si la forma es micrófono o altavoces y no está en USB ni Bluetooth. Los de ASIO, nunca.
- **Permiso:** recibe los valores de `CapabilityAccessManager\ConsentStore\microphone` y de su `NonPackaged`, en HKLM y HKCU. Si alguno es `Deny`, está denegado.

### Página

`soundState` gana `system: 'mac' | 'windows'`; en Linux es `'mac'`. `sound-notices.ts` escribe `permissionDenied` y `feedbackRisk` según ese valor. Se amplía el ejemplo `sound-state.json`, que leen los dos lados.

### Instalador

`desktop/installer/Trastazo.iss`, con Inno Setup: para el usuario actual, sin permisos de administrador y en español. Lleva dentro el instalador pequeño de WebView2 de Microsoft, que lo descarga, y lo ejecuta solo si WebView2 no está en el registro. Al desinstalar borra los datos de WebView2 y conserva los ajustes, como en Mac.

### GitHub

- `app-windows.yml` es gemelo de `app-mac.yml`: en `main`, a mano y al crear una etiqueta. Compila, pasa los tests y crea el instalador. Después lo prueba: quita WebView2 si se puede, instala en silencio, abre la app, comprueba que sigue abierta y que la página ha cargado, y desinstala.
- `scripts/publish-installer.sh`, común, crea la versión si no existe y sube el instalador. Si al crearla resulta que ya existe, sigue. Son dos workflows, así que el fallo de uno no para al otro.
- La versión con ASIO se compila solo a mano, con una casilla. Su instalador se sube cifrado con una clave pública guardada en el repositorio y dura 1 día. La clave privada la tiene solo David, en los archivos de su proyecto. Una etiqueta nunca la compila.

### Supuestos menores

- GitHub no deja lanzar a mano un workflow que aún no está en `main`. Mientras se implementa, `app-windows.yml` se ejecuta también al subir a `feature/app-windows`; ese disparador se quita antes de fusionar. La casilla de ASIO se prueba después de fusionar.
- Para saber si la página ha cargado sin añadir nada a la app, el workflow puede abrir la depuración remota de WebView2 con `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` y buscar la pantalla de preparación.
- El aviso del permiso nombra la ruta de Windows 11 y, entre paréntesis, la de Windows 10, donde el apartado se llama «Privacidad».
- Unos ajustes con una interfaz « (ASIO)», abiertos en la versión sin ASIO, dan el aviso de siempre: no está conectada.

## Risks / Trade-offs

- [El Windows de GitHub no tiene tarjeta de audio] → La lógica se prueba con tipos falsos. Lo que suena lo prueba David en la tarea 4.2.
- [El modo exclusivo calla las demás apps mientras Trastazo usa ese aparato] → Es el precio del menor retardo. Se explica en el `README.md`.
- [Abrir un driver ASIO para saber si está conectado puede tardar o enseñar una ventana suya] → Se hace solo en los momentos descritos.
- [ASIO no pasa por el permiso del micrófono, pero la app no hace distinción] → Con el permiso denegado tampoco deja usar ASIO; el aviso dice cómo activarlo.
- [El instalador con ASIO queda un día en GitHub, aunque cifrado] → Sin la clave no se puede usar. La issue dice que no se deja descargable: se cumple para cualquiera que no sea David.
- [La app no va firmada] → El `README.md` explica «Más información» y «Ejecutar de todas formas», y que el Control inteligente de aplicaciones puede bloquearla.
