[CmdletBinding()]
param(
  [ValidateSet('backend', 'simulators', 'frontend')]
  [string[]]$Services = @('backend', 'simulators', 'frontend'),
  [string]$ProjectId = 'sgo-logic-f3-g10',
  [string]$Region = 'us-central1',
  [string]$ArtifactRepository = 'sgo-containers',
  [string]$Tag
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

$repositoryRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..\..\..')).Path
$phaseRoot = Join-Path $repositoryRoot 'Fase2'

if (-not $Tag) {
  $commitSha = (& git -C $repositoryRoot rev-parse HEAD).Trim()
  if ($LASTEXITCODE -ne 0) {
    throw 'No fue posible obtener el SHA actual de Git.'
  }
  $Tag = "sha-$commitSha"
}

& git -C $repositoryRoot diff --quiet
$workingTreeExitCode = $LASTEXITCODE
& git -C $repositoryRoot diff --cached --quiet
$indexExitCode = $LASTEXITCODE
if ($workingTreeExitCode -ne 0 -or $indexExitCode -ne 0) {
  throw 'Hay cambios rastreados sin confirmar. Confírmalos antes de publicar una imagen identificada por SHA.'
}

& (Join-Path $PSScriptRoot 'Test-GcpPrerequisites.ps1') `
  -ProjectId $ProjectId `
  -Region $Region `
  -ArtifactRepository $ArtifactRepository

$registryHost = "$Region-docker.pkg.dev"
$imagePrefix = "$registryHost/$ProjectId/$ArtifactRepository"

foreach ($service in $Services) {
  $context = Join-Path $phaseRoot $service
  $image = "$imagePrefix/${service}:$Tag"

  Write-Host "Construyendo y publicando $image..." -ForegroundColor Cyan
  & docker buildx build `
    --platform 'linux/amd64' `
    --target 'runtime' `
    --label "org.opencontainers.image.revision=$($Tag.Replace('sha-', ''))" `
    --label "org.opencontainers.image.source=https://github.com/Jhonataaan/AYD2_B_2S2025_PROYECTO_G10" `
    --tag $image `
    --push `
    $context

  if ($LASTEXITCODE -ne 0) {
    throw "Falló la publicación de la imagen '$image'."
  }

  Write-Host "Imagen publicada: $image" -ForegroundColor Green
}

