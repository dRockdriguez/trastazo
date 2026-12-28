#!/usr/bin/env bash
# Notas sueltas de guitarra y bajo eléctricos (tonejs-instruments, CC-BY 3.0). No se suben al repositorio.
set -euo pipefail
cd "$(dirname "$0")"
bajar() {
  local tmp; tmp=$(mktemp -d)
  curl -fsSL "https://registry.npmjs.org/$1/-/$1-$2.tgz" | tar xz -C "$tmp"
  mkdir -p "muestras/$3"
  cp "$tmp"/package/*.wav "muestras/$3/"
  rm -rf "$tmp"
}
bajar tonejs-instrument-guitar-electric-wav 1.1.0 guitarra
bajar tonejs-instrument-bass-electric-wav 1.1.2 bajo
