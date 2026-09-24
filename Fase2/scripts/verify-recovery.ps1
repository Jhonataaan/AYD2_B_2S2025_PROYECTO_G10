[CmdletBinding()]
param(
    [int]$TimeoutSeconds = 60,
    [int]$HttpPort = 8080
)

$ErrorActionPreference = 'Stop'
$projectDirectory = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path

function Invoke-Compose {
    param([string[]]$Arguments)

    & docker compose '--project-directory' $projectDirectory @Arguments
    if ($LASTEXITCODE -ne 0) {
        throw "docker compose terminó con código $LASTEXITCODE."
    }
}

function Wait-Healthy {
    param([string]$Service)

    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    do {
        $status = (& docker compose '--project-directory' $projectDirectory 'ps' '--format' '{{.Service}} {{.Health}}' $Service) -join "`n"
        if ($LASTEXITCODE -eq 0 -and $status -match "(?m)^$([regex]::Escape($Service))\s+healthy\s*$") {
            return
        }
        Start-Sleep -Seconds 2
    } while ((Get-Date) -lt $deadline)

    throw "El servicio $Service no alcanzó estado healthy. Estado observado: $status"
}

function Wait-Running {
    param([string]$Service)

    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    do {
        $services = (& docker compose '--project-directory' $projectDirectory 'ps' '--status' running '--services') -join "`n"
        if ($LASTEXITCODE -eq 0 -and $services -split "`r?`n" -contains $Service) {
            return
        }
        Start-Sleep -Seconds 2
    } while ((Get-Date) -lt $deadline)

    throw "El servicio $Service no está en ejecución. Servicios observados: $services"
}

Write-Host 'Reiniciando worker...'
Invoke-Compose @('restart', 'worker')
Wait-Running 'worker'

Write-Host 'Reiniciando PostgreSQL...'
Invoke-Compose @('restart', 'postgres')
Wait-Healthy 'postgres'

$healthUrl = "http://localhost:$HttpPort/api/health/ready"
Write-Host "Validando API readiness en $healthUrl..."
$response = Invoke-WebRequest -UseBasicParsing -Uri $healthUrl -TimeoutSec $TimeoutSeconds
if ($response.StatusCode -ne 200) {
    throw "La API readiness devolvió HTTP $($response.StatusCode)."
}

Write-Host 'Recuperación verificada: worker en ejecución, PostgreSQL healthy y API ready.'
