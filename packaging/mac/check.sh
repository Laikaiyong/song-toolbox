#!/bin/bash
# Tests a built app the way a new user runs it: from another folder, without Homebrew, uv or Python on the path.
#   ./check.sh <a library folder with at least one song that is ready to sing>
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cp -R "$here/../../build/mac/Song Toolbox.app" "$work/"
cp -R "$1" "$work/home"
app="$work/Song Toolbox.app"
swiftc -O -D PROBE -target arm64-apple-macos14.0 "$here"/*.swift -o "$app/Contents/MacOS/Song Toolbox"
codesign --force --sign - --entitlements "$here/SongToolbox.entitlements" "$app"
cp "$here/check.js" "$work/"
env -i HOME="$HOME" PATH=/usr/bin:/bin PROBE_DIR="$work" SONG_TOOLBOX_HOME="$work/home" "$app/Contents/MacOS/Song Toolbox" | tee "$work/result.txt"
sleep 3
if pgrep -f "$work" >/dev/null; then echo "FAILED: the engine is still running after quitting"; pkill -f "$work"; exit 1; else echo "The engine stopped with the app"; fi
codesign --verify --deep --strict "$app" && echo "The app did not change itself"
cp "$work/window.tiff" "$here/../../build/mac/window.tiff"
grep -q "^RESULT" "$work/result.txt"
