#ifndef AppVersion
  #define AppVersion "0.1.0"
#endif

[Setup]
AppId=AgentIAOBS.Plugin
AppName=Agent IA OBS
AppVersion={#AppVersion}
AppPublisher=Agent IA OBS
DefaultDirName={autopf}\Agent IA OBS
DefaultGroupName=Agent IA OBS
DisableProgramGroupPage=yes
PrivilegesRequired=admin
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
OutputDir=..\release
OutputBaseFilename=Agent-IA-OBS-{#AppVersion}-Windows-x64-Setup
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
InfoAfterFile=after-install.txt
UninstallDisplayName=Agent IA OBS

[Files]
Source: "payload\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

Source: "agent-ia-obs.dll"; DestDir: "{commonappdata}\obs-studio\plugins\agent-ia-obs\bin\64bit"; Flags: ignoreversion
Source: "..\native\en-US.ini"; DestDir: "{commonappdata}\obs-studio\plugins\agent-ia-obs\data\locale"; Flags: ignoreversion
Source: "..\native\es-ES.ini"; DestDir: "{commonappdata}\obs-studio\plugins\agent-ia-obs\data\locale"; Flags: ignoreversion

[Registry]
Root: HKLM; Subkey: "Software\AgentIAOBS"; ValueType: string; ValueName: "InstallDir"; ValueData: "{app}"; Flags: uninsdeletekey

[Icons]
Name: "{group}\Agent IA OBS (Consola Web)"; Filename: "{app}\start-windows.cmd"; WorkingDir: "{app}"
Name: "{group}\Guia y configuracion MCP"; Filename: "{app}\README.md"
