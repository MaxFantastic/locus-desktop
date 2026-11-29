#define MyAppName "Locus"
#define MyAppDisplayName "Locus — iPhone 虚拟定位控制台"
#define MyAppVersion "1.0.0"
#define MyAppPublisher "Locus"
#define MyAppExeName "locus-desktop.exe"
#define MySidecarExeName "locus-backend.exe"

[Setup]
AppId={{8F6A2D5C-4A27-4E9E-B1F8-3E8D2E1B9C7A}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppVerName={#MyAppName} {#MyAppVersion}
AppPublisher={#MyAppPublisher}
DefaultDirName={autopf}\{#MyAppName}
DefaultGroupName={#MyAppName}
AllowNoIcons=yes
DisableWelcomePage=no
DisableDirPage=no
DisableProgramGroupPage=no
DisableReadyPage=no
DisableFinishedPage=no
PrivilegesRequired=admin
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
SetupIconFile=..\src-tauri\icons\icon.ico
UninstallDisplayIcon={app}\{#MyAppExeName}
UninstallDisplayName={#MyAppDisplayName}
WizardStyle=modern
Compression=lzma2/normal
SolidCompression=yes
OutputDir=C:\Users\WIT_User\Desktop
OutputBaseFilename=Locus_Setup_{#MyAppVersion}_x64
CloseApplications=yes
CloseApplicationsFilter=*.exe
RestartApplications=no
VersionInfoVersion=1.0.0.0
VersionInfoProductName={#MyAppName}
VersionInfoDescription={#MyAppDisplayName} 全能安装包

[Languages]
Name: "chinesesimp"; MessagesFile: "compiler:Default.isl"

[Messages]
SetupAppTitle=Locus 安装
SetupWindowTitle=%1 安装向导
UninstallAppTitle=卸载
UninstallAppFullTitle=卸载 %1
InformationTitle=信息
ConfirmTitle=确认
ErrorTitle=错误

ExitSetupTitle=退出安装
ExitSetupMessage=安装尚未完成。如果现在退出，程序将不会被安装。%n%n您可以稍后再次运行安装程序以完成安装。%n%n确定要退出安装吗？

ButtonBack=< 上一步(&B)
ButtonNext=下一步(&N) >
ButtonInstall=安装(&I)
ButtonOK=确定
ButtonCancel=取消
ButtonYes=是(&Y)
ButtonNo=否(&N)
ButtonFinish=完成(&F)
ButtonBrowse=浏览(&B)...
ButtonWizardBrowse=浏览(&R)...
ButtonNewFolder=新建文件夹(&M)

ClickNext=点击“下一步”继续，或点击“取消”退出安装。
BrowseDialogTitle=浏览文件夹
BrowseDialogLabel=请在下方列表中选择一个文件夹，然后点击“确定”。
NewFolderName=新建文件夹

WelcomeLabel1=欢迎使用 [name] 安装向导
WelcomeLabel2=本程序将在您的计算机上安装 [name/ver]。%n%n安装包已内置 Apple USB 驱动、Bonjour 服务、运行库与防火墙放行配置，安装完成后即可直接使用。%n%n建议您在继续之前关闭其他正在运行的 Locus 窗口。

WizardSelectDir=选择目标位置
SelectDirDesc=您希望将 [name] 安装在何处？
SelectDirLabel3=安装程序将把 [name] 安装到以下文件夹中。
SelectDirBrowseLabel=若要继续，请点击“下一步”。如需选择其他位置，请点击“浏览”。
DiskSpaceGBLabel=至少需要 [gb] GB 可用磁盘空间。
DiskSpaceMBLabel=至少需要 [mb] MB 可用磁盘空间。
InvalidPath=您必须输入带盘符的完整路径，例如：%n%nC:\APP%n%n或如下格式的 UNC 路径：%n%n\\server\share
InvalidDrive=您选择的驱动器或 UNC 共享不存在或无法访问，请重新选择。
DiskSpaceWarningTitle=磁盘空间不足
DiskSpaceWarning=安装程序至少需要 %1 KB 可用空间，但所选驱动器当前仅剩 %2 KB 可用。%n%n是否仍要继续安装？
DirExistsTitle=文件夹已存在
DirExists=文件夹：%n%n%1%n%n已经存在。是否仍要安装到该文件夹？
DirDoesntExistTitle=文件夹不存在
DirDoesntExist=文件夹：%n%n%1%n%n尚不存在。是否立即创建该文件夹？

WizardSelectTasks=选择附加任务
SelectTasksDesc=要执行哪些附加任务？
SelectTasksLabel2=请选择在安装 [name] 时希望执行的附加任务和环境配置（建议保持默认勾选），然后点击“下一步”。

WizardSelectProgramGroup=选择开始菜单文件夹
SelectStartMenuFolderDesc=应在何处放置程序的快捷方式？
SelectStartMenuFolderLabel3=安装程序将在以下开始菜单文件夹中创建程序的快捷方式。
SelectStartMenuFolderBrowseLabel=若要继续，请点击“下一步”。如需选择其他文件夹，请点击“浏览”。
MustEnterGroupName=必须输入文件夹名称。
NoProgramGroupCheck2=不创建开始菜单文件夹(&D)

WizardReady=准备安装
ReadyLabel1=安装程序已准备好在您的计算机上安装 [name]。
ReadyLabel2a=点击“安装”开始安装；如需查看或修改设置，请点击“上一步”。
ReadyLabel2b=点击“安装”开始安装。
ReadyMemoDir=目标位置：
ReadyMemoGroup=开始菜单文件夹：
ReadyMemoTasks=附加任务：

WizardPreparing=准备安装
PreparingDesc=安装程序正在准备将 [name] 安装到您的计算机上。
ApplicationsFound=以下应用程序正在使用安装程序需要更新的文件，建议允许安装程序自动关闭这些程序。
CloseApplications=自动关闭这些应用程序(&A)
DontCloseApplications=不关闭应用程序(&D)

WizardInstalling=正在安装
InstallingLabel=正在您的计算机上安装 [name] 并自动配置运行环境，请稍候...

FinishedHeadingLabel=[name] 安装向导已完成
FinishedLabelNoIcons=安装程序已成功在您的计算机上安装了 [name]。
FinishedLabel=安装程序已成功在您的计算机上安装了 [name]。首次用数据线连接 iPhone 时，请在手机屏幕上点击“信任此电脑”。
ClickFinish=点击“完成”退出安装向导。

StatusClosingApplications=正在关闭应用程序...
StatusCreateDirs=正在创建目录...
StatusExtractFiles=正在解压缩文件...
StatusCreateIcons=正在创建快捷方式...
StatusCreateRegistryEntries=正在写入注册表项...
StatusSavingUninstall=正在保存卸载信息...
StatusRunProgram=正在完成安装与环境配置...
StatusRollback=正在回滚更改...

ConfirmUninstall=确定要彻底卸载 %1 及其所有组件吗？
UninstallStatusLabel=正在从您的计算机中移除 %1，请稍候...
UninstalledAll=%1 已成功从您的计算机上移除。
UninstalledMost=%1 卸载完成。%n%n部分文件未能自动移除，您可以手动删除它们。
WizardUninstalling=卸载进度
StatusUninstalling=正在卸载 %1...

[CustomMessages]
AdditionalIcons=附加快捷方式：
CreateDesktopIcon=创建桌面快捷方式(&D)
UninstallProgram=卸载 %1
LaunchProgram=立即运行 %1

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"
Name: "installdrivers"; Description: "安装 Apple USB 驱动与 Bonjour 无线发现服务（缺失时自动安装）"; GroupDescription: "环境与系统配置："
Name: "installruntimes"; Description: "补齐 Visual C++ 与 WebView2 运行时（缺失时自动安装）"; GroupDescription: "环境与系统配置："
Name: "firewallrule"; Description: "自动添加 Windows 防火墙放行规则（支持局域网 Wi-Fi 配对）"; GroupDescription: "环境与系统配置："

[Files]
Source: "..\src-tauri\target\x86_64-pc-windows-msvc\release\locus-desktop.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\src-tauri\binaries\locus-backend-x86_64-pc-windows-msvc.exe"; DestDir: "{app}"; DestName: "{#MySidecarExeName}"; Flags: ignoreversion
Source: "redist\AppleMobileDeviceSupport64.msi"; DestDir: "{tmp}"; Flags: deleteafterinstall; Tasks: installdrivers; Check: NeedsAppleMobileDeviceSupport
Source: "redist\Bonjour64.msi"; DestDir: "{tmp}"; Flags: deleteafterinstall; Tasks: installdrivers; Check: NeedsBonjour
Source: "redist\VC_redist.x64.exe"; DestDir: "{tmp}"; Flags: deleteafterinstall; Tasks: installruntimes; Check: NeedsVCppRedist
Source: "redist\MicrosoftEdgeWebview2Setup.exe"; DestDir: "{tmp}"; Flags: deleteafterinstall; Tasks: installruntimes; Check: NeedsWebView2

[Icons]
Name: "{group}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; Comment: "{#MyAppDisplayName}"
Name: "{group}\{cm:UninstallProgram,{#MyAppName}}"; Filename: "{uninstallexe}"
Name: "{autodesktop}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; Comment: "{#MyAppDisplayName}"; Tasks: desktopicon

[Run]
Filename: "{tmp}\VC_redist.x64.exe"; Parameters: "/install /quiet /norestart"; StatusMsg: "正在安装 Visual C++ 运行库..."; Flags: runhidden waituntilterminated; Tasks: installruntimes; Check: NeedsVCppRedist
Filename: "{tmp}\MicrosoftEdgeWebview2Setup.exe"; Parameters: "/silent /install"; StatusMsg: "正在安装 WebView2 运行时..."; Flags: runhidden waituntilterminated; Tasks: installruntimes; Check: NeedsWebView2
Filename: "msiexec.exe"; Parameters: "/i ""{tmp}\AppleMobileDeviceSupport64.msi"" /qn /norestart"; StatusMsg: "正在安装 Apple Mobile Device USB 驱动与支持服务..."; Flags: runhidden waituntilterminated; Tasks: installdrivers; Check: NeedsAppleMobileDeviceSupport
Filename: "cmd.exe"; Parameters: "/C sc config ""Apple Mobile Device Service"" start= auto & net start ""Apple Mobile Device Service"""; StatusMsg: "正在启动 Apple Mobile Device 服务..."; Flags: runhidden waituntilterminated; Tasks: installdrivers
Filename: "msiexec.exe"; Parameters: "/i ""{tmp}\Bonjour64.msi"" /qn /norestart"; StatusMsg: "正在安装 Apple Bonjour 局域网发现服务..."; Flags: runhidden waituntilterminated; Tasks: installdrivers; Check: NeedsBonjour
Filename: "cmd.exe"; Parameters: "/C sc config ""Bonjour Service"" start= auto & net start ""Bonjour Service"""; StatusMsg: "正在启动 Bonjour 服务..."; Flags: runhidden waituntilterminated; Tasks: installdrivers
Filename: "cmd.exe"; Parameters: "/C netsh advfirewall firewall delete rule name=""Locus Backend"" & netsh advfirewall firewall add rule name=""Locus Backend"" dir=in action=allow program=""{app}\{#MySidecarExeName}"" enable=yes profile=private,domain"; StatusMsg: "正在配置 Windows 防火墙放行规则..."; Flags: runhidden waituntilterminated; Tasks: firewallrule
Filename: "{app}\{#MyAppExeName}"; Description: "{cm:LaunchProgram,{#MyAppName}}"; Flags: nowait postinstall skipifsilent runasoriginaluser

[UninstallRun]
Filename: "netsh.exe"; Parameters: "advfirewall firewall delete rule name=""Locus Backend"""; Flags: runhidden; RunOnceId: "RemoveFirewallRule"

[Code]
function NeedsAppleMobileDeviceSupport(): Boolean;
begin
  Result := not RegKeyExists(HKLM, 'SYSTEM\CurrentControlSet\Services\Apple Mobile Device Service');
end;

function NeedsBonjour(): Boolean;
begin
  Result := not RegKeyExists(HKLM, 'SYSTEM\CurrentControlSet\Services\Bonjour Service');
end;

function NeedsVCppRedist(): Boolean;
var
  Installed, Minor: Cardinal;
begin
  Result := True;
  if RegQueryDWordValue(HKLM, 'SOFTWARE\Microsoft\VisualStudio\14.0\VC\Runtimes\x64', 'Installed', Installed) and (Installed = 1) then
  begin
    if RegQueryDWordValue(HKLM, 'SOFTWARE\Microsoft\VisualStudio\14.0\VC\Runtimes\x64', 'Minor', Minor) and (Minor >= 30) then
      Result := False;
  end;
end;

function NeedsWebView2(): Boolean;
var
  Version: String;
begin
  Result := True;
  if RegQueryStringValue(HKLM, 'SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}', 'pv', Version) then
  begin
    if (Version <> '') and (Version <> '0.0.0.0') then
    begin
      Result := False;
      Exit;
    end;
  end;
  if RegQueryStringValue(HKCU, 'SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}', 'pv', Version) then
  begin
    if (Version <> '') and (Version <> '0.0.0.0') then
      Result := False;
  end;
end;

procedure StopRunningLocus();
var
  ResultCode: Integer;
begin
  Exec('taskkill.exe', '/F /T /IM {#MyAppExeName}', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
  Exec('taskkill.exe', '/F /T /IM {#MySidecarExeName}', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
begin
  StopRunningLocus();
  Result := '';
end;

function InitializeUninstall(): Boolean;
begin
  StopRunningLocus();
  Result := True;
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
var
  UserDataDir: String;
begin
  if CurUninstallStep = usPostUninstall then
  begin
    UserDataDir := ExpandConstant('{userappdata}\LocusDesktop');
    if (not UninstallSilent) and DirExists(UserDataDir) then
    begin
      if MsgBox('是否同时删除保存的路线库和收藏坐标数据？' + #13#10 + '(' + UserDataDir + ')', mbConfirmation, MB_YESNO or MB_DEFBUTTON2) = IDYES then
      begin
        DelTree(UserDataDir, True, True, True);
      end;
    end;
  end;
end;
