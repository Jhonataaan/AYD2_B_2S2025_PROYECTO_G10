[CmdletBinding()]
param(
  [string]$ProjectId = 'sgo-logic-f3-g10',
  [string]$Region = 'us-central1',
  [string]$ArtifactRepository = 'sgo-containers'
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

function Assert-Command {
  param([Parameter(Mandatory)][string]$Name)

  if (-not (Get-Command $Name -ErrorAction SilentlyContinue)) {
    throw "No se encontró '$Name' en PATH. Abre una terminal nueva o instala la herramienta."
  }
}

function Get-GcloudValue {
  param([Parameter(Mandatory)][string[]]$Arguments)

  $errorFile = [System.IO.Path]::GetTempFileName()
  try {
    $value = & gcloud @Arguments 2> $errorFile
    if ($LASTEXITCODE -ne 0) {
      $details = Get-Content -LiteralPath $errorFile -Raw
      throw "Falló gcloud $($Arguments -join ' '): $details"
    }
  } finally {
    Remove-Item -LiteralPath $errorFile -Force -ErrorAction SilentlyContinue
  }

  return ($value | Out-String).Trim()
}

Assert-Command -Name 'gcloud'
Assert-Command -Name 'docker'
Assert-Command -Name 'git'

$activeProject = Get-GcloudValue -Arguments @(
  'config', 'get-value', 'project'
)
if ($activeProject -ne $ProjectId) {
  throw "El proyecto activo es '$activeProject'; se esperaba '$ProjectId'."
}

$activeRegion = Get-GcloudValue -Arguments @(
  'config', 'get-value', 'run/region'
)
if ($activeRegion -ne $Region) {
  throw "La región activa es '$activeRegion'; se esperaba '$Region'."
}

$billingEnabled = Get-GcloudValue -Arguments @(
  'billing', 'projects', 'describe', $ProjectId,
  '--format=value(billingEnabled)'
)
if ($billingEnabled -ne 'True') {
  throw "La facturación no está habilitada para '$ProjectId'."
}

$repositoryFormat = Get-GcloudValue -Arguments @(
  'artifacts', 'repositories', 'describe', $ArtifactRepository,
  "--location=$Region",
  '--format=value(format)'
)
if ($repositoryFormat -ne 'DOCKER') {
  throw "El repositorio '$ArtifactRepository' no existe o no es de tipo Docker."
}

docker info *> $null
if ($LASTEXITCODE -ne 0) {
  throw 'Docker Desktop no está disponible o el motor de Docker no está iniciado.'
}

$requiredApis = @(
  'artifactregistry.googleapis.com',
  'compute.googleapis.com',
  'iamcredentials.googleapis.com',
  'logging.googleapis.com',
  'monitoring.googleapis.com',
  'run.googleapis.com',
  'secretmanager.googleapis.com',
  'servicenetworking.googleapis.com',
  'sqladmin.googleapis.com',
  'sts.googleapis.com'
)
$enabledApis = Get-GcloudValue -Arguments @(
  'services', 'list', '--enabled', '--format=value(config.name)'
)
$enabledApiSet = [System.Collections.Generic.HashSet[string]]::new(
  [string[]]($enabledApis -split "`r?`n"),
  [System.StringComparer]::Ordinal
)
$missingApis = @($requiredApis | Where-Object { -not $enabledApiSet.Contains($_) })
if ($missingApis.Count -gt 0) {
  throw "Faltan APIs requeridas: $($missingApis -join ', ')."
}

$registryHost = "$Region-docker.pkg.dev"
$imagePrefix = "$registryHost/$ProjectId/$ArtifactRepository"

Write-Host 'Prerrequisitos de GCP verificados correctamente.' -ForegroundColor Green
Write-Host "Proyecto:       $ProjectId"
Write-Host "Región:         $Region"
Write-Host "Repositorio:    $ArtifactRepository"
Write-Host "Prefijo imagen: $imagePrefix"

