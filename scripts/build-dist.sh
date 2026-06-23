#!/usr/bin/env bash
# Arma el directorio de publicación dist/ con SOLO los archivos públicos.
# Las Pages Functions viven en functions/ (en la raíz) y wrangler las empaqueta aparte.
set -euo pipefail
cd "$(dirname "$0")/.."

rm -rf dist
mkdir -p dist
cp index.html success.html cancel.html dist/
cp -r assets dist/

echo "dist/ listo:"
find dist -maxdepth 2 -type f | sort
