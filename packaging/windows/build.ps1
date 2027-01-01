# Builds the Windows installer. Needs uv, pnpm, Inno Setup 6 and the Visual Studio C++ tools. GitHub runs it, see .github/workflows/windows.yml.
$ErrorActionPreference = "Stop"
$PSNativeCommandUseErrorActionPreference = $true

$root = (Resolve-Path "$PSScriptRoot/../..").Path
$build = "$root/build/windows"
$app = "$build/app"
$version = (Select-String -Path "$root/engine/pyproject.toml" -Pattern '^version = "(.*)"').Matches[0].Groups[1].Value
if (Test-Path $app) { Remove-Item -Recurse -Force $app }
New-Item -ItemType Directory -Force "$app/bin", "$app/app/engine", "$app/app/web", "$app/licences" | Out-Null

Write-Output "Web page"
Push-Location "$root/web"; pnpm install --frozen-lockfile --silent; pnpm build; Pop-Location
Copy-Item -Recurse "$root/web/dist" "$app/app/web/dist"
Copy-Item -Recurse "$root/engine/song_toolbox" "$app/app/engine/song_toolbox"
Copy-Item "$PSScriptRoot/launcher.pyw", "$PSScriptRoot/words.json" "$app/app/"
Copy-Item "$PSScriptRoot/icon.ico" $app

Write-Output "Python and libraries"
uv python install 3.12 --install-dir "$build/python" --no-bin --quiet
Copy-Item -Recurse (Get-Item "$build/python/cpython-3.12.*-windows-x86_64-none" | Select-Object -First 1).FullName "$app/python"
Remove-Item -Force -ErrorAction SilentlyContinue "$app/python/Lib/EXTERNALLY-MANAGED"
Push-Location "$root/engine"; uv export --frozen --no-dev --no-emit-project --quiet -o "$build/requirements.txt"; Pop-Location
uv pip install --quiet --no-deps --python "$app/python/python.exe" -r "$build/requirements.txt"
uv pip install --quiet --python "$app/python/python.exe" --target "$build/ffmpeg" --upgrade "imageio-ffmpeg==0.8.2"
Copy-Item (Get-Item "$build/ffmpeg/imageio_ffmpeg/binaries/ffmpeg-win-x86_64-*.exe").FullName "$app/bin/ffmpeg.exe"
Set-Content -NoNewline -Path "$app/python/Lib/site-packages/song_toolbox.pth" -Value "../../../app/engine"

# PyTorch needs Microsoft's C++ files. Many computers have them, but not all.
$vs = & "${env:ProgramFiles(x86)}/Microsoft Visual Studio/Installer/vswhere.exe" -latest -products * -property installationPath
Copy-Item (Get-ChildItem "$vs/VC/Redist/MSVC/*/x64/Microsoft.VC*.CRT/*.dll", "$vs/VC/Redist/MSVC/*/x64/Microsoft.VC*.OpenMP/*.dll") "$app/python/" -Force

Write-Output "Trimming"
foreach ($path in "include", "tcl", "libs", "Lib/test", "Lib/idlelib", "Lib/tkinter", "Lib/turtledemo", "Lib/ensurepip", "Lib/site-packages/torch/include") {
  Remove-Item -Recurse -Force -ErrorAction SilentlyContinue "$app/python/$path"
}
Get-ChildItem $app -Recurse -File -Include *.lib, *.pdb, direct_url.json | Remove-Item -Force
& "$app/python/python.exe" -I -B -m compileall -q -j 0 --invalidation-mode unchecked-hash -s $app "$app/python/Lib" "$app/app/engine" | Out-Null

Write-Output "Licences"
Copy-Item "$root/LICENSE" "$app/licences/Song Toolbox.txt"
Copy-Item "$root/packaging/mac/THIRD-PARTY.md", "$root/packaging/licences/*.txt" "$app/licences/"
& "$app/bin/ffmpeg.exe" -hide_banner -L > "$app/licences/FFmpeg.txt"

Write-Output "Installer"
& "${env:ProgramFiles(x86)}/Inno Setup 6/ISCC.exe" /Qp "/DVersion=$version" "/DSource=$app" "$PSScriptRoot/installer.iss"
"{0:N0} MB installed" -f ((Get-ChildItem $app -Recurse -File | Measure-Object Length -Sum).Sum / 1MB)
Get-Item "$build/*.exe" | ForEach-Object { "{0} {1:N0} MB" -f $_.Name, ($_.Length / 1MB) }
