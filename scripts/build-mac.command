#!/bin/bash
# Genera en este Mac el instalador de la app con la última versión de `main`.
# Se puede abrir con doble clic desde el Finder o ejecutar en la Terminal.
set -euo pipefail

finish() {
  local status=$?
  if [ "$status" -ne 0 ]; then
    echo
    echo "No se ha podido generar el instalador. El motivo está en las líneas de arriba."
  fi
}
trap finish EXIT

stop() {
  echo "$1"
  exit 1
}

# Va en una función para que Bash la lea entera antes: actualizar el código puede cambiar este archivo.
main() {
  cd "$(dirname "$0")/.."
  # Donde instala Homebrew, por si la Terminal aún no lo tiene en cuenta.
  export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"

  [ "$(uname)" = Darwin ] || stop "Este script solo funciona en un Mac."
  xcode-select -p >/dev/null 2>&1 || stop "Faltan las herramientas de Apple. Instálalas con: xcode-select --install"
  command -v cmake >/dev/null || stop "Falta CMake. Instálalo con: brew install cmake"
  command -v npm >/dev/null || stop "Falta Node.js. Instálalo con: brew install node"
  [ "$(node -p 'process.versions.node.split(".")[0]')" -ge 22 ] || stop "Hace falta Node.js 22 o posterior. Actualízalo con: brew upgrade node"

  # Con cambios sin guardar o en otra rama, se compila lo que hay.
  if [ "$(git branch --show-current)" = main ] && [ -z "$(git status --porcelain --untracked-files=no)" ]; then
    echo "Buscando la última versión..."
    git pull --ff-only || echo "No se ha podido actualizar. Sigo con la versión que ya tienes."
  else
    echo "No estás en main o tienes cambios sin guardar: compilo lo que hay, sin actualizar."
  fi

  echo "Compilando la página..."
  # El Bash de macOS no se para solo cuando falla algo entre paréntesis.
  (cd ui && npm ci --no-audit --no-fund && npm run build) || stop "No se ha podido compilar la página."

  echo "Compilando la app. La primera vez tarda bastante..."
  cmake -S desktop -B desktop/build -DCMAKE_BUILD_TYPE=Release
  cmake --build desktop/build --target Trastazo --parallel

  echo "Preparando el instalador..."
  local contents="$PWD/desktop/build/installer"
  local installer="$PWD/desktop/build/Trastazo.dmg"
  rm -rf "$contents"
  mkdir -p "$contents"
  cp -R desktop/build/Trastazo_artefacts/Release/Trastazo.app "$contents/"
  codesign --force --deep --sign - "$contents/Trastazo.app"
  # Al abrir el instalador, la app se arrastra a esta carpeta.
  ln -s /Applications "$contents/Applications"
  hdiutil create -volname Trastazo -srcfolder "$contents" -format UDZO -ov "$installer"

  echo
  echo "Instalador listo: $installer"
  open -R "$installer"
}

main
exit
