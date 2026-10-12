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
$image = "$Region-docker.pkg.dev/$ProjectId/$ArtifactRepository/simulators:sha-$gitSha"
$digest = Get-GcloudValue -Arguments @(
  'artifacts', 'docker', 'images', 'describe', $image, "--project=$ProjectId",
  '--format=value(image_summary.digest)'
)
if (-not $digest) {
  throw "No existe la imagen inmutable '$image'. Publícala antes de probar."
}

$urls = @(
  foreach ($simulator in @('payklik', 'logiexpress', 'sat', 'erp', 'pos', 'messaging')) {
    $serviceName = "sgo-$simulator-staging"
    $url = Get-GcloudValue -Arguments @(
      'run', 'services', 'describe', $serviceName, "--project=$ProjectId", "--region=$Region",
      '--format=value(status.url)'
    )
    if (-not $url) {
      throw "El simulador '$serviceName' no tiene URL."
    }
    "$url/health/ready"
  }
)

Write-Host "Imagen del job: $image@$digest"
Write-Host "Destinos internos: $($urls.Count)"
if (-not $Apply) {
  Write-Host 'Modo de inspección: no se modificó GCP. Añade -Apply para ejecutar el smoke test.' -ForegroundColor Yellow
  return
}

# El job usa la misma ruta VPC que API y worker; falla si cualquier simulador no responde 200.
$javaScript = @'
const metadata = 'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/identity';
Promise.all(process.env.URLS.split('|').map(async url => {
  const audience = new URL(url).origin;
  const tokenResponse = await fetch(`${metadata}?audience=${encodeURIComponent(audience)}`, {
    headers: { 'Metadata-Flavor': 'Google' },
  });
  if (!tokenResponse.ok) throw Error(`No se obtuvo token para ${audience}: ${tokenResponse.status}`);
  const token = await tokenResponse.text();
  const response = await fetch(url, { headers: { 'X-Serverless-Authorization': `Bearer ${token}` } });
  if (!response.ok) throw Error(`${url}: ${response.status}`);
  console.log(`${url} ${response.status}`);
})).catch(error => { console.error(error); process.exit(1); });
'@
$javaScript = ($javaScript -replace '[\r\n]+', ' ').Trim()
$jobName = 'sgo-smoke-simulators-staging'
Invoke-Gcloud -Arguments @(
  'run', 'jobs', 'deploy', $jobName, "--project=$ProjectId", "--region=$Region",
  "--image=$image", '--command=node', "--args=^#^-e#$javaScript",
  "--service-account=sgo-api-staging@$ProjectId.iam.gserviceaccount.com",
  "--network=$NetworkName", "--subnet=$SubnetName", '--vpc-egress=all-traffic',
  "--set-env-vars=URLS=$($urls -join '|')",
  '--tasks=1', '--max-retries=0', '--task-timeout=5m', '--cpu=1', '--memory=512Mi',
  '--quiet'
)
Invoke-Gcloud -Arguments @(
  'run', 'jobs', 'execute', $jobName, "--project=$ProjectId", "--region=$Region",
  '--wait', '--quiet'
)

$latestCondition = Get-GcloudValue -Arguments @(
  'run', 'jobs', 'executions', 'list', "--job=$jobName", "--project=$ProjectId", "--region=$Region",
  '--limit=1', '--sort-by=~metadata.creationTimestamp',
  '--format=value(status.conditions[0].status)'
)
if ($latestCondition -ne 'True') {
  throw "El smoke test no terminó correctamente: $latestCondition."
}
Write-Host 'Los seis simuladores respondieron 200 desde la VPC.' -ForegroundColor Green
