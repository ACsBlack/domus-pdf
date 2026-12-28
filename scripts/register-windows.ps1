param([switch]$OpenSettings)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$exe = Join-Path $root 'dist\Domus PDF-win32-x64\Domus PDF.exe'
if (-not (Test-Path -LiteralPath $exe -PathType Leaf)) {
    throw 'Executavel nao encontrado. Execute npm run package:windows primeiro.'
}
$exe = (Resolve-Path -LiteralPath $exe).Path
$command = '"' + $exe + '" "%1"'
$classes = 'HKCU:\Software\Classes'
$progId = Join-Path $classes 'DomusPDF.Document'
$application = Join-Path $classes 'Applications\Domus PDF.exe'
$context = Join-Path $classes 'SystemFileAssociations\.pdf\shell\DomusPDF.Open'
$capabilities = 'HKCU:\Software\DomusPDF\Capabilities'
$registered = 'HKCU:\Software\RegisteredApplications'
$shortcutPath = Join-Path ([Environment]::GetFolderPath('Programs')) 'Domus PDF.lnk'

foreach ($key in @($progId, $application, $context)) {
    if (Test-Path -LiteralPath $key) {
        $commandKey = Join-Path $key 'shell\open\command'
        if ($key -eq $context) { $commandKey = Join-Path $key 'command' }
        if (-not (Test-Path -LiteralPath $commandKey) -or (Get-Item -LiteralPath $commandKey).GetValue('') -ne $command) {
            throw "Ja existe um registro diferente em $key. Nenhuma alteracao foi feita."
        }
    }
}
if (Test-Path -LiteralPath $registered) {
    $current = (Get-Item -LiteralPath $registered).GetValue('Domus PDF')
    if ($null -ne $current -and $current -ne 'Software\DomusPDF\Capabilities') {
        throw 'Ja existe outro aplicativo registrado como Domus PDF. Nenhuma alteracao foi feita.'
    }
}
if (Test-Path -LiteralPath $capabilities) {
    $currentExe = (Get-Item -LiteralPath $capabilities).GetValue('ApplicationIcon')
    if ($currentExe -ne $exe) {
        throw 'Ja existe outra integracao Domus PDF neste perfil. Remova-a antes de continuar.'
    }
    $openWithPath = 'HKCU:\Software\Classes\.pdf\OpenWithProgids'
    if ((Test-Path -LiteralPath $openWithPath) -and
        ((Get-Item -LiteralPath $openWithPath).GetValueNames() -contains 'DomusPDF.Document') -and
        -not (Test-Path -LiteralPath $progId)) {
        throw 'Ja existe uma associacao Domus PDF sem registro correspondente. Nenhuma alteracao foi feita.'
    }
}
$shell = New-Object -ComObject WScript.Shell
if (Test-Path -LiteralPath $shortcutPath) {
    $existingShortcut = $shell.CreateShortcut($shortcutPath)
    if ($existingShortcut.TargetPath -ne $exe) {
        throw "Ja existe outro atalho em $shortcutPath. Nenhuma alteracao foi feita."
    }
}

function Set-DefaultValue([string]$key, [string]$value) {
    if (-not (Test-Path -LiteralPath $key)) { New-Item -Path $key -Force | Out-Null }
    Set-Item -LiteralPath $key -Value $value
}
function Set-StringValue([string]$key, [string]$name, [string]$value) {
    if (-not (Test-Path -LiteralPath $key)) { New-Item -Path $key -Force | Out-Null }
    New-ItemProperty -LiteralPath $key -Name $name -Value $value -PropertyType String -Force | Out-Null
}

Set-DefaultValue $progId 'Documento PDF - Domus PDF'
Set-DefaultValue (Join-Path $progId 'DefaultIcon') $exe
Set-DefaultValue (Join-Path $progId 'shell\open\command') $command
Set-StringValue $application 'FriendlyAppName' 'Domus PDF'
Set-StringValue (Join-Path $application 'SupportedTypes') '.pdf' ''
Set-DefaultValue (Join-Path $application 'shell\open\command') $command
Set-DefaultValue $context 'Abrir no Domus PDF'
Set-StringValue $context 'Icon' $exe
Set-DefaultValue (Join-Path $context 'command') $command
Set-StringValue $capabilities 'ApplicationName' 'Domus PDF'
Set-StringValue $capabilities 'ApplicationDescription' 'Visualizador e ferramentas de PDF local.'
Set-StringValue $capabilities 'ApplicationIcon' $exe
Set-StringValue (Join-Path $capabilities 'FileAssociations') '.pdf' 'DomusPDF.Document'
Set-StringValue $registered 'Domus PDF' 'Software\DomusPDF\Capabilities'
$openWith = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey('Software\Classes\.pdf\OpenWithProgids')
try {
    $openWith.SetValue('DomusPDF.Document', [byte[]]@(), [Microsoft.Win32.RegistryValueKind]::None)
} finally {
    $openWith.Dispose()
}
$shortcut = $shell.CreateShortcut($shortcutPath)
$shortcut.TargetPath = $exe
$shortcut.WorkingDirectory = Split-Path -Parent $exe
$shortcut.IconLocation = "$exe,0"
$shortcut.Description = 'Abrir Domus PDF'
$shortcut.Save()

if (-not ('Domus.ShellNotify' -as [type])) {
    Add-Type -Namespace Domus -Name ShellNotify -MemberDefinition @'
[System.Runtime.InteropServices.DllImport("shell32.dll")]
public static extern void SHChangeNotify(uint eventId, uint flags, System.IntPtr item1, System.IntPtr item2);
'@
}
[Domus.ShellNotify]::SHChangeNotify(0x08000000, 0, [IntPtr]::Zero, [IntPtr]::Zero)
Write-Host 'Domus PDF registrado para este usuario. O padrao de PDF nao foi alterado automaticamente.'
Write-Host 'No Windows 11, o comando de clique direito pode aparecer em "Mostrar mais opcoes".'
if ($OpenSettings) {
    Start-Process 'ms-settings:defaultapps'
    Write-Host 'Nas Configuracoes, escolha Domus PDF como aplicativo padrao para arquivos .pdf.'
}
