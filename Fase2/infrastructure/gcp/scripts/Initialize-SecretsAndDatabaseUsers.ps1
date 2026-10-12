[CmdletBinding()]
param(
  [string]$ProjectId = 'sgo-logic-f3-g10',
  [string]$Region = 'us-central1',
  [string]$SqlInstance = 'sgo-postgres-staging',
  [string]$AppDatabaseUser = 'sgo_app',
  [string]$MigrationDatabaseUser = 'sgo_migrate',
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

function New-RandomSecret {
  param([int]$ByteCount = 48)

  $bytes = [byte[]]::new($ByteCount)
  [System.Security.Cryptography.RandomNumberGenerator]::Fill($bytes)
  return [Convert]::ToBase64String($bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_')
}

function Test-ListedValue {
  param([string]$Values, [string]$Expected)

  return ($Values -split "`r?`n") -contains $Expected
}

$activeProject = Get-GcloudValue -Arguments @('config', 'get-value', 'project')
if ($activeProject -ne $ProjectId) {
  throw "Proyecto activo '$activeProject'; se esperaba '$ProjectId'."
}

$secretDefinitions = @(
  @{ Name = 'sgo-db-app-password-staging'; Accounts = @('sgo-api-staging', 'sgo-worker-staging') },
  @{ Name = 'sgo-db-migrate-password-staging'; Accounts = @('sgo-migrate-staging') },
  # Migración y worker cargan el esquema global de configuración, que exige JWT_SECRET.
  @{ Name = 'sgo-jwt-secret-staging'; Accounts = @('sgo-api-staging', 'sgo-migrate-staging', 'sgo-worker-staging') },
  @{ Name = 'sgo-payklik-api-key-staging'; Accounts = @('sgo-api-staging', 'sgo-worker-staging', 'sgo-simulators-staging') },
  @{ Name = 'sgo-logiexpress-webhook-secret-staging'; Accounts = @('sgo-api-staging', 'sgo-simulators-staging') }
)

Write-Host "Proyecto: $ProjectId; región de secretos: $Region"
Write-Host "Usuarios PostgreSQL: $AppDatabaseUser (aplicación), $MigrationDatabaseUser (migraciones)"
Write-Host "Secretos: $(($secretDefinitions.Name) -join ', ')"

if (-not $Apply) {
  Write-Host 'Modo de inspección: no se modificó GCP. Añade -Apply para crear recursos.' -ForegroundColor Yellow
  return
}

$instanceState = Get-GcloudValue -Arguments @(
  'sql', 'instances', 'describe', $SqlInstance, "--project=$ProjectId", '--format=value(state)'
)
if ($instanceState -ne 'RUNNABLE') {
  throw "Cloud SQL '$SqlInstance' no está RUNNABLE (estado: $instanceState)."
}

$serviceAccounts = Get-GcloudValue -Arguments @(
  'iam', 'service-accounts', 'list', "--project=$ProjectId", '--format=value(email)'
)
foreach ($definition in $secretDefinitions) {
  foreach ($account in $definition.Accounts) {
    $email = "$account@$ProjectId.iam.gserviceaccount.com"
    if (-not (Test-ListedValue -Values $serviceAccounts -Expected $email)) {
      throw "No existe la cuenta de servicio '$email'."
    }
  }
}

$existingSecrets = Get-GcloudValue -Arguments @(
  'secrets', 'list', "--project=$ProjectId", '--format=value(name)'
)
$createdValues = @{}
foreach ($definition in $secretDefinitions) {
  $secretName = $definition.Name
  if (-not (Test-ListedValue -Values $existingSecrets -Expected $secretName)) {
    $secretValue = New-RandomSecret
    $temporaryFile = [System.IO.Path]::GetTempFileName()
    try {
      [System.IO.File]::WriteAllText($temporaryFile, $secretValue)
      Invoke-Gcloud -Arguments @(
        'secrets', 'create', $secretName, "--project=$ProjectId",
        "--data-file=$temporaryFile", '--replication-policy=user-managed',
        "--locations=$Region", '--labels=environment=staging,application=sgo-logic', '--quiet'
      )
      $createdValues[$secretName] = $secretValue
    } finally {
      Remove-Item -LiteralPath $temporaryFile -Force -ErrorAction SilentlyContinue
    }
  }
}

$databaseUsers = Get-GcloudValue -Arguments @(
  'sql', 'users', 'list', "--instance=$SqlInstance", "--project=$ProjectId", '--format=value(name)'
)
$databaseUserDefinitions = @(
  @{ User = $AppDatabaseUser; Secret = 'sgo-db-app-password-staging'; Roles = 'pg_read_all_data,pg_write_all_data' },
  @{ User = $MigrationDatabaseUser; Secret = 'sgo-db-migrate-password-staging'; Roles = $null }
)
foreach ($definition in $databaseUserDefinitions) {
  if (Test-ListedValue -Values $databaseUsers -Expected $definition.User) {
    continue
  }

  $password = $createdValues[$definition.Secret]
  if (-not $password) {
    $password = Get-GcloudValue -Arguments @(
      'secrets', 'versions', 'access', 'latest', "--secret=$($definition.Secret)", "--project=$ProjectId"
    )
  }
  $arguments = @(
    'sql', 'users', 'create', $definition.User, "--instance=$SqlInstance",
    "--project=$ProjectId", "--password=$password", '--quiet'
  )
  if ($definition.Roles) {
    $arguments += "--database-roles=$($definition.Roles)"
  }
  Invoke-Gcloud -Arguments $arguments
}

foreach ($definition in $secretDefinitions) {
  foreach ($account in $definition.Accounts) {
    Invoke-Gcloud -Arguments @(
      'secrets', 'add-iam-policy-binding', $definition.Name, "--project=$ProjectId",
      "--member=serviceAccount:$account@$ProjectId.iam.gserviceaccount.com",
      '--role=roles/secretmanager.secretAccessor', '--quiet'
    )
  }
}

$createdValues.Clear()
Write-Host 'Usuarios, secretos regionales y accesos mínimos verificados.' -ForegroundColor Green
