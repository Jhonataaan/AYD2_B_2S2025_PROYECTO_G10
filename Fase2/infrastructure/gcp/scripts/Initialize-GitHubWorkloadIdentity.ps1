[CmdletBinding()]
param(
  [string]$ProjectId = 'sgo-logic-f3-g10',
  [string]$Region = 'us-central1',
  [string]$ArtifactRepository = 'sgo-containers',
  [string]$GitHubRepository = 'Jhonataaan/AYD2_B_2S2025_PROYECTO_G10',
  [string]$StagingBranch = 'develop',
  [string]$PoolId = 'gha-staging-g10',
  [string]$ProviderId = 'github-g10',
  [string]$DeployServiceAccountId = 'sgo-github-deploy-staging',
  [switch]$Apply
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

if (-not (Get-Command gcloud -ErrorAction SilentlyContinue)) {
  throw 'No se encontro gcloud en PATH.'
}

function Invoke-Gcloud {
  param([Parameter(Mandatory)][string[]]$Arguments)

  & gcloud @Arguments
  if ($LASTEXITCODE -ne 0) {
    throw "Fallo gcloud $($Arguments -join ' ')."
  }
}

function Get-GcloudValue {
  param([Parameter(Mandatory)][string[]]$Arguments)

  $result = & gcloud @Arguments
  if ($LASTEXITCODE -ne 0) {
    throw "Fallo gcloud $($Arguments -join ' ')."
  }
  return ($result | Out-String).Trim()
}

function Test-ListedValue {
  param([string]$Values, [string]$Expected)

  return ($Values -split "`r?`n") -contains $Expected
}

$activeProject = Get-GcloudValue -Arguments @('config', 'get-value', 'project')
if ($activeProject -ne $ProjectId) {
  throw "Proyecto activo '$activeProject'; se esperaba '$ProjectId'."
}

if ($GitHubRepository -notmatch '^[^/]+/[^/]+$') {
  throw 'El repositorio GitHub debe tener el formato dueno/repositorio.'
}
if ($StagingBranch -notmatch '^[a-zA-Z0-9._/-]+$') {
  throw "El nombre de rama contiene caracteres no permitidos."
}

$projectNumber = Get-GcloudValue -Arguments @(
  'projects', 'describe', $ProjectId, '--format=value(projectNumber)'
)
$artifactRepositoryResource = Get-GcloudValue -Arguments @(
  'artifacts', 'repositories', 'describe', $ArtifactRepository,
  "--project=$ProjectId", "--location=$Region", '--format=value(name)'
)
$existingAccounts = Get-GcloudValue -Arguments @(
  'iam', 'service-accounts', 'list', "--project=$ProjectId", '--format=value(email)'
)

$runtimeServiceAccounts = @(
  'sgo-api-staging',
  'sgo-frontend-staging',
  'sgo-worker-staging',
  'sgo-migrate-staging',
  'sgo-simulators-staging'
)
foreach ($identity in $runtimeServiceAccounts) {
  $email = "$identity@$ProjectId.iam.gserviceaccount.com"
  if (-not (Test-ListedValue -Values $existingAccounts -Expected $email)) {
    throw "No existe la cuenta de servicio de runtime '$email'."
  }
}

$deployEmail = "$DeployServiceAccountId@$ProjectId.iam.gserviceaccount.com"
$poolResource = "projects/$projectNumber/locations/global/workloadIdentityPools/$PoolId"
$providerResource = "$poolResource/providers/$ProviderId"
$providerIssuer = 'https://token.actions.githubusercontent.com/'
$poolDescription = 'Federacion OIDC de GitHub Actions para despliegues de staging'
$attributeMapping = 'google.subject=assertion.sub,attribute.repository=assertion.repository,attribute.ref=assertion.ref'
$attributeCondition = "assertion.repository == '$GitHubRepository' && assertion.ref == 'refs/heads/$StagingBranch'"
$wifPrincipal = "principalSet://iam.googleapis.com/projects/$projectNumber/locations/global/workloadIdentityPools/$PoolId/attribute.repository/$GitHubRepository"

$existingPools = Get-GcloudValue -Arguments @(
  'iam', 'workload-identity-pools', 'list', '--location=global',
  "--project=$ProjectId", '--format=value(name)'
)
$poolExists = Test-ListedValue -Values $existingPools -Expected $poolResource
$existingProviders = ''
if ($poolExists) {
  $existingProviders = Get-GcloudValue -Arguments @(
    'iam', 'workload-identity-pools', 'providers', 'list',
    "--workload-identity-pool=$PoolId", '--location=global',
    "--project=$ProjectId", '--format=value(name)'
  )
}
$providerExists = Test-ListedValue -Values $existingProviders -Expected $providerResource
$deployAccountExists = Test-ListedValue -Values $existingAccounts -Expected $deployEmail

Write-Host "Proyecto: $ProjectId ($projectNumber); region: $Region"
Write-Host "Artifact Registry: $artifactRepositoryResource"
Write-Host "Repositorio GitHub permitido: $GitHubRepository"
Write-Host "Rama permitida para staging: refs/heads/$StagingBranch"
Write-Host "Pool/proveedor: $poolResource / $providerResource"
Write-Host "Cuenta de despliegue: $deployEmail"
Write-Host 'Permisos previstos: Artifact Registry Writer en el repositorio, Cloud Run Developer en este proyecto y Service Account User solo en las identidades de runtime de staging.'

if (-not $Apply) {
  Write-Host 'Modo de inspeccion: no se modifico GCP. Anade -Apply para crear la identidad federada.' -ForegroundColor Yellow
  return
}

if (-not $poolExists) {
  Invoke-Gcloud -Arguments @(
    'iam', 'workload-identity-pools', 'create', $PoolId,
    '--location=global', "--project=$ProjectId",
    '--display-name=GitHub Actions staging', "--description=$poolDescription", '--quiet'
  )
}

Invoke-Gcloud -Arguments @(
  'iam', 'workload-identity-pools', 'update', $PoolId,
  '--location=global', "--project=$ProjectId",
  '--display-name=GitHub Actions staging', "--description=$poolDescription", '--quiet'
)

if ($providerExists) {
  $providerJson = Get-GcloudValue -Arguments @(
    'iam', 'workload-identity-pools', 'providers', 'describe', $ProviderId,
    "--workload-identity-pool=$PoolId", '--location=global',
    "--project=$ProjectId", '--format=json'
  ) | ConvertFrom-Json

  if ($providerJson.oidc.issuerUri -ne $providerIssuer -or
      $providerJson.attributeCondition -ne $attributeCondition -or
      $providerJson.attributeMapping.'google.subject' -ne 'assertion.sub' -or
      $providerJson.attributeMapping.'attribute.repository' -ne 'assertion.repository' -or
      $providerJson.attributeMapping.'attribute.ref' -ne 'assertion.ref') {
    throw "El proveedor '$providerResource' ya existe con una configuracion distinta; no se modifico automaticamente."
  }
} else {
  Invoke-Gcloud -Arguments @(
    'iam', 'workload-identity-pools', 'providers', 'create-oidc', $ProviderId,
    "--workload-identity-pool=$PoolId", '--location=global', "--project=$ProjectId",
    '--display-name=Repositorio AYD2 GitHub', "--issuer-uri=$providerIssuer",
    "--attribute-mapping=$attributeMapping", "--attribute-condition=$attributeCondition", '--quiet'
  )
}

if (-not $deployAccountExists) {
  Invoke-Gcloud -Arguments @(
    'iam', 'service-accounts', 'create', $DeployServiceAccountId,
    "--project=$ProjectId", '--display-name=GitHub deploy staging',
    '--description=Despliegue de staging desde GitHub Actions mediante WIF', '--quiet'
  )
}

# La federación solo puede impersonar la identidad desde el repositorio y rama permitidos.
Invoke-Gcloud -Arguments @(
  'iam', 'service-accounts', 'add-iam-policy-binding', $deployEmail,
  "--project=$ProjectId", "--member=$wifPrincipal",
  '--role=roles/iam.workloadIdentityUser', '--quiet'
)

# La publicación queda limitada al repositorio de imágenes de staging.
Invoke-Gcloud -Arguments @(
  'artifacts', 'repositories', 'add-iam-policy-binding', $ArtifactRepository,
  "--project=$ProjectId", "--location=$Region", "--member=serviceAccount:$deployEmail",
  '--role=roles/artifactregistry.writer', '--quiet'
)

# Este proyecto contiene staging; producción deberá tener una identidad y permisos separados.
Invoke-Gcloud -Arguments @(
  'projects', 'add-iam-policy-binding', $ProjectId,
  "--member=serviceAccount:$deployEmail", '--role=roles/run.developer', '--quiet'
)

foreach ($identity in $runtimeServiceAccounts) {
  $runtimeEmail = "$identity@$ProjectId.iam.gserviceaccount.com"
  Invoke-Gcloud -Arguments @(
    'iam', 'service-accounts', 'add-iam-policy-binding', $runtimeEmail,
    "--project=$ProjectId", "--member=serviceAccount:$deployEmail",
    '--role=roles/iam.serviceAccountUser', '--quiet'
  )
}

Write-Host 'Federacion de GitHub Actions para staging configurada.' -ForegroundColor Green
Write-Host "GCP_WORKLOAD_IDENTITY_PROVIDER=$providerResource"
Write-Host "GCP_DEPLOY_SERVICE_ACCOUNT=$deployEmail"
