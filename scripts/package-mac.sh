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

# A veces macOS aún tiene ocupada la imagen y falla con «Resource busy»: se espera y se repite.
attempts=5
for ((attempt = 1; ; attempt++)); do
  if output="$(LC_ALL=C hdiutil create -volname Trastazo -srcfolder "$contents" -format UDZO -ov "$installer" 2>&1)"; then
    echo "$output"
    break
  fi
  echo "$output" >&2
  if [[ "$output" != *"Resource busy"* ]] || [ "$attempt" -eq "$attempts" ]; then exit 1; fi
  echo "Intento $attempt de $attempts. Lo repito en $((attempt * 5)) segundos." >&2
  sleep $((attempt * 5))
done
