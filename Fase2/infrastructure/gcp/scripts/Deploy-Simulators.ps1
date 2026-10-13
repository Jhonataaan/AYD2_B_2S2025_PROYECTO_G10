[CmdletBinding()]
param(
  [string]$ProjectId = 'sgo-logic-f3-g10',
  [string]$Region = 'us-central1',
  [string]$ArtifactRepository = 'sgo-containers',
  [string]$NetworkName = 'sgo-vpc',
  [string]$SubnetName = 'sgo-run-us-central1',
  [switch]$Apply
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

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

$gitSha = (& git rev-parse HEAD | Out-String).Trim()
if ($LASTEXITCODE -ne 0 -or -not $gitSha) {
  throw 'No fue posible obtener el SHA actual de Git.'
}

$image = "$Region-docker.pkg.dev/$ProjectId/$ArtifactRepository/simulators:sha-$gitSha"
$digest = Get-GcloudValue -Arguments @(
  'artifacts', 'docker', 'images', 'describe', $image, "--project=$ProjectId",
  '--format=value(image_summary.digest)'
)
if (-not $digest) {
  throw "No existe la imagen inmutable '$image'. Publícala antes de desplegar."
}

$simulators = @(
  @{ Name = 'payklik'; EntryPoint = 'payklik'; DisplayName = 'PayKlik'; Secret = 'PAYKLIK_API_KEY=sgo-payklik-api-key-staging:latest' },
  @{ Name = 'logiexpress'; EntryPoint = 'logiexpress'; DisplayName = 'LogiExpress'; Secret = 'LOGIEXPRESS_WEBHOOK_SECRET=sgo-logiexpress-webhook-secret-staging:latest' },
  @{ Name = 'sat'; EntryPoint = 'sat'; DisplayName = 'SAT'; Secret = '' },
  @{ Name = 'erp'; EntryPoint = 'erp'; DisplayName = 'ERP-Core'; Secret = '' },
  @{ Name = 'pos'; EntryPoint = 'pos'; DisplayName = 'POS'; Secret = '' },
  @{ Name = 'messaging'; EntryPoint = 'messaging'; DisplayName = 'Messaging'; Secret = '' }
)

$apiService = Get-GcloudValue -Arguments @(
  'run', 'services', 'list', "--project=$ProjectId", "--region=$Region",
  '--filter=metadata.name=sgo-api-staging', '--format=value(metadata.name)'
)
$webhookUrl = ''
if ($apiService -eq 'sgo-api-staging') {
  $apiUrl = Get-GcloudValue -Arguments @(
    'run', 'services', 'describe', 'sgo-api-staging', "--project=$ProjectId", "--region=$Region",
    '--format=value(status.url)'
  )
  $webhookUrl = "$apiUrl/shipments/webhooks/logiexpress"
}

Write-Host "Imagen: $image@$digest"
Write-Host 'Se desplegarán seis simuladores internos, con una instancia máxima por servicio.'
if (-not $Apply) {
  Write-Host 'Modo de inspección: no se modificó GCP. Añade -Apply para desplegar.' -ForegroundColor Yellow
  return
}

# Este camino anterior no configura la base persistente ni la identidad exclusiva del ERP.
# Impedir un despliegue parcial que deje al simulador sin acceso a su historial.
throw 'Despliegue manual de simuladores deshabilitado: usa el workflow de staging con deploy_simulators=true, que ejecuta migraciones, permisos SQL y configura ERP_DB_*.'

foreach ($simulator in $simulators) {
  $serviceName = "sgo-$($simulator.Name)-staging"
  $environment = "NODE_ENV=production,SIMULATOR_NAME=$($simulator.DisplayName)"
  if ($simulator.Name -eq 'logiexpress' -and $webhookUrl) {
    # --set-env-vars reemplaza el conjunto anterior; preservar el destino del webhook.
    $environment += ",SGO_WEBHOOK_URL=$webhookUrl"
  }
  $existingService = Get-GcloudValue -Arguments @(
    'run', 'services', 'list', "--project=$ProjectId", "--region=$Region",
    "--filter=metadata.name=$serviceName", '--format=value(metadata.name)'
  )
  if ($existingService -eq $serviceName) {
    # Conceder invocación antes de exigir IAM evita cortar el tráfico al actualizar.
    foreach ($caller in @('sgo-api-staging', 'sgo-worker-staging')) {
      Invoke-Gcloud -Arguments @(
        'run', 'services', 'add-iam-policy-binding', $serviceName,
        "--project=$ProjectId", "--region=$Region",
        "--member=serviceAccount:$caller@$ProjectId.iam.gserviceaccount.com",
        '--role=roles/run.invoker', '--quiet'
      )
    }
  }
  $arguments = @(
    'run', 'deploy', $serviceName,
    "--project=$ProjectId", "--region=$Region", "--image=$image",
    '--command=node', "--args=dist/apps/$($simulator.EntryPoint)/main.js",
    "--service-account=sgo-simulators-staging@$ProjectId.iam.gserviceaccount.com",
    "--network=$NetworkName", "--subnet=$SubnetName", '--vpc-egress=private-ranges-only',
    '--ingress=internal', '--no-allow-unauthenticated',
    '--port=8080', '--min=0', '--max=1', '--cpu=1', '--memory=512Mi',
    '--timeout=300', '--concurrency=40', '--set-env-vars',
    $environment,
    '--quiet'
  )
  if ($simulator.Secret) {
    $arguments = @($arguments | Where-Object { $_ -ne '--quiet' }) + @(
      '--set-secrets', $simulator.Secret, '--quiet'
    )
  }

  Write-Host "Desplegando $serviceName..." -ForegroundColor Cyan
  Invoke-Gcloud -Arguments $arguments
  foreach ($caller in @('sgo-api-staging', 'sgo-worker-staging')) {
    Invoke-Gcloud -Arguments @(
      'run', 'services', 'add-iam-policy-binding', $serviceName,
      "--project=$ProjectId", "--region=$Region",
      "--member=serviceAccount:$caller@$ProjectId.iam.gserviceaccount.com",
      '--role=roles/run.invoker', '--quiet'
    )
  }
  $url = Get-GcloudValue -Arguments @(
    'run', 'services', 'describe', $serviceName, "--project=$ProjectId", "--region=$Region",
    '--format=value(status.url)'
  )
  Write-Host "$serviceName -> $url" -ForegroundColor Green
}

Write-Host 'Simuladores desplegados. Las URL son internas: configúralas en API y worker; no las publiques en el frontend.' -ForegroundColor Green
