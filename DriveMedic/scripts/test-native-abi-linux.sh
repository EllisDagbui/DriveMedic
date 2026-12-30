#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
NATIVE_DIR="$ROOT_DIR/src/DriveMedic.Native"
OUT_DIR="${1:-/tmp/drivemedic-native-test}"
mkdir -p "$OUT_DIR"

g++ -std=c++17 -Wall -Wextra -Wpedantic -O2 \
  -I"$NATIVE_DIR/include" \
  "$NATIVE_DIR/src/native_exports.cpp" \
  "$NATIVE_DIR/src/linux_test_stub.cpp" \
  "$NATIVE_DIR/tests/abi_self_test.cpp" \
  -o "$OUT_DIR/abi_self_test"

"$OUT_DIR/abi_self_test"
