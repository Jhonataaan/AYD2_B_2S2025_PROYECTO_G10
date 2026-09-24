[CmdletBinding()]
param(
    [string]$OutputDirectory,
    [string]$Database,
    [string]$User
)

$ErrorActionPreference = 'Stop'

$projectDirectory = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
if (-not $OutputDirectory) {
    $OutputDirectory = Join-Path $projectDirectory 'backups'
}
$OutputDirectory = [System.IO.Path]::GetFullPath($OutputDirectory)

if (-not $Database) {
    $Database = if ($env:DB_NAME) { $env:DB_NAME } else { 'sgo' }
}
if (-not $User) {
    $User = if ($env:DB_USER) { $env:DB_USER } else { 'sgo' }
}

New-Item -ItemType Directory -Path $OutputDirectory -Force | Out-Null
$timestamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$backupPath = Join-Path $OutputDirectory "postgres-$timestamp.sql"

$composeArguments = @(
    '--project-directory', $projectDirectory,
    'exec', '-T', 'postgres',
    'pg_dump',
    '--format=plain',
    '--no-owner',
    '--no-privileges',
    '--clean',
    '--if-exists',
    '--username', $User,
    '--dbname', $Database
)

Write-Host "Creando backup de PostgreSQL en $backupPath"
& docker compose @composeArguments > $backupPath
if ($LASTEXITCODE -ne 0) {
    Remove-Item -LiteralPath $backupPath -Force -ErrorAction SilentlyContinue
    throw "pg_dump terminó con código $LASTEXITCODE."
}

if ((Get-Item -LiteralPath $backupPath).Length -eq 0) {
    Remove-Item -LiteralPath $backupPath -Force
    throw 'pg_dump generó un archivo vacío.'
}

Write-Host "Backup creado correctamente: $backupPath"
