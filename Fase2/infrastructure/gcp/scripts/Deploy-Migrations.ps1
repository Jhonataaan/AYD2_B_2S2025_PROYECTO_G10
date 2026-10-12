[CmdletBinding()]
param(
  [string]$ProjectId = 'sgo-logic-f3-g10',
  [string]$Region = 'us-central1',
  [string]$ArtifactRepository = 'sgo-containers',
  [string]$NetworkName = 'sgo-vpc',
  [string]$SubnetName = 'sgo-run-us-central1',
  [string]$SqlInstance = 'sgo-postgres-staging',
  [string]$DatabaseName = 'sgo',
  [string]$DatabaseUser = 'sgo_migrate',
  [string]$JobName = 'sgo-migrate-staging',
  [switch]$Apply
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

if (-not (Get-Command gcloud -ErrorAction SilentlyContinue)) {
  throw 'No se encontró gcloud en PATH.'
}
if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
  throw 'No se encontró git en PATH.'
}

function Get-GcloudValue {
  param([Parameter(Mandatory)][string[]]$Arguments)

  $result = & gcloud @Arguments
  if ($LASTEXITCODE -ne 0) {
    throw "Falló gcloud $($Arguments -join ' ')."
  }
  return ($result | Out-String).Trim()
}

function Invoke-Gcloud {
  param([Parameter(Mandatory)][string[]]$Arguments)

  & gcloud @Arguments
  if ($LASTEXITCODE -ne 0) {
    throw "Falló gcloud $($Arguments -join ' ')."
  }
}

$activeProject = Get-GcloudValue -Arguments @('config', 'get-value', 'project')
if ($activeProject -ne $ProjectId) {
  throw "Proyecto activo '$activeProject'; se esperaba '$ProjectId'."
}

$gitSha = (& git rev-parse HEAD | Out-String).Trim()
if ($LASTEXITCODE -ne 0 -or -not $gitSha) {
  throw 'No fue posible obtener el SHA actual de Git.'
}
$image = "$Region-docker.pkg.dev/$ProjectId/$ArtifactRepository/backend:sha-$gitSha"
$databaseIp = Get-GcloudValue -Arguments @(
  'sql', 'instances', 'describe', $SqlInstance, "--project=$ProjectId",
  '--format=value(ipAddresses[0].ipAddress)'
)
if (-not $databaseIp) {
  throw "Cloud SQL '$SqlInstance' no tiene IP privada."
}

$imageDigest = Get-GcloudValue -Arguments @(
  'artifacts', 'docker', 'images', 'describe', $image, "--project=$ProjectId",
  '--format=value(image_summary.digest)'
)
if (-not $imageDigest) {
  throw "No existe la imagen inmutable '$image'."
}

Write-Host "Job: $JobName"
Write-Host "Imagen: $image@$imageDigest"
Write-Host "Base: $DatabaseName en $databaseIp (usuario: $DatabaseUser)"

if (-not $Apply) {
  Write-Host 'Modo de inspección: no se modificó GCP. Añade -Apply para desplegar y ejecutar.' -ForegroundColor Yellow
  return
}

Invoke-Gcloud -Arguments @(
  'run', 'jobs', 'deploy', $JobName, "--project=$ProjectId", "--region=$Region",
  "--image=$image", '--command=node', '--args=dist/apps/migrate/main.js',
  "--service-account=sgo-migrate-staging@$ProjectId.iam.gserviceaccount.com",
  "--network=$NetworkName", "--subnet=$SubnetName", '--vpc-egress=private-ranges-only',
  '--set-env-vars', "NODE_ENV=production,DB_HOST=$databaseIp,DB_PORT=5432,DB_USER=$DatabaseUser,DB_NAME=$DatabaseName,DB_SSL=false,DB_LOGGING=false,LOG_LEVEL=info",
  '--set-secrets', 'DB_PASSWORD=sgo-db-migrate-password-staging:latest,JWT_SECRET=sgo-jwt-secret-staging:latest',
  '--tasks=1', '--max-retries=0', '--task-timeout=10m', '--cpu=1', '--memory=512Mi', '--quiet'
)

Invoke-Gcloud -Arguments @(
  'run', 'jobs', 'execute', $JobName, "--project=$ProjectId", "--region=$Region", '--wait', '--quiet'
)

$latestCondition = Get-GcloudValue -Arguments @(
  'run', 'jobs', 'executions', 'list', "--job=$JobName", "--project=$ProjectId", "--region=$Region",
  '--limit=1', '--sort-by=~metadata.creationTimestamp', '--format=value(status.conditions[0].status)'
)
if ($latestCondition -ne 'True') {
  throw "La última ejecución de '$JobName' no terminó correctamente: $latestCondition."
}
Write-Host 'Migraciones ejecutadas correctamente desde la imagen inmutable.' -ForegroundColor Green
