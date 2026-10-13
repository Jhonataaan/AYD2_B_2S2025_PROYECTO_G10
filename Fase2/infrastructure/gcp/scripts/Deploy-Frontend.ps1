[CmdletBinding()]
param(
  [string]$ProjectId = 'sgo-logic-f3-g10',
  [string]$Region = 'us-central1',
  [string]$ArtifactRepository = 'sgo-containers',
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

$activeProject = Get-GcloudValue -Arguments @('config', 'get-value', 'project')
if ($activeProject -ne $ProjectId) {
  throw "Proyecto activo '$activeProject'; se esperaba '$ProjectId'."
}

$gitSha = (& git rev-parse HEAD | Out-String).Trim()
if ($LASTEXITCODE -ne 0 -or -not $gitSha) {
  throw 'No fue posible obtener el SHA actual de Git.'
}

$image = "$Region-docker.pkg.dev/$ProjectId/$ArtifactRepository/frontend:sha-$gitSha"
$digest = Get-GcloudValue -Arguments @(
  'artifacts', 'docker', 'images', 'describe', $image, "--project=$ProjectId",
  '--format=value(image_summary.digest)'
)
if (-not $digest) {
  throw "No existe la imagen inmutable '$image'. Publícala antes de desplegar."
}

$apiUrl = Get-GcloudValue -Arguments @(
  'run', 'services', 'describe', 'sgo-api-staging', "--project=$ProjectId", "--region=$Region",
  '--format=value(status.url)'
)
if (-not $apiUrl) {
  throw 'La API de staging no tiene URL.'
}

Write-Host "Imagen: $image@$digest"
Write-Host "Proxy /api hacia: $apiUrl"
if (-not $Apply) {
  Write-Host 'Modo de inspección: no se modificó GCP. Añade -Apply para desplegar.' -ForegroundColor Yellow
  return
}

$frontendServiceAccount = "sgo-frontend-staging@$ProjectId.iam.gserviceaccount.com"
$existingServiceAccount = Get-GcloudValue -Arguments @(
  'iam', 'service-accounts', 'list', "--project=$ProjectId",
  "--filter=email:$frontendServiceAccount", '--format=value(email)'
)
if (-not $existingServiceAccount) {
  & gcloud iam service-accounts create sgo-frontend-staging `
    "--project=$ProjectId" '--display-name=SGO frontend staging' '--quiet'
  if ($LASTEXITCODE -ne 0) {
    throw 'No fue posible crear la identidad del frontend.'
  }
}

# La misma imagen puede promoverse sin recompilar: el destino se configura en ejecución.
& gcloud run deploy sgo-frontend-staging `
  "--project=$ProjectId" "--region=$Region" "--image=$image" `
  "--service-account=$frontendServiceAccount" `
  '--ingress=all' '--allow-unauthenticated' '--port=3000' `
  '--min=0' '--max=2' '--cpu=1' '--memory=512Mi' `
  '--timeout=300' '--concurrency=40' `
  '--set-env-vars' "NODE_ENV=production,API_INTERNAL_URL=$apiUrl" '--quiet'
if ($LASTEXITCODE -ne 0) {
  throw 'Falló el despliegue del frontend.'
}

$frontendUrl = Get-GcloudValue -Arguments @(
  'run', 'services', 'describe', 'sgo-frontend-staging', "--project=$ProjectId", "--region=$Region",
  '--format=value(status.url)'
)
Write-Host "Frontend desplegado: $frontendUrl" -ForegroundColor Green
