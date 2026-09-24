[CmdletBinding()]
param(
    [int]$HttpPort = 8080
)

$ErrorActionPreference = 'Stop'

function Get-HttpResponse {
    param([string]$Uri)

    $request = [System.Net.HttpWebRequest]::Create($Uri)
    $request.Method = 'GET'
    $request.AllowAutoRedirect = $false

    try {
        return [System.Net.HttpWebResponse]$request.GetResponse()
    }
    catch [System.Net.WebException] {
        if ($_.Exception.Response) {
            return [System.Net.HttpWebResponse]$_.Exception.Response
        }
        throw
    }
}

$baseUrl = "http://localhost:$HttpPort"
$frontendRoutes = @(
    '/login',
    '/products',
    '/cart',
    '/checkout/review',
    '/orders',
    '/support/customers',
    '/operations/inventory',
    '/finance/audit',
    '/admin/outbox',
    '/system/health'
)

foreach ($route in $frontendRoutes) {
    $response = Get-HttpResponse "$baseUrl$route"
    try {
        if ([int]$response.StatusCode -ne 200) {
            throw "La ruta $route devolvió HTTP $([int]$response.StatusCode)."
        }
    }
    finally {
        $response.Dispose()
    }
}

$apiResponse = Get-HttpResponse "$baseUrl/api/route-that-does-not-exist"
try {
    if ([int]$apiResponse.StatusCode -ne 404) {
        throw "La ruta API inexistente devolvió HTTP $([int]$apiResponse.StatusCode)."
    }
    if ($apiResponse.ContentType -notlike 'application/problem+json*') {
        throw "La ruta API inexistente devolvió Content-Type inesperado: $($apiResponse.ContentType)."
    }
}
finally {
    $apiResponse.Dispose()
}

Write-Host "Rutas frontend y contrato de error /api verificados en $baseUrl."
