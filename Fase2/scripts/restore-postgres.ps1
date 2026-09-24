[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [ValidateScript({ if (-not (Test-Path -LiteralPath $_ -PathType Leaf)) { throw "No existe el backup: $_" }; $true })]
    [string]$BackupPath,
    [string]$Database,
    [string]$User,
    [switch]$ConfirmRestore
)

$ErrorActionPreference = 'Stop'

if (-not $ConfirmRestore) {
    throw 'La restauración reemplaza objetos de la base de datos. Repite el comando con -ConfirmRestore.'
}

$projectDirectory = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$BackupPath = (Resolve-Path -LiteralPath $BackupPath).Path

if (-not $Database) {
    $Database = if ($env:DB_NAME) { $env:DB_NAME } else { 'sgo' }
}
if (-not $User) {
    $User = if ($env:DB_USER) { $env:DB_USER } else { 'sgo' }
}

$containerBackupPath = '/tmp/sgo-postgres-restore.sql'
$copyArguments = @(
    '--project-directory', $projectDirectory,
    'cp', $BackupPath, "postgres:$containerBackupPath"
)
$restoreArguments = @(
    '--project-directory', $projectDirectory,
    'exec', '-T', 'postgres',
    'psql',
    '--set', 'ON_ERROR_STOP=1',
    '--username', $User,
    '--dbname', $Database,
    '--file', $containerBackupPath
)
$removeArguments = @(
    '--project-directory', $projectDirectory,
    'exec', '-T', 'postgres',
    'rm', '-f', $containerBackupPath
)

Write-Host "Copiando backup al contenedor de PostgreSQL..."
& docker compose @copyArguments
if ($LASTEXITCODE -ne 0) {
    throw "No se pudo copiar el backup al contenedor (código $LASTEXITCODE)."
}

try {
    Write-Host "Restaurando $BackupPath en la base $Database..."
    & docker compose @restoreArguments
    if ($LASTEXITCODE -ne 0) {
        throw "psql terminó con código $LASTEXITCODE."
    }
    Write-Host 'Restauración completada correctamente.'
}
finally {
    & docker compose @removeArguments | Out-Null
}
