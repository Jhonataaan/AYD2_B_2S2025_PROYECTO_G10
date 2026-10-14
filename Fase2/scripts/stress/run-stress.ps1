# run-stress.ps1 -- Ejecutor de pruebas de estres para SGO3-16 (QA5)
param(
    [string]$Scenario = "all"
)

$ErrorActionPreference = "Stop"
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$Fase2Dir = Resolve-Path (Join-Path $ScriptDir "..\..")

Write-Host "======================================================" -ForegroundColor Cyan
Write-Host " SGO-Logic -- Ejecutor de Pruebas de Estres (SGO3-16)" -ForegroundColor Cyan
Write-Host "   Escenario: $Scenario" -ForegroundColor Yellow
Write-Host "======================================================" -ForegroundColor Cyan

# 1. Verificar que Docker Compose este arriba
Write-Host ""
Write-Host "[1/3] Verificando estado del stack Docker local..." -ForegroundColor Gray
$composeFile = Join-Path $Fase2Dir "compose.yaml"
$composePs = docker compose -f $composeFile ps --format json
if (-not $composePs) {
    Write-Host "[!] Docker compose no esta levantado. Por favor ejecute: docker compose up -d (en Fase2/)" -ForegroundColor Yellow
} else {
    Write-Host "[+] Stack Docker Compose detectado activo." -ForegroundColor Green
}

# 2. Ejecutar arnes de estres con Node
Write-Host ""
Write-Host "[2/3] Ejecutando arnes de pruebas de estres (Node.js)..." -ForegroundColor Gray
$harnessPath = Join-Path $ScriptDir "sgo3-16-stress.mjs"

node $harnessPath $Scenario

if ($LASTEXITCODE -ne 0) {
    Write-Error "La ejecucion de pruebas de estres fallo con codigo $LASTEXITCODE"
}

# 3. Reporte final
Write-Host ""
Write-Host "[3/3] Pruebas de estres finalizadas. Consulte los resultados en Fase3/docs/reporte-estres-limites-recuperacion.md" -ForegroundColor Green
