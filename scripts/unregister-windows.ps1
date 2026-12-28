$ErrorActionPreference = 'Stop'
$classes = 'HKCU:\Software\Classes'
$progId = Join-Path $classes 'DomusPDF.Document'
$application = Join-Path $classes 'Applications\Domus PDF.exe'
$context = Join-Path $classes 'SystemFileAssociations\.pdf\shell\DomusPDF.Open'
$capabilities = 'HKCU:\Software\DomusPDF\Capabilities'
$registered = 'HKCU:\Software\RegisteredApplications'
$choice = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\FileExts\.pdf\UserChoice'
if (Test-Path -LiteralPath $choice) {
    $current = (Get-Item -LiteralPath $choice).GetValue('ProgId')
    if ($current -in @('DomusPDF.Document', 'Applications\Domus PDF.exe')) {
        throw 'Escolha outro aplicativo padrao para PDF nas Configuracoes do Windows antes de remover a integracao.'
    }
}
if (-not (Test-Path -LiteralPath $capabilities)) {
    throw 'A integracao Domus PDF nao foi encontrada neste perfil.'
}
$exe = (Get-Item -LiteralPath $capabilities).GetValue('ApplicationIcon')
if ([string]::IsNullOrWhiteSpace($exe)) { throw 'Nao foi possivel identificar o executavel registrado.' }
$command = '"' + $exe + '" "%1"'
foreach ($key in @($progId, $application, $context)) {
    if (Test-Path -LiteralPath $key) {
        $commandKey = Join-Path $key 'shell\open\command'
        if ($key -eq $context) { $commandKey = Join-Path $key 'command' }
        if (-not (Test-Path -LiteralPath $commandKey) -or (Get-Item -LiteralPath $commandKey).GetValue('') -ne $command) {
            throw "O registro em $key nao corresponde ao Domus instalado. Nenhuma alteracao foi feita."
        }
    }
}
if (Test-Path -LiteralPath $registered) {
    $current = (Get-Item -LiteralPath $registered).GetValue('Domus PDF')
    if ($null -ne $current -and $current -ne 'Software\DomusPDF\Capabilities') {
        throw 'O nome Domus PDF pertence a outro registro. Nenhuma alteracao foi feita.'
    }
}
$shortcutPath = Join-Path ([Environment]::GetFolderPath('Programs')) 'Domus PDF.lnk'
if (Test-Path -LiteralPath $shortcutPath) {
    $shortcut = (New-Object -ComObject WScript.Shell).CreateShortcut($shortcutPath)
    if ($shortcut.TargetPath -ne $exe) { throw 'O atalho Domus PDF pertence a outro aplicativo. Nenhuma alteracao foi feita.' }
}

foreach ($key in @($progId, $application, $context, $capabilities)) {
    if (Test-Path -LiteralPath $key) { Remove-Item -LiteralPath $key -Recurse -Force }
}
if (Test-Path -LiteralPath $registered) {
    $item = Get-Item -LiteralPath $registered
    if ($item.GetValue('Domus PDF') -eq 'Software\DomusPDF\Capabilities') {
        Remove-ItemProperty -LiteralPath $registered -Name 'Domus PDF'
    }
}
$openWith = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('Software\Classes\.pdf\OpenWithProgids', $true)
if ($null -ne $openWith) {
    try { $openWith.DeleteValue('DomusPDF.Document', $false) } finally { $openWith.Dispose() }
}
if (Test-Path -LiteralPath $shortcutPath) { Remove-Item -LiteralPath $shortcutPath -Force }
if (-not ('Domus.ShellNotify' -as [type])) {
    Add-Type -Namespace Domus -Name ShellNotify -MemberDefinition @'
[System.Runtime.InteropServices.DllImport("shell32.dll")]
public static extern void SHChangeNotify(uint eventId, uint flags, System.IntPtr item1, System.IntPtr item2);
'@
}
[Domus.ShellNotify]::SHChangeNotify(0x08000000, 0, [IntPtr]::Zero, [IntPtr]::Zero)
Write-Host 'Integracao Domus PDF removida deste usuario. Os arquivos do aplicativo foram preservados.'
