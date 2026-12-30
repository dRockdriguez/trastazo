# Proposal

Issue: https://github.com/dRockdriguez/trastazo/issues/33

## Why

La app de escritorio solo existe para Mac. En Windows no se puede tocar con interfaz ni plugin, ni oír la canción.

## What Changes

- **La misma app en Windows** 10 y 11 de 64 bits: preparación, juego, guitarra con plugin VST3, avisos, ajustes recordados y «Copiar medidas». Los textos que hablan del Mac se adaptan.
- **Instalador** `Trastazo-Setup.exe`: acceso en el menú Inicio y desinstalación. Descarga WebView2 si falta.
- **Publicación:** cada versión lleva el instalador de Mac y el de Windows, con el mismo número. Si falla uno, el otro se publica igual.
- **Compilación** en GitHub al fusionar en `main`, al crear una versión o a mano; no en cada pull request.
- **Audio:** los aparatos normales de Windows, con su modo de menor retardo, o una interfaz ASIO, que hace a la vez de entrada y de salida.
- **Dos formas de compilarla:** sin ASIO, que es la que se publica, y con ASIO, solo para que David compare.

**Queda fuera:**

- Firmar la app: Windows avisa al instalarla, y el Control inteligente de aplicaciones puede bloquearla.
- Garantizar un retardo máximo sin ASIO.
- Windows en ARM, la Microsoft Store y un script para compilarla en un PC propio.
- Las actualizaciones automáticas, que tienen su propia spec.
- Decidir si se reparte con ASIO: lo decide David después de probarla.

## Capabilities

### New Capabilities

- `app-windows`: la app en Windows, su instalador y su publicación, y lo que cambia en el sonido respecto al Mac.

### Modified Capabilities

Ninguna. `app-escritorio` y `sonido-instrumento` nacen en `app-de-escritorio` y `oir-la-cancion`, sin archivar. Lo propio de Windows va en la capacidad nueva; lo demás de esas specs vale igual.

## Impact

- `desktop/`: compilación, aparatos de audio, adaptador de Windows, ventana y protocolo (`soundState.system`).
- `desktop/installer/`, nuevo.
- `ui/src`: el puente y los textos de dos avisos.
- `.github/workflows`: `app-windows.yml`, nuevo, y la publicación de `app-mac.yml`. `scripts/publish-installer.sh`, común a los dos.
- Dependencias nuevas: WebView2 de Microsoft e Inno Setup.
- `README.md` y `AGENTS.md`.
- No toca la detección ni el formato de los ajustes. Nada se importa de `prototipos/`.
