# Design

## Context

`ui/` es una página con una sola pantalla: `screen.ts` abre el archivo y pinta las pistas, y `playback-panel.ts` tiene la autopista y sus controles. Todo lo que necesita del navegador entra por `Environment`. El prototipo 002 midió 0 cortes con ToneGrid a 44100 Hz y 64 muestras. El 003 midió 120 imágenes por segundo en la ventana web de JUCE, después de quitar el límite de WebKit (56,2 con él). Motivación y alcance: ver `proposal.md`.

## Goals / Non-Goals

**Goals:**

- Que la lógica del sonido se pruebe sin tarjeta de audio, en Linux y en Mac.
- Que `ui/` y `desktop/` avancen por separado con un protocolo fijo.

**Non-Goals:**

- Mover la canción con el reloj del audio: sigue con el de la página hasta la issue #26.
- Preparar varios plugins, MIDI o Windows.

## Decisions

### Carpetas y capas

`desktop/` es una app JUCE 9.0.7, C++20 y CMake, para macOS 12 o posterior. Lleva `ui/dist` dentro del ejecutable. Su código es nuevo y en inglés; los prototipos solo sirven de referencia.

| Pieza en `desktop/src` | Qué hace |
| --- | --- |
| `AudioEngine` | Entrada → plugin → volumen → salida. Callback sin reservas de memoria ni bloqueos |
| `SoundController` | Toda la lógica: dispositivos, permiso, plugins, ajustes, avisos y estado para la página |
| `SettingsStore` | Lee y escribe el archivo de ajustes |
| `SoundProtocol` | Convierte el estado y las órdenes a los mensajes de abajo, y al revés |
| `Bridge` y ventana web | Pasan mensajes y sirven la página. Sin lógica |

`SoundController` recibe tres interfaces, que los tests sustituyen por falsas: `AudioDevices` (listar, abrir, cerrar, avisar de cambios), `PluginHost` (listar, cargar, abrir ventana) y `MicrophonePermission`. La versión real de cada una es un adaptador delgado.

### Protocolo del puente

En la app existe `window.__JUCE__.backend`, con `addEventListener(nombre, función)` y `emitEvent(nombre, datos)`. Si no existe, el puente es `null`. Hay tres eventos.

**`soundState`**, de la app a la página: el estado completo, cada vez que cambia y como respuesta a `ready`.

```ts
interface SoundState {
  input: DeviceChoice;
  output: DeviceChoice;
  plugins: PluginOption[];
  plugin: {
    /** Identificador del plugin en uso o cargándose; null si no hay ninguno. */
    selected: string | null;
    status: 'none' | 'loading' | 'ready' | 'unavailable';
  };
  canListen: boolean;        // hay entrada y salida en uso, y permiso
  guitarOn: boolean;
  volume: number;            // entero, de 0 a 100
  tracksPanelOpen: boolean;
  notices: Notice[];         // en el orden en que se muestran
}
interface DeviceChoice {
  /** Lo elegido, aunque no esté conectado; null si no se ha elegido nada. */
  selected: Option | null;
  connected: boolean;        // false si selected es null
  options: Option[];         // solo lo conectado
}
interface Option { id: string; name: string }
interface PluginOption extends Option { format: 'VST3' | 'AudioUnit' }
interface Notice { code: NoticeCode; name?: string }
type NoticeCode =
  | 'chooseDevices'     // falta elegir entrada o salida
  | 'permissionDenied'
  | 'inputMissing'      // name: interfaz
  | 'outputMissing'     // name: interfaz
  | 'deviceFailed'      // name: interfaz que no se ha podido abrir
  | 'feedbackRisk'
  | 'pluginMissing'     // name: plugin, en este y en los tres siguientes
  | 'pluginFailed'
  | 'pluginCrashed'     // cerró la app al cargarse
  | 'pluginNotEffect';
```

**`inputLevel`**, de la app a la página: `{ peak: number }`, de 0 a 1, el máximo desde el mensaje anterior. Cada 60 ms (unas 16 veces por segundo) si hay entrada abierta. Al cerrarse la entrada se manda un último 0.

**`soundCommand`**, de la página a la app: un objeto con `type`.

| `type` | Otros campos | Efecto |
| --- | --- | --- |
| `ready` | | Pide el estado. Se manda al cargar la página y cada vez que vuelve a estar visible |
| `setInput` | `id: string` | Elige la entrada y apaga la guitarra |
| `setOutput` | `id: string` | Elige la salida y apaga la guitarra |
| `setGuitarOn` | `on: boolean` | Se ignora si `canListen` es falso |
| `setVolume` | `volume: number` | Entero de 0 a 100; fuera de ese margen se ajusta al extremo |
| `selectPlugin` | `id: string \| null` | Carga el plugin; `null` lo quita |
| `openPluginWindow` | | Se ignora si `status` no es `ready` |
| `setTracksPanelOpen` | `open: boolean` | Lo guarda |
| `reportFrames` | `frames`, `milliseconds`, `slowFrames`: números | Imágenes desde el mensaje anterior |

- Los `id` son opacos: la página los devuelve tal cual. El de una entrada incluye el canal. Los nombres se conservan con sus espacios («USB AUDIO  CODEC» lleva dos).
- `setVolume`, `setTracksPanelOpen` y `reportFrames` no provocan un `soundState`: la página ya tiene el valor, y así el control no salta mientras se arrastra. Las demás responden siempre, también si el estado no cambia.
- Una orden desconocida, con campos que faltan o con un `id` que no está en la lista no cambia nada. En este último caso la app responde con el estado, para que la lista vuelva a lo que hay en uso.
- `tracksPanelOpen` se aplica solo con el primer `soundState`.
- La página escribe los textos de los avisos; la app manda códigos.
- `desktop/protocol/sound-state.json` y `sound-commands.json` son ejemplos de todos los mensajes, con todos los avisos. Los leen los tests de los dos lados, para que no se separen.

En la página, `Environment` gana `sound: SoundBridge | null`:

```ts
interface SoundBridge {
  onState(listener: (state: SoundState) => void): void;
  onInputLevel(listener: (peak: number) => void): void;
  send(command: SoundCommand): void;
}
```

### Página

- `screen.ts` se reparte: pantallas y paso entre ellas, preparación, y panel de pistas del juego. `createPlaybackPanel` gana `pause()`. La autopista se crea al pasar al juego, porque oculta no tiene tamaño, y se conserva al volver a la preparación con el mismo archivo.
- La preparación enseña cada pista con su nombre, instrumento y la opción «Tocar». Los interruptores están solo en el juego, en un `<details>` como el de la leyenda, con el título «Pistas».
- Al cambiar de pantalla, el foco pasa al principio de la nueva.
- `sound-panel.ts` pinta Sonido, y `guitar-controls.ts`, el botón, el volumen y el nivel. Hay unos controles en cada pantalla, con el mismo estado. Los avisos se ven también en el juego.
- El nivel se dibuja en decibelios, de −60 a 0.

### Motor de audio

- El plugin se cambia desde el hilo de mensajes. El callback solo intenta tomar el cerrojo: si está ocupado, ese bloque sale en silencio.
- El callback copia la entrada a los canales del plugin (estéreo, o mono si no lo admite) y manda el resultado a los dos primeros canales de salida, con el volumen y un tope de ±1. Un bloque mayor que el preparado sale en silencio, y también uno en el que el plugin devuelva valores que no son números.
- El volumen es una ganancia lineal: 50 % es 0,5, como en el prototipo.
- Se respeta la frecuencia de la interfaz: la de David trabaja a 44100 Hz.

### Dispositivos y permiso

- No se usa `AudioDeviceManager`, porque al desenchufar un aparato abre otro por su cuenta.
- Si durante un segundo no llega ningún bloque de audio, el aparato se da por parado y se abre otra vez, con la guitarra apagada. Si al abrirse no manda nada en 5 segundos, sale `deviceFailed`.
- Tras `deviceFailed` no se reintenta solo: la preparación tiene un botón «Volver a intentarlo», que manda otra vez `setInput` con la misma entrada.
- Se guardan por nombre y canal. El adaptador comprueba que lo que se ha abierto es lo que se pidió; si JUCE ha puesto otro en su lugar, lo cierra. Así nunca se pasa al micrófono del Mac sin querer.
- Para el aviso de acople, el adaptador de Mac pregunta a CoreAudio si el aparato es interno, porque el nombre cambia con el idioma. Los auriculares conectados al Mac no cuentan como altavoces. Si no se puede saber, un aparato interno cuenta.
- El permiso se pide al abrir la entrada por primera vez, con AVFoundation. El prototipo no comprobó qué hace JUCE si se deniega, así que no se confía en su respuesta.

### Plugins

- Se listan sin abrirlos, para que uno roto no afecte al arranque: los AudioUnit de efecto, sin los de Apple, y los VST3. Un VST3 no dice si es un efecto hasta que se abre: si es un instrumento, se rechaza al elegirlo con `pluginNotEffect`.
- Si falla uno elegido por el usuario, sigue el anterior. Si falla el guardado al arrancar, `selected` es `null` y `status`, `unavailable`: la guitarra suena sin efectos y en la lista queda «Elige un plugin», de modo que se puede volver a elegir el mismo. Los ajustes lo conservan hasta que se elija otro o «Sin plugin».
- Si se eligen dos seguidos, vale el último.
- El aviso de que otro plugin ha fallado se va al encender la guitarra o al abrir la ventana del que sigue en uso.
- La ventana del plugin es nativa. Si el plugin no tiene, se usa la genérica de JUCE.

### Ajustes

Archivo `settings.json` en `~/Library/Application Support/trastazo/`, que se escribe entero en uno temporal y se renombra:

```json
{
  "version": 1,
  "input": { "device": "USB AUDIO  CODEC", "channel": 0 },
  "output": { "device": "USB AUDIO  CODEC" },
  "plugin": { "id": "...", "name": "ToneGrid", "state": "base64" },
  "pendingPlugin": null,
  "pluginBlocked": false,
  "volume": 50,
  "tracksPanelOpen": true
}
```

- Se guarda al cambiar algo; el volumen, medio segundo después del último cambio. El sonido del plugin se guarda al cerrar su ventana, al cambiar de plugin y al cerrar la app.
- `pendingPlugin` (`id` y `name`) se escribe en disco antes de cargar un plugin y se borra cuando está listo. Si al arrancar sigue ahí, sale `pluginCrashed`. Si era el guardado, `pluginBlocked` pasa a cierto y no se carga solo hasta que el usuario lo elija otra vez y funcione, elija otro que funcione o ninguno; si era otro, se carga el guardado.
- La guitarra encendida no se guarda.

### Límite de WebKit

Se quita al mostrar la ventana, con la función privada `PreferPageRenderingUpdatesNear60FPSEnabled`, como en el prototipo 003. Antes se comprueba que existe; si no, no se hace nada.

### Medir los 5 minutos

La app cuenta los cortes con la guitarra encendida: los bloques que tardan más de lo que duran y los que CoreAudio da por perdidos. Estos se escuchan directamente (`kAudioDeviceProcessorOverload`), porque en Mac `getXRunCount` de JUCE 9.0.7 devuelve siempre -1. Los prototipos 002 y 003 usaban esa función, así que sus «0 cortes» solo cuentan los primeros. La página manda cada segundo de canción las imágenes pintadas, el tiempo y cuántas tardaron más de 25 ms. El menú de Mac tiene «Copiar medidas»: copia los segundos de canción, las imágenes por segundo, las lentas, los cortes, la interfaz y el plugin, y empieza la cuenta de cero. Cambiar de interfaz o de plugin también la pone a cero. Alternativa: volver al prototipo, que no mide esta app.

### Tests y GitHub

- `juce::UnitTest` con CTest, en Linux y en Mac. Un plugin VST3 mínimo, que baja la señal a la mitad y guarda un valor, prueba la carga real.
- `checks.yml` gana el trabajo `desktop` en Ubuntu: compila la página y la app, pasa los tests y entra en el `needs` de `all-checks`.
- `app-mac.yml`, aparte y no obligatorio, usa `macos-15-intel`, porque los Mac con Apple Silicon de GitHub no tenían máquinas libres. Pasa los tests y genera un dmg universal con firma ad hoc, al fusionar en `main` algo de `desktop/` o `ui/`, a mano y al crear la etiqueta de una versión, que además lo publica.

### Supuestos menores

- «Elegir una pista y ver su autopista» en las specs que no cambian se lee como elegirla y pulsar «Tocar».
- El panel de pistas empieza desplegado, como la leyenda. En el navegador dura lo que la página abierta.
- Una interfaz con un solo canal sale con su nombre; con varios, uno por canal: «nombre, entrada 1».
- Recuperar una interfaz al enchufarla es automático, pero la guitarra queda apagada.
- La ventana del plugin sigue abierta al pasar al juego.
- `SoundBridge` lleva también el panel plegado y las imágenes, aunque no sean sonido: un segundo puente no aporta nada.

## Risks / Trade-offs

- [Un plugin que se cierra de golpe se lleva la app] → No se evita sin otro proceso. La marca de carga impide que se repita al arrancar.
- [Un plugin que falla ya cargado, al tocar, no deja marca] → Al abrir la app se cargaría otra vez. Se acepta: no se ha visto en los prototipos.
- [Un VST3 que pide reiniciarse mientras suena puede hacer esperar al hilo de audio, dentro de JUCE] → No se arregla sin cambiar JUCE. Si se oye, se elige la versión AudioUnit.
- [Cargar un plugin para la ventana un momento] → Se eligen en la preparación, con la canción en pausa.
- [La firma ad hoc cambia con cada versión] → macOS puede volver a pedir el permiso de micrófono y hay que autorizar la app al abrirla. Se explica en el `README.md`.
- [Los adaptadores de Mac no se prueban en Linux] → Son delgados, se compilan en `app-mac.yml` y los comprueba David en la tarea 7.2.
- [El límite de WebKit usa una función privada] → Si desaparece, la app sigue, pero puede bajar de 59 imágenes por segundo.
