[Setup]
; ============ 应用基本信息 ============
; AppId 沿用 v1.x，升级时安装程序能识别旧版本并提示卸载
AppId={{A1B2C3D4-E5F6-7890-1234-567890ABCDEF}
AppName=WeixinMP Tools
AppVersion=2.0.0
AppVerName=WeixinMP Tools v2.0
AppPublisher=SoraKaGe_MeiOu
AppPublisherURL=https://github.com/SorakageMeiou
AppSupportURL=https://github.com/SorakageMeiou/WeixinMPTools/issues
AppUpdatesURL=https://github.com/SorakageMeiou/WeixinMPTools/releases
AppCopyright=Copyright (c) 2025 SoraKaGe_MeiOu. All rights reserved.

; ============ 安装目录 ============
; 与 Tauri NSIS 版的默认位置保持一致，应用内「检查更新」覆盖的正是这个目录里的同一个 exe
DefaultDirName={localappdata}\WeixinMP Tools
DefaultGroupName=WeixinMP Tools
AllowNoIcons=yes
DisableProgramGroupPage=no
DisableDirPage=no

; ============ 输出 ============
OutputDir=..\release
OutputBaseFilename=WeixinMPTools_Setup_v2.0
SetupIconFile=assets\icon.ico
UninstallDisplayIcon={app}\weixin-mp-tools.exe
UninstallDisplayName=WeixinMP Tools

; ============ 压缩 ============
Compression=lzma2/ultra64
SolidCompression=yes
LZMAUseSeparateProcess=yes
LZMANumBlockThreads=4

; ============ 界面 ============
WizardStyle=modern
WizardSizePercent=110,120
WizardImageFile=assets\WizardImage.bmp
WizardSmallImageFile=assets\WizardSmallImage.bmp
SetupLogging=yes

; ============ 权限 ============
; 仅按当前用户安装（免 UAC）：应用内自动更新写回安装目录时才不需要管理员权限
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=commandline

; ============ 平台 ============
MinVersion=10.0
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
ShowLanguageDialog=no

; ============ 程序自身属性 ============
VersionInfoVersion=2.0.0.0
VersionInfoCompany=SoraKaGe_MeiOu
VersionInfoDescription=WeixinMP Tools v2.0 安装程序
VersionInfoProductName=WeixinMP Tools
VersionInfoProductVersion=2.0.0.0
VersionInfoCopyright=Copyright (c) 2025 SoraKaGe_MeiOu

[Languages]
Name: "chinesesimplified"; MessagesFile: "compiler:Languages\ChineseSimplified.isl"

[Messages]
chinesesimplified.BeveledLabel=WeixinMP Tools - 让公众号运营更高效

[CustomMessages]
chinesesimplified.MyDescription=一款功能强大的公众号运营辅助工具
chinesesimplified.AdditionalIcons=附加图标选项：
chinesesimplified.CreateDesktopIcon=创建桌面快捷方式 (&D)
chinesesimplified.CreateQuickLaunchIcon=创建快速启动栏快捷方式 (&Q)
chinesesimplified.LaunchProgram=启动 WeixinMP Tools (&L)

[Types]
Name: "full"; Description: "完全安装"
Name: "compact"; Description: "精简安装"
Name: "custom"; Description: "自定义安装"; Flags: iscustom

[Components]
Name: "main"; Description: "主程序文件"; Types: full compact custom; Flags: fixed
Name: "docs"; Description: "说明文档与示例配置"; Types: full

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"; Components: main
Name: "quicklaunchicon"; Description: "{cm:CreateQuickLaunchIcon}"; GroupDescription: "{cm:AdditionalIcons}"; Components: main; Flags: unchecked
Name: "autostart"; Description: "开机自动启动"; GroupDescription: "其他任务:"; Flags: unchecked

[Files]
; 主程序：文件名与 Tauri NSIS 版保持一致（weixin-mp-tools.exe），保证应用内更新能覆盖同一个文件
Source: "..\release\WeixinMP Tools 2.0.exe"; DestDir: "{app}"; DestName: "weixin-mp-tools.exe"; Flags: ignoreversion; Components: main

; 图标
Source: "assets\icon.ico"; DestDir: "{app}"; Flags: ignoreversion; Components: main

; 文档与示例
Source: "..\README.md"; DestDir: "{app}"; DestName: "README.md"; Flags: ignoreversion; Components: docs
Source: "..\manifest.example.json"; DestDir: "{app}"; Flags: ignoreversion; Components: docs

[Icons]
; 开始菜单
Name: "{group}\WeixinMP Tools"; Filename: "{app}\weixin-mp-tools.exe"; IconFilename: "{app}\icon.ico"; Comment: "公众号运营辅助工具"
Name: "{group}\使用说明"; Filename: "{app}\README.md"; Components: docs
Name: "{group}\{cm:UninstallProgram,WeixinMP Tools}"; Filename: "{uninstallexe}"

; 桌面
Name: "{autodesktop}\WeixinMP Tools"; Filename: "{app}\weixin-mp-tools.exe"; Tasks: desktopicon; IconFilename: "{app}\icon.ico"

; 快速启动
Name: "{userappdata}\Microsoft\Internet Explorer\Quick Launch\WeixinMP Tools"; Filename: "{app}\weixin-mp-tools.exe"; Tasks: quicklaunchicon; IconFilename: "{app}\icon.ico"

; 开机启动
Name: "{userstartup}\WeixinMP Tools"; Filename: "{app}\weixin-mp-tools.exe"; Tasks: autostart

[Registry]
; 应用信息
Root: HKA; Subkey: "Software\SoraKaGe_MeiOu\WeixinMP Tools"; ValueType: string; ValueName: "InstallPath"; ValueData: "{app}"; Flags: uninsdeletekey
Root: HKA; Subkey: "Software\SoraKaGe_MeiOu\WeixinMP Tools"; ValueType: string; ValueName: "Version"; ValueData: "2.0.0"; Flags: uninsdeletekey

; 告诉 Tauri NSIS 更新器「程序装在哪里」，自动更新才会覆盖本目录而不是另装一份
Root: HKCU; Subkey: "Software\weixinmptools\WeixinMP Tools"; ValueType: string; ValueName: ""; ValueData: "{app}"; Flags: uninsdeletekey

[Run]
Filename: "{app}\weixin-mp-tools.exe"; Description: "{cm:LaunchProgram}"; Flags: nowait postinstall skipifsilent unchecked
Filename: "https://github.com/SorakageMeiou/WeixinMPTools"; Description: "访问项目主页"; Flags: shellexec postinstall skipifsilent unchecked

[UninstallDelete]
Type: files; Name: "{app}\*.log"
Type: filesandordirs; Name: "{app}\Temp"

[Code]
const
  WebView2Guid = '{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}';
  WebView2DownloadUrl = 'https://go.microsoft.com/fwlink/p/?LinkId=2124703';

// 通用：按进程名判断是否在运行
function IsProcessRunning(const ExeName: String): Boolean;
var
  ResultCode: Integer;
  TmpFile: String;
  Lines: TArrayOfString;
  I: Integer;
begin
  Result := False;
  TmpFile := ExpandConstant('{tmp}\proc_list.txt');
  DeleteFile(TmpFile);
  Exec(ExpandConstant('{cmd}'), '/c tasklist /nh /fo csv > "' + TmpFile + '"', '',
       SW_HIDE, ewWaitUntilTerminated, ResultCode);
  if LoadStringsFromFile(TmpFile, Lines) then
  begin
    for I := 0 to GetArrayLength(Lines) - 1 do
    begin
      if Pos(Lowercase(ExeName), Lowercase(Lines[I])) > 0 then
        Result := True;
    end;
  end;
  DeleteFile(TmpFile);
end;

// 是否正在运行（v2 版与 v1.x 版进程名都覆盖）
function IsAppRunning(): Boolean;
begin
  Result := IsProcessRunning('weixin-mp-tools.exe') or IsProcessRunning('WeixinMPTools.exe');
end;

// 终止正在运行的进程
function TerminateApp(): Boolean;
var
  ResultCode: Integer;
begin
  Result := True;
  if not IsAppRunning() then
    Exit;

  if MsgBox('检测到 WeixinMP Tools 正在运行，需要关闭后才能继续安装。' + #13#10 +
            '是否立即关闭？', mbConfirmation, MB_YESNO) = IDYES then
  begin
    Exec('taskkill.exe', '/f /im "weixin-mp-tools.exe"', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
    Exec('taskkill.exe', '/f /im "WeixinMPTools.exe"', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
    Sleep(1200);
    if IsAppRunning() then
    begin
      MsgBox('无法关闭正在运行的程序，请手动关闭后重试安装。', mbError, MB_OK);
      Result := False;
    end;
  end
  else
  begin
    MsgBox('请手动关闭 WeixinMP Tools 后重试安装。', mbError, MB_OK);
    Result := False;
  end;
end;

// 取旧版本卸载命令（沿用 v1.x 的 AppId）
function GetUninstallString(): String;
var
  sUnInstPath: String;
  sUnInstallString: String;
begin
  Result := '';
  sUnInstPath := 'Software\Microsoft\Windows\CurrentVersion\Uninstall\' +
                 ExpandConstant('{#SetupSetting("AppId")}') + '_is1';
  sUnInstallString := '';
  if not RegQueryStringValue(HKLM, sUnInstPath, 'UninstallString', sUnInstallString) then
    RegQueryStringValue(HKCU, sUnInstPath, 'UninstallString', sUnInstallString);
  Result := sUnInstallString;
end;

// 卸载旧版本，返回 0=没有旧版 1=已处理 -1=用户取消
function UnInstallOldVersion(): Integer;
var
  sUnInstallString: String;
  ResultCode: Integer;
begin
  Result := 0;
  sUnInstallString := GetUninstallString();
  if sUnInstallString <> '' then
  begin
    sUnInstallString := RemoveQuotes(sUnInstallString);
    if MsgBox('检测到已安装的旧版本 WeixinMP Tools，是否卸载旧版本？' + #13#10 +
              '推荐卸载旧版本以避免冲突。', mbConfirmation, MB_YESNO) = IDYES then
    begin
      if Exec(sUnInstallString, '/SILENT', '', SW_HIDE, ewWaitUntilTerminated, ResultCode) then
      begin
        Result := 1;
        MsgBox('旧版本卸载完成，将继续安装新版本。', mbInformation, MB_OK);
      end
      else
      begin
        if MsgBox('卸载旧版本失败，是否继续安装新版本？' + #13#10 +
                  '注意：这可能导致程序冲突。', mbConfirmation, MB_YESNO) = IDYES then
          Result := 1
        else
          Result := -1;
      end;
    end
    else
    begin
      if MsgBox('您选择不卸载旧版本，这可能导致程序冲突。' + #13#10 +
                '是否继续安装？', mbConfirmation, MB_YESNO) = IDYES then
        Result := 1
      else
        Result := -1;
    end;
  end;
end;

// WebView2 运行时检测（Tauri 界面依赖它）
function IsWebView2Installed(): Boolean;
var
  pv: String;
begin
  Result := False;
  if RegQueryStringValue(HKLM, 'SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\' + WebView2Guid, 'pv', pv) and (pv <> '') and (pv <> '0.0.0.0') then
    Result := True
  else if RegQueryStringValue(HKLM, 'SOFTWARE\Microsoft\EdgeUpdate\Clients\' + WebView2Guid, 'pv', pv) and (pv <> '') and (pv <> '0.0.0.0') then
    Result := True
  else if RegQueryStringValue(HKCU, 'SOFTWARE\Microsoft\EdgeUpdate\Clients\' + WebView2Guid, 'pv', pv) and (pv <> '') and (pv <> '0.0.0.0') then
    Result := True;
end;

// 初始化安装
function InitializeSetup(): Boolean;
var
  UninstallResult: Integer;
begin
  Result := True;

  if not TerminateApp() then
  begin
    Result := False;
    Exit;
  end;

  if not IsWebView2Installed() then
  begin
    if MsgBox('当前系统缺少 Microsoft Edge WebView2 运行时，程序界面无法启动。' + #13#10 +
              '是否现在打开官方下载页面？' + #13#10 + #13#10 +
              '（安装后重新运行本安装程序即可）', mbConfirmation, MB_YESNO) = IDYES then
      ShellExec('open', WebView2DownloadUrl, '', '', SW_SHOWNORMAL, ewNoWait, UninstallResult);
    MsgBox('请先安装 WebView2 运行时再继续。', mbInformation, MB_OK);
    Result := False;
    Exit;
  end;

  UninstallResult := UnInstallOldVersion();
  if UninstallResult = -1 then
    Result := False;
end;

procedure InitializeWizard;
begin
  WizardForm.WelcomeLabel2.Caption :=
    '即将安装 WeixinMP Tools v2.0。' + #13#10 + #13#10 +
    '一款功能强大的公众号运营辅助工具：图片压缩、拼接、切图、封面提取、死链检测、AI 抠图等。';
end;

function NextButtonClick(CurPageID: Integer): Boolean;
var
  InstallPath: string;
begin
  Result := True;
  if CurPageID = wpSelectDir then
  begin
    InstallPath := WizardForm.DirEdit.Text;
    if InstallPath = '' then
    begin
      MsgBox('请选择安装路径。', mbError, MB_OK);
      Result := False;
    end;
  end;
end;

procedure CurStepChanged(CurStep: TSetupStep);
begin
  if CurStep = ssPostInstall then
  begin
    // 预留：安装完成后的自定义操作
  end;
end;

// 卸载：关闭进程；可选清理配置与已下载模块
function InitializeUninstall(): Boolean;
var
  ResultCode: Integer;
  CfgDir: String;
begin
  if IsAppRunning() then
  begin
    Exec('taskkill.exe', '/f /im "weixin-mp-tools.exe"', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
    Exec('taskkill.exe', '/f /im "WeixinMPTools.exe"', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
    Sleep(1000);
  end;

  if not UninstallSilent() then
  begin
    CfgDir := ExpandConstant('{userappdata}\com.weixinmptools.pro');
    if DirExists(CfgDir) then
    begin
      if MsgBox('是否同时删除配置、缓存与已下载的可选模块？' + #13#10 +
                CfgDir + #13#10 + #13#10 +
                '（选择「否」则保留，便于以后重装继续使用）', mbConfirmation, MB_YESNO) = IDYES then
      begin
        DelTree(CfgDir, True, True, True);
      end;
    end;
  end;

  Result := True;
end;
