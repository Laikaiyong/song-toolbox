; Inno Setup. build.ps1 passes Version and Source.
[Setup]
AppId=SongToolbox
AppName=Song Toolbox
AppVersion={#Version}
AppPublisherURL=https://songtoolbox.vandycklai.com
DefaultDirName={localappdata}\Programs\Song Toolbox
DisableProgramGroupPage=yes
DisableDirPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0.17763
AppMutex=SongToolbox
Compression=lzma2/max
SolidCompression=yes
LZMANumBlockThreads=4
SetupIconFile=icon.ico
UninstallDisplayIcon={app}\icon.ico
LicenseFile=..\..\LICENSE
WizardStyle=modern
OutputDir=..\..\build\windows
OutputBaseFilename=Song-Toolbox-{#Version}-windows-setup

[Tasks]
Name: desktopicon; Description: "{cm:CreateDesktopIcon}"

; An older version's files must not mix with the new ones.
[InstallDelete]
Type: filesandordirs; Name: "{app}\python"
Type: filesandordirs; Name: "{app}\app"

[Files]
Source: "{#Source}\*"; DestDir: "{app}"; Flags: recursesubdirs ignoreversion

[Icons]
Name: "{autoprograms}\Song Toolbox"; Filename: "{app}\python\pythonw.exe"; Parameters: "-I ""{app}\app\launcher.pyw"""; IconFilename: "{app}\icon.ico"
Name: "{autodesktop}\Song Toolbox"; Filename: "{app}\python\pythonw.exe"; Parameters: "-I ""{app}\app\launcher.pyw"""; IconFilename: "{app}\icon.ico"; Tasks: desktopicon

[Run]
Filename: "{app}\python\pythonw.exe"; Parameters: "-I ""{app}\app\launcher.pyw"""; Description: "{cm:LaunchProgram,Song Toolbox}"; Flags: nowait postinstall skipifsilent

[UninstallDelete]
Type: filesandordirs; Name: "{app}"
Type: filesandordirs; Name: "{localappdata}\Song Toolbox"
