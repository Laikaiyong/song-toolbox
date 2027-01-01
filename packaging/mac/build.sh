#!/bin/bash
# Builds Song Toolbox.app and a DMG for Apple Silicon Macs. Needs uv, pnpm and the Xcode command line tools.
#   SIGN_ID="Developer ID Application: ..."  signs for release. Without it the app is signed for local use only.
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$here/../.." && pwd)
build="$root/build/mac"
app="$build/Song Toolbox.app"
res="$app/Contents/Resources"
version=$(sed -n 's/^version = "\(.*\)"/\1/p' "$root/engine/pyproject.toml")
ffmpeg_wheel="imageio-ffmpeg==0.8.2"
[ "$(uname -m)" = arm64 ] || { echo "Build this on an Apple Silicon Mac."; exit 1; }

rm -rf "$app" "$build/dmg"
mkdir -p "$app/Contents/MacOS" "$res/bin" "$res/app/engine" "$res/app/web" "$res/licences"

echo "Web page"
(cd "$root/web" && pnpm install --frozen-lockfile --silent && pnpm build >/dev/null)
cp -R "$root/web/dist" "$res/app/web/dist"
rsync -a --exclude __pycache__ "$root/engine/song_toolbox" "$res/app/engine/"

echo "Python and libraries"
uv python install 3.12 --install-dir "$build/python" --no-bin --quiet
cp -R "$build"/python/cpython-3.12.*-macos-aarch64-none "$res/python"
py="$res/python/bin/python3.12"
site="$res/python/lib/python3.12/site-packages"
rm -f "$res/python/lib/python3.12/EXTERNALLY-MANAGED"
(cd "$root/engine" && uv export --frozen --no-dev --no-emit-project --quiet -o "$build/requirements.txt")
uv pip install --quiet --no-deps --python "$py" -r "$build/requirements.txt"
uv pip install --quiet --python "$py" --target "$build/ffmpeg" --upgrade "$ffmpeg_wheel"
cp "$build"/ffmpeg/imageio_ffmpeg/binaries/ffmpeg-macos-aarch64-* "$res/bin/ffmpeg"
chmod +x "$res/bin/ffmpeg"
echo ../../../../app/engine > "$site/song_toolbox.pth"

echo "Trimming"
find "$res/python/bin" -mindepth 1 ! -name python3.12 -delete
rm -rf "$res/python"/{include,share} "$site"/torch/include "$site"/pip* \
  "$res"/python/lib/{tcl*,tk*,itcl*,thread*,pkgconfig} \
  "$res"/python/lib/python3.12/{test,idlelib,tkinter,turtledemo,ensurepip,config-3.12-darwin}
find "$res" -name '*.a' -delete
find "$res" -name __pycache__ -type d -prune -exec rm -rf {} +
# uv records this computer's folders in three places. None is used at run time.
find "$site" -name direct_url.json -delete
LC_ALL=C sed -i '' "s|$build/python/[^/\"' ]*|/python|g" "$res"/python/lib/python3.12/_sysconfigdata*.py
install_name_tool -id @rpath/libpython3.12.dylib "$res/python/lib/libpython3.12.dylib" 2>/dev/null
# A signed app must never change, so everything is compiled now. The paths in it are cut short.
"$py" -B -m compileall -q -j 0 --invalidation-mode unchecked-hash -s "$res" "$res/python/lib/python3.12" "$res/app/engine" || true

echo "Launcher and icon"
cp "$root/LICENSE" "$res/licences/Song Toolbox.txt"
cp "$here/THIRD-PARTY.md" "$here/../licences/"*.txt "$res/licences/"
"$res/bin/ffmpeg" -L > "$res/licences/FFmpeg.txt" 2>&1
python3 "$root/packaging/words.py" --check
cp -R "$here"/*.lproj "$here/words.json" "$res/"
mkdir -p "$res/en.lproj"
sed "s/VERSION/$version/" "$here/Info.plist" > "$app/Contents/Info.plist"
swiftc -O -target arm64-apple-macos14.0 -file-prefix-map "$root=." ${PROBE:+-D PROBE} "$here"/*.swift -o "$app/Contents/MacOS/Song Toolbox"
swift "$here/icon/draw.swift" "$build/icon.iconset"
iconutil -c icns "$build/icon.iconset" -o "$res/Song Toolbox.icns"

if LC_ALL=C grep -rlF "$HOME" "$app" | head -5 | grep .; then
  echo "These files contain your home folder's name. Not packing them."; exit 1
fi

echo "Signing"
sign=(codesign --force --sign "${SIGN_ID:--}")
[ -n "${SIGN_ID:-}" ] && sign+=(--timestamp --options runtime)
find "$res" -type f \( -name '*.so' -o -name '*.dylib' \) -print0 | xargs -0 -n 50 -P 8 "${sign[@]}" 2>/dev/null
find "$res" -type f -perm +111 ! -name '*.so' ! -name '*.dylib' -print0 | while IFS= read -r -d '' f; do
  file -b "$f" | grep -q Mach-O && "${sign[@]}" --entitlements "$here/SongToolbox.entitlements" "$f" 2>/dev/null
  true
done
"${sign[@]}" --entitlements "$here/SongToolbox.entitlements" "$app"
codesign --verify --deep --strict "$app"

echo "Disk image"
mkdir -p "$build/dmg"
cp -R "$app" "$build/dmg/"
ln -s /Applications "$build/dmg/Applications"
dmg="$build/Song-Toolbox-$version-apple-silicon.dmg"
rm -f "$dmg"
hdiutil create -quiet -volname "Song Toolbox" -srcfolder "$build/dmg" -format ULMO "$dmg"
rm -rf "$build/dmg"
[ -n "${SIGN_ID:-}" ] && codesign --sign "$SIGN_ID" --timestamp "$dmg"
du -sh "$app" "$dmg"
