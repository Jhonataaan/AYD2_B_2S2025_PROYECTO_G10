[CmdletBinding()]
param(
  [string]$ProjectId = 'sgo-logic-f3-g10',
  [string]$Region = 'us-central1',
  [string]$NetworkName = 'sgo-vpc',
  [string]$PrivateSqlRange = 'sgo-sql-psa-range',
  [string]$SqlInstance = 'sgo-postgres-staging',
  [string]$DatabaseName = 'sgo',
  [switch]$Apply
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

if (-not (Get-Command gcloud -ErrorAction SilentlyContinue)) {
  throw 'No se encontró gcloud en PATH.'
}

function Invoke-Gcloud {
  param([Parameter(Mandatory)][string[]]$Arguments)

  & gcloud @Arguments
  if ($LASTEXITCODE -ne 0) {
    throw "Falló gcloud $($Arguments -join ' ')."
  }
}

function Get-GcloudValue {
  param([Parameter(Mandatory)][string[]]$Arguments)

  $result = & gcloud @Arguments
  if ($LASTEXITCODE -ne 0) {
    throw "Falló gcloud $($Arguments -join ' ')."
  }
  return ($result | Out-String).Trim()
}

$activeProject = Get-GcloudValue -Arguments @('config', 'get-value', 'project')
if ($activeProject -ne $ProjectId) {
  throw "Proyecto activo '$activeProject'; se esperaba '$ProjectId'."
}

Write-Host "Proyecto: $ProjectId; red: $NetworkName; región: $Region"
Write-Host "Cloud SQL: $SqlInstance (PostgreSQL 17, Enterprise db-f1-micro, zonal, SSD 10 GB)"
Write-Host 'Backups diarios: 7; recuperación puntual: habilitada; eliminación protegida.'
Write-Host 'La instancia consume crédito mientras esté encendida y no tiene SLA por usar CPU compartida.' -ForegroundColor Yellow

if (-not $Apply) {
  Write-Host 'Modo de inspección: no se modificó GCP. Añade -Apply para crear recursos.' -ForegroundColor Yellow
  return
}

$billingEnabled = Get-GcloudValue -Arguments @(
  'billing', 'projects', 'describe', $ProjectId, '--format=value(billingEnabled)'
)
if ($billingEnabled -ne 'True') {
  throw "La facturación no está habilitada para '$ProjectId'."
}

$networks = Get-GcloudValue -Arguments @(
  'compute', 'networks', 'list', "--project=$ProjectId", '--format=value(name)'
)
if (($networks -split "`r?`n") -notcontains $NetworkName) {
  throw "La red '$NetworkName' no existe. Ejecuta Initialize-NetworkAndIdentities.ps1 antes."
}

$ranges = Get-GcloudValue -Arguments @(
  'compute', 'addresses', 'list', '--global', "--project=$ProjectId",
  '--filter=purpose=VPC_PEERING', '--format=value(name)'
)
if (($ranges -split "`r?`n") -notcontains $PrivateSqlRange) {
  Invoke-Gcloud -Arguments @(
    'compute', 'addresses', 'create', $PrivateSqlRange, '--global',
    '--purpose=VPC_PEERING', '--prefix-length=16',
    "--network=projects/$ProjectId/global/networks/$NetworkName",
    "--project=$ProjectId", '--quiet'
  )
}

$peerings = Get-GcloudValue -Arguments @(
  'services', 'vpc-peerings', 'list', "--network=$NetworkName",
  "--project=$ProjectId", '--format=value(service)'
)
if (($peerings -split "`r?`n") -notcontains 'servicenetworking.googleapis.com') {
  Invoke-Gcloud -Arguments @(
    'services', 'vpc-peerings', 'connect',
    '--service=servicenetworking.googleapis.com',
    "--ranges=$PrivateSqlRange", "--network=$NetworkName",
    "--project=$ProjectId", '--quiet'
  )
}

$instances = Get-GcloudValue -Arguments @(
  'sql', 'instances', 'list', "--project=$ProjectId", '--format=value(name)'
)
if (($instances -split "`r?`n") -notcontains $SqlInstance) {
  Invoke-Gcloud -Arguments @(
    'sql', 'instances', 'create', $SqlInstance, "--project=$ProjectId",
    "--region=$Region", '--database-version=POSTGRES_17',
    '--edition=ENTERPRISE', '--tier=db-f1-micro', '--availability-type=ZONAL',
    "--network=projects/$ProjectId/global/networks/$NetworkName",
    '--no-assign-ip', '--storage-type=SSD', '--storage-size=10',
    '--storage-auto-increase',
    '--storage-auto-increase-limit=20', '--backup-start-time=03:00',
    '--retained-backups-count=7', '--enable-point-in-time-recovery',
    '--deletion-protection', '--quiet'
  )
}

$databases = Get-GcloudValue -Arguments @(
  'sql', 'databases', 'list', "--instance=$SqlInstance",
  "--project=$ProjectId", '--format=value(name)'
)
if (($databases -split "`r?`n") -notcontains $DatabaseName) {
  Invoke-Gcloud -Arguments @(
    'sql', 'databases', 'create', $DatabaseName,
    "--instance=$SqlInstance", "--project=$ProjectId", '--quiet'
  )
}

$sqlState = Get-GcloudValue -Arguments @(
  'sql', 'instances', 'describe', $SqlInstance,
  "--project=$ProjectId", '--format=value(state)'
)
Write-Host "Cloud SQL '$SqlInstance' verificado; estado: $sqlState" -ForegroundColor Green
Write-Host 'La base existe; todavía no se crearon usuarios ni secretos de aplicación.'
