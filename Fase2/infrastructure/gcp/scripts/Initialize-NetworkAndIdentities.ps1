[CmdletBinding()]
param(
  [string]$ProjectId = 'sgo-logic-f3-g10',
  [string]$Region = 'us-central1',
  [string]$NetworkName = 'sgo-vpc',
  [string]$SubnetName = 'sgo-run-us-central1',
  [string]$SubnetCidr = '10.20.0.0/24',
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

$identities = @(
  @{ Id = 'sgo-api-staging'; Name = 'SGO API staging' },
  @{ Id = 'sgo-worker-staging'; Name = 'SGO Outbox Worker staging' },
  @{ Id = 'sgo-migrate-staging'; Name = 'SGO migraciones staging' },
  @{ Id = 'sgo-frontend-staging'; Name = 'SGO frontend staging' },
  @{ Id = 'sgo-simulators-staging'; Name = 'SGO simuladores staging' }
)

Write-Host "Proyecto: $ProjectId"
Write-Host "Red: $NetworkName; subred: $SubnetName ($SubnetCidr, $Region)"
Write-Host "Identidades: $(($identities.Id) -join ', ')"

if (-not $Apply) {
  Write-Host 'Modo de inspección: no se modificó GCP. Añade -Apply para crear recursos.' -ForegroundColor Yellow
  return
}

$networks = Get-GcloudValue -Arguments @(
  'compute', 'networks', 'list', "--project=$ProjectId", '--format=value(name)'
)
if (($networks -split "`r?`n") -notcontains $NetworkName) {
  Invoke-Gcloud -Arguments @(
    'compute', 'networks', 'create', $NetworkName,
    "--project=$ProjectId", '--subnet-mode=custom', '--bgp-routing-mode=regional', '--quiet'
  )
}

$subnets = Get-GcloudValue -Arguments @(
  'compute', 'networks', 'subnets', 'list', "--project=$ProjectId",
  "--regions=$Region", '--format=value(name)'
)
if (($subnets -split "`r?`n") -notcontains $SubnetName) {
  Invoke-Gcloud -Arguments @(
    'compute', 'networks', 'subnets', 'create', $SubnetName,
    "--project=$ProjectId", "--network=$NetworkName", "--region=$Region",
    "--range=$SubnetCidr", '--enable-private-ip-google-access', '--quiet'
  )
} else {
  $actualCidr = Get-GcloudValue -Arguments @(
    'compute', 'networks', 'subnets', 'describe', $SubnetName,
    "--project=$ProjectId", "--region=$Region", '--format=value(ipCidrRange)'
  )
  $actualNetwork = Get-GcloudValue -Arguments @(
    'compute', 'networks', 'subnets', 'describe', $SubnetName,
    "--project=$ProjectId", "--region=$Region", '--format=value(network)'
  )
  if ($actualCidr -ne $SubnetCidr -or -not $actualNetwork.EndsWith("/networks/$NetworkName")) {
    throw "La subred existente '$SubnetName' no coincide con la red/CIDR esperados."
  }
}

$existingAccounts = Get-GcloudValue -Arguments @(
  'iam', 'service-accounts', 'list', "--project=$ProjectId", '--format=value(email)'
)
foreach ($identity in $identities) {
  $email = "$($identity.Id)@$ProjectId.iam.gserviceaccount.com"
  if (($existingAccounts -split "`r?`n") -notcontains $email) {
    Invoke-Gcloud -Arguments @(
      'iam', 'service-accounts', 'create', $identity.Id,
      "--project=$ProjectId", "--display-name=$($identity.Name)", '--quiet'
    )
  }
  Write-Host "Identidad verificada: $email"
}

Write-Host 'Red e identidades verificadas. No se concedieron roles todavía.' -ForegroundColor Green
