#!/bin/bash
# Mete una app ya compilada en un instalador.
# Uso: scripts/package-mac.sh <ruta de Trastazo.app> <ruta de Trastazo.dmg>
set -euo pipefail

app="$1"
installer="$2"
contents="$(mktemp -d)"
trap 'rm -rf "$contents"' EXIT

cp -R "$app" "$contents/"
packaged="$contents/$(basename "$app")"
codesign --force --deep --sign - "$packaged"
codesign --verify --deep --strict "$packaged"
# Al abrir el instalador, la app se arrastra a esta carpeta.
ln -s /Applications "$contents/Applications"
hdiutil create -volname Trastazo -srcfolder "$contents" -format UDZO -ov "$installer"
