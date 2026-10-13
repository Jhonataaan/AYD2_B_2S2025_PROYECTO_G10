[CmdletBinding()]
param(
  [string]$ProjectId = 'sgo-logic-f3-g10',
  [string]$Region = 'us-central1',
  [string]$ArtifactRepository = 'sgo-containers',
  [string]$NetworkName = 'sgo-vpc',
  [string]$SubnetName = 'sgo-run-us-central1',
  [string]$SqlInstance = 'sgo-postgres-staging',
  [switch]$Apply
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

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
$digest = Get-GcloudValue -Arguments @(
  'artifacts', 'docker', 'images', 'describe', $image, "--project=$ProjectId",
  '--format=value(image_summary.digest)'
)
if (-not $digest) {
  throw "No existe la imagen inmutable '$image'. Publícala antes de desplegar."
}

$databaseIp = Get-GcloudValue -Arguments @(
  'sql', 'instances', 'describe', $SqlInstance, "--project=$ProjectId",
  '--format=value(ipAddresses[0].ipAddress)'
)
if (-not $databaseIp) {
  throw "Cloud SQL '$SqlInstance' no tiene IP privada."
}

$simulatorUrls = @{}
foreach ($simulator in @('payklik', 'logiexpress', 'sat', 'erp', 'pos', 'messaging')) {
  $serviceName = "sgo-$simulator-staging"
  $url = Get-GcloudValue -Arguments @(
    'run', 'services', 'describe', $serviceName, "--project=$ProjectId", "--region=$Region",
    '--format=value(status.url)'
  )
  if (-not $url) {
    throw "El simulador '$serviceName' no tiene URL; despliégalo primero."
  }
  $simulatorUrls[$simulator] = $url
}

$environment = @(
  'NODE_ENV=production', 'LOG_LEVEL=info',
  'CLOUD_RUN_SIMULATOR_IAM=true',
  "DB_HOST=$databaseIp", 'DB_PORT=5432', 'DB_USER=sgo_app', 'DB_NAME=sgo',
  'DB_SSL=false', 'DB_LOGGING=false',
  "PAYKLIK_BASE_URL=$($simulatorUrls.payklik)",
  "LOGIEXPRESS_BASE_URL=$($simulatorUrls.logiexpress)",
  "SAT_BASE_URL=$($simulatorUrls.sat)",
  "ERP_BASE_URL=$($simulatorUrls.erp)",
  'ERP_EXPORT_INTERVAL_MS=180000',
  "POS_BASE_URL=$($simulatorUrls.pos)",
  "MESSAGING_BASE_URL=$($simulatorUrls.messaging)"
)

Write-Host "Imagen: $image@$digest"
Write-Host "Base: sgo en $databaseIp (usuario: sgo_app)"
Write-Host 'Worker Pool: una instancia continua, sin endpoint HTTP.'
if (-not $Apply) {
  Write-Host 'Modo de inspección: no se modificó GCP. Añade -Apply para desplegar.' -ForegroundColor Yellow
  return
}

Invoke-Gcloud -Arguments @(
  'run', 'worker-pools', 'deploy', 'sgo-worker-staging',
  "--project=$ProjectId", "--region=$Region", "--image=$image",
  '--command=node', '--args=dist/apps/worker/main.js',
  "--service-account=sgo-worker-staging@$ProjectId.iam.gserviceaccount.com",
  "--network=$NetworkName", "--subnet=$SubnetName", '--vpc-egress=all-traffic',
  '--instances=1', '--cpu=1', '--memory=768Mi',
  '--set-env-vars', ($environment -join ','),
  '--set-secrets', 'DB_PASSWORD=sgo-db-app-password-staging:latest,JWT_SECRET=sgo-jwt-secret-staging:latest,PAYKLIK_API_KEY=sgo-payklik-api-key-staging:latest',
  '--quiet'
)

$poolState = Get-GcloudValue -Arguments @(
  'run', 'worker-pools', 'describe', 'sgo-worker-staging', "--project=$ProjectId", "--region=$Region",
  '--format=value(status.conditions[0].status)'
)
Write-Host "Worker Pool desplegado; condición: $poolState" -ForegroundColor Green
