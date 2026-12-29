#!/bin/bash
# Añade un instalador a una versión de GitHub y, si hace falta, la crea.
# Uso: scripts/publish-installer.sh <etiqueta> <instalador>
set -euo pipefail

tag="$1"
installer="$2"

release_exists() { gh release view "$tag" >/dev/null 2>&1; }

# Mac y Windows publican a la vez: si el otro se adelanta al crearla, vale la suya.
release_exists ||
  gh release create "$tag" --verify-tag --title "Trastazo ${tag#v}" --generate-notes ||
  release_exists
gh release upload "$tag" "$installer" --clobber
