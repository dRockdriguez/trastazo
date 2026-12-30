; El instalador de Windows. Uso, desde la raíz del repositorio:
; iscc /DVersion=0.1.0 /DWebView2Setup=<MicrosoftEdgeWebview2Setup.exe> /O<carpeta> /F<nombre> desktop\installer\Trastazo.iss

#ifndef Version
  #error Falta /DVersion
#endif
#ifndef WebView2Setup
  #error Falta /DWebView2Setup
#endif

[Setup]
; No se cambia nunca: así una versión nueva sustituye a la anterior.
AppId={{8C0B7E53-5D0B-4B0E-9C39-2F6C6E0B7A41}
AppName=Trastazo
AppVersion={#Version}
AppVerName=Trastazo {#Version}
AppPublisher=Trastazo
AppPublisherURL=https://github.com/dRockdriguez/trastazo
VersionInfoVersion={#Version}
DefaultDirName={autopf}\Trastazo
DisableProgramGroupPage=yes
UninstallDisplayIcon={app}\Trastazo.exe
; Para el usuario actual, sin pedir permisos de administrador.
PrivilegesRequired=lowest
MinVersion=10.0
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
SourceDir=..\..
WizardStyle=modern
SolidCompression=yes

[Languages]
Name: "es"; MessagesFile: "compiler:Languages\Spanish.isl"

[Files]
Source: "desktop\build\Trastazo_artefacts\Release\Trastazo.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#WebView2Setup}"; DestName: "WebView2Setup.exe"; DestDir: "{tmp}"; Flags: deleteafterinstall; Check: NeedsWebView2

[Icons]
Name: "{autoprograms}\Trastazo"; Filename: "{app}\Trastazo.exe"

[Run]
Filename: "{app}\Trastazo.exe"; Description: "{cm:LaunchProgram,Trastazo}"; Flags: nowait postinstall skipifsilent

[UninstallDelete]
; Solo los datos de la ventana web y el vídeo sin guardar. Los ajustes se conservan, como en Mac.
Type: filesandordirs; Name: "{localappdata}\trastazo\WebView2"
Type: filesandordirs; Name: "{localappdata}\trastazo\video"
Type: dirifempty; Name: "{localappdata}\trastazo"

[Code]
const
  WebView2Key = 'Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}';

function HasWebView2In(RootKey: Integer; Key: String): Boolean;
var
  Installed: String;
begin
  Result := RegQueryStringValue(RootKey, Key, 'pv', Installed) and (Installed <> '') and (Installed <> '0.0.0.0');
end;

function NeedsWebView2: Boolean;
begin
  Result := not (HasWebView2In(HKLM, 'SOFTWARE\WOW6432Node\' + WebView2Key) or HasWebView2In(HKCU, 'Software\' + WebView2Key));
end;

{ Es un programa pequeño de Microsoft que descarga el resto. }
procedure CurStepChanged(CurStep: TSetupStep);
var
  ExitCode: Integer;
begin
  if (CurStep = ssPostInstall) and NeedsWebView2 then
  begin
    WizardForm.StatusLabel.Caption := 'Descargando WebView2 de Microsoft...';
    if not Exec(ExpandConstant('{tmp}\WebView2Setup.exe'), '/silent /install', '', SW_HIDE, ewWaitUntilTerminated, ExitCode) or NeedsWebView2 then
      SuppressibleMsgBox('No se ha podido descargar WebView2, y Trastazo lo necesita para abrirse. Comprueba la conexión a internet y vuelve a ejecutar este instalador.', mbError, MB_OK, IDOK);
  end;
end;
