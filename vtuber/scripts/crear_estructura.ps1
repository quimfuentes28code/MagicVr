# Crea la carpeta del proyecto VTuber. Solo CREA carpetas que no existan; nunca borra ni sobrescribe.
# Uso: powershell -ExecutionPolicy Bypass -File .\crear_estructura.ps1 [-Raiz "D:\HerreroVTuber"]
param([string]$Raiz = "$env:USERPROFILE\Documents\HerreroVTuber")
$carpetas = @(
  '00_referencias',         # imagenes de referencia y moodboard
  '01_concepto',            # hoja de personaje, paleta, bocetos
  '02_blender\scripts',     # scripts de Blender que generemos
  '02_blender\versiones',   # .blend numerados (herrero_v001.blend...)
  '03_texturas',
  '04_export_vrm',          # .vrm exportados para Warudo
  '05_warudo\animaciones',  # animaciones de presentacion (saludar, martillo...)
  '06_obs\escenas',
  '07_audio\voz',
  '08_video\proyectos_resolve',
  '09_integracion_juego',   # puente juego -> Warudo (fase posterior)
  '99_instaladores'
)
foreach ($c in $carpetas) {
  $p = Join-Path $Raiz $c
  if (-not (Test-Path $p)) { New-Item -ItemType Directory -Path $p | Out-Null; Write-Host "Creada: $p" }
  else { Write-Host "Ya existia: $p" }
}
Write-Host "Proyecto listo en $Raiz" -ForegroundColor Green
