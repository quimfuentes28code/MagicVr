# Auditoria del PC para el proyecto VTuber "Herrero chibi" (Invoka AR)
# SOLO LEE informacion. No instala, no borra y no cambia nada.
# Uso (desde la carpeta donde este el script):
#   powershell -ExecutionPolicy Bypass -File .\auditoria.ps1
# Genera auditoria_vtuber.txt en la misma carpeta. Pega su contenido en el chat.

$ErrorActionPreference = 'SilentlyContinue'
$salida = Join-Path $PSScriptRoot 'auditoria_vtuber.txt'
$lineas = New-Object System.Collections.Generic.List[string]
function S($t) { $lineas.Add(''); $lineas.Add("==== $t ====") }
function L($t) { $lineas.Add([string]$t) }

L "Auditoria VTuber - $(Get-Date -Format 'yyyy-MM-dd HH:mm')"

S 'WINDOWS'
$os = Get-CimInstance Win32_OperatingSystem
L "$($os.Caption) | version $($os.Version) | build $($os.BuildNumber) | $($os.OSArchitecture)"
$dv = Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion'
L "DisplayVersion: $($dv.DisplayVersion)  UBR: $($dv.UBR)"
L "Plan de energia: $(powercfg /getactivescheme)"
$hags = (Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control\GraphicsDrivers').HwSchMode
L "Programacion GPU por hardware (HAGS, 2=activada 1=desactivada): $hags"

S 'CPU'
Get-CimInstance Win32_Processor | ForEach-Object { L "$($_.Name) | nucleos $($_.NumberOfCores) | hilos $($_.NumberOfLogicalProcessors) | max $($_.MaxClockSpeed) MHz" }

S 'MEMORIA RAM (modulo por modulo)'
$tot = 0
Get-CimInstance Win32_PhysicalMemory | ForEach-Object {
  $gb = [math]::Round($_.Capacity / 1GB); $tot += $gb
  L "$($_.DeviceLocator) / $($_.BankLabel): $gb GB | nominal $($_.Speed) MHz | configurada $($_.ConfiguredClockSpeed) MHz | $($_.Manufacturer) $("$($_.PartNumber)".Trim())"
}
L "TOTAL: $tot GB"

S 'GPU'
Get-CimInstance Win32_VideoController | ForEach-Object {
  L "$($_.Name) | driver $($_.DriverVersion) ($($_.DriverDate)) | $($_.CurrentHorizontalResolution)x$($_.CurrentVerticalResolution) @ $($_.CurrentRefreshRate) Hz"
}
$smi = Get-Command nvidia-smi -ErrorAction SilentlyContinue
if ($smi) { L (nvidia-smi --query-gpu=name,driver_version,memory.total,pcie.link.gen.max,pcie.link.width.max --format=csv,noheader) }
else { L 'nvidia-smi no encontrado' }

S 'MONITORES'
Get-CimInstance -Namespace root\wmi -ClassName WmiMonitorID | ForEach-Object {
  L (($_.UserFriendlyName | Where-Object { $_ -ne 0 } | ForEach-Object { [char]$_ }) -join '')
}

S 'DISCOS'
Get-PhysicalDisk | ForEach-Object { L "$($_.FriendlyName) | $($_.MediaType) | $($_.BusType) | $([math]::Round($_.Size/1GB)) GB" }
Get-Volume | Where-Object { $_.DriveLetter } | ForEach-Object {
  L "$($_.DriveLetter): $($_.FileSystemLabel) | libre $([math]::Round($_.SizeRemaining/1GB)) GB de $([math]::Round($_.Size/1GB)) GB | $($_.FileSystem)"
}

S 'CAMARAS'
Get-PnpDevice -PresentOnly | Where-Object { $_.Class -in @('Camera','Image') } | ForEach-Object { L "$($_.FriendlyName) | $($_.Status)" }

S 'AUDIO (microfonos y salidas)'
Get-PnpDevice -PresentOnly -Class AudioEndpoint | ForEach-Object { L "$($_.FriendlyName) | $($_.Status)" }

S 'OTROS DISPOSITIVOS DE TRACKING (Leap/Ultraleap, Stream Deck, etc.)'
Get-PnpDevice -PresentOnly | Where-Object { $_.FriendlyName -match 'Leap|Ultraleap|Stream Deck|Elgato|Kinect|Tobii|Vive|Quest|Oculus|SlimeVR' } | ForEach-Object { L "$($_.FriendlyName) | $($_.Class)" }

S 'PROGRAMAS RELEVANTES INSTALADOS'
$claves = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*',
          'HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*',
          'HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*'
$patron = 'Blender|VRoid|Warudo|VSeeFace|VTube|OBS|DaVinci|Resolve|Audacity|Steam|VB-Audio|Voicemeeter|NVIDIA|Python|Git |Git$|Ultraleap|Leap|iFacialMocap|Spout|XR Animator|Unity|Visual C\+\+|\.NET|Elgato|Stream Deck|Krita|GIMP|Substance|Rokoko|Mixamo'
Get-ItemProperty $claves | Where-Object { $_.DisplayName -match $patron } |
  Sort-Object DisplayName -Unique | ForEach-Object { L "$($_.DisplayName) | $($_.DisplayVersion) | $($_.InstallLocation)" }

S 'JUEGOS/APPS DE STEAM (busca Warudo)'
$steam = (Get-ItemProperty 'HKCU:\SOFTWARE\Valve\Steam').SteamPath
if ($steam) {
  L "Steam en: $steam"
  $libs = @("$steam/steamapps")
  $vdf = "$steam/steamapps/libraryfolders.vdf"
  if (Test-Path $vdf) { Select-String -Path $vdf -Pattern '"path"\s+"(.+)"' | ForEach-Object { $libs += ($_.Matches[0].Groups[1].Value -replace '\\\\','\') + '\steamapps' } }
  foreach ($l in ($libs | Select-Object -Unique)) { Get-ChildItem "$l\common" -Directory | Where-Object { $_.Name -match 'Warudo|VSeeFace|VTube|VRoid' } | ForEach-Object { L "  $($_.FullName)" } }
} else { L 'Steam no instalado' }

S 'GESTOR DE PAQUETES winget'
$wg = Get-Command winget -ErrorAction SilentlyContinue
if ($wg) { L "winget $(winget --version)" } else { L 'winget NO disponible' }

$lineas | Out-File -FilePath $salida -Encoding UTF8
$lineas | ForEach-Object { Write-Host $_ }
Write-Host ''
Write-Host "Informe guardado en: $salida" -ForegroundColor Green
