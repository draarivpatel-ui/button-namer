#!/bin/bash
# Builds src/core.js (the bytes as text, so every tool can read it) from src/core.c. Needs a clang that can make WebAssembly, and wasm-ld (both in Homebrew's llvm and lld). The built file is in the repository, so nobody else needs them.
set -e; cd "$(dirname "$0")/.."; PATH=/opt/homebrew/opt/llvm/bin:/opt/homebrew/bin:$PATH
clang --target=wasm32 -Os -msimd128 -mbulk-memory -nostdlib -ffreestanding -Wall -Wl,--no-entry -Wl,--strip-all -Wl,--export-memory -Wl,-z,stack-size=4096 -o tmp/core.wasm src/core.c
printf '// Made by tools/core.sh from src/core.c. Do not edit.\nexport default Uint8Array.from(atob("%s"), c => c.charCodeAt(0));\n' "$(base64 < tmp/core.wasm | tr -d '\n')" > src/core.js; ls -l tmp/core.wasm | awk '{print $5, "bytes"}'
