; 日常工坊 DailyKit 安装脚本（Inno Setup 6）
#define MyAppName "日常工坊 DailyKit"
#define MyAppVersion "1.0.0"
#define MyAppPublisher "DailyKit"
#define MyAppExeName "DailyKit.exe"
#define SrcDir "E:\日常工坊"

[Setup]
AppId={{B7C4E2A1-5F3D-4A88-9E62-1D4A7C0B9F30}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppVerName={#MyAppName} {#MyAppVersion}
AppPublisher={#MyAppPublisher}
DefaultDirName={localappdata}\DailyKit
DefaultGroupName={#MyAppName}
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog
OutputDir=C:\Users\Administrator\Documents\deepseek-harness\default-workspace\DailyKit\_dist
OutputBaseFilename=DailyKit-Setup-1.0.0
SetupIconFile=E:\日常工坊\launcher\app.ico
UninstallDisplayIcon={app}\{#MyAppExeName}
UninstallDisplayName={#MyAppName}
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
UsePreviousAppDir=yes
DirExistsWarning=no
CloseApplications=yes
RestartApplications=no
AllowNoIcons=yes
DisableWelcomePage=no
VersionInfoVersion=1.0.0.0
VersionInfoCompany={#MyAppPublisher}
VersionInfoDescription={#MyAppName} 安装程序
VersionInfoProductName={#MyAppName}
VersionInfoProductVersion=1.0.0

[Languages]
Name: "zh"; MessagesFile: "compiler:chinese.isl"

[Tasks]
Name: "desktopicon"; Description: "创建桌面快捷方式"; GroupDescription: "附加任务："; Flags: checkedonce

[Files]
Source: "{#SrcDir}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs; Excludes: "data\*,docs\*,__pycache__,_dist\_*,_build\*,*.log,*.tmp,core\personal_updates.py,Uninstall.exe,unins*.exe,unins*.dat,version.json"

[Icons]
Name: "{group}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"
Name: "{group}\卸载 {#MyAppName}"; Filename: "{uninstallexe}"
Name: "{autodesktop}\日常工坊"; Filename: "{app}\{#MyAppExeName}"; Tasks: desktopicon

[Run]
Filename: "{app}\{#MyAppExeName}"; Description: "立即启动 日常工坊"; Flags: nowait postinstall skipifsilent

[UninstallDelete]
Type: filesandordirs; Name: "{app}\_backup_*"
Type: filesandordirs; Name: "{app}\_dist"
Type: filesandordirs; Name: "{app}\__pycache__"
Type: files; Name: "{app}\*.log"
Type: files; Name: "{app}\version.json"

[Code]
{ 旧版（早期手写安装器）留下的东西，装新的时候顺手清掉 }
procedure CurStepChanged(CurStep: TSetupStep);
begin
  if CurStep = ssPostInstall then
  begin
    if FileExists(ExpandConstant('{app}\Uninstall.exe')) then
      DeleteFile(ExpandConstant('{app}\Uninstall.exe'));
    if RegKeyExists(HKCU, 'Software\DailyKit') then
      RegDeleteKeyIncludingSubkeys(HKCU, 'Software\DailyKit');
    if RegKeyExists(HKCU, 'Software\Microsoft\Windows\CurrentVersion\Uninstall\DailyKit') then
      RegDeleteKeyIncludingSubkeys(HKCU, 'Software\Microsoft\Windows\CurrentVersion\Uninstall\DailyKit');
  end;
end;

{ 卸载时问一句：数据留不留 }
function InitializeUninstall(): Boolean;
var
  R: Integer;
begin
  Result := True;
  if UninstallSilent then
    Exit;
  if DirExists(ExpandConstant('{app}\data')) then
  begin
    R := MsgBox('要保留 data 文件夹吗？' + #13#10 + #13#10 +
                '日历、便签、分级表、统计图、流程、工程、素材都在这里。' + #13#10 + #13#10 +
                '选「是」= 保留数据（以后重装还在）；选「否」= 连数据一起删掉。',
                mbConfirmation, MB_YESNO);
    if R = IDNO then
      DelTree(ExpandConstant('{app}\data'), True, True, True);
  end;
end;
