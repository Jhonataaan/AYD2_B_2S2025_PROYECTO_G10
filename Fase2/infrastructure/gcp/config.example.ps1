# Configuración no sensible para operar el entorno de Cloud Run.
# Copiar como config.local.ps1 únicamente cuando sea necesario sobrescribir valores.

$ProjectId = 'sgo-logic-f3-g10'
$Region = 'us-central1'
$ArtifactRepository = 'sgo-containers'
$EnvironmentName = 'staging'
$NetworkName = 'sgo-vpc'
$SubnetName = 'sgo-run-us-central1'
$SubnetCidr = '10.20.0.0/24'
$PrivateSqlRange = 'sgo-sql-psa-range'
$SqlInstance = 'sgo-postgres-staging'
$DatabaseName = 'sgo'
$DatabaseAppUser = 'sgo_app'
$DatabaseMigrationUser = 'sgo_migrate'
$DatabaseAppPasswordSecret = 'sgo-db-app-password-staging'
$DatabaseMigrationPasswordSecret = 'sgo-db-migrate-password-staging'
$JwtSecret = 'sgo-jwt-secret-staging'
$PayklikApiKeySecret = 'sgo-payklik-api-key-staging'
$LogiexpressWebhookSecret = 'sgo-logiexpress-webhook-secret-staging'

