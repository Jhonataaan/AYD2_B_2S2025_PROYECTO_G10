import Joi from 'joi';

export const environmentValidationSchema = Joi.object({
  NODE_ENV: Joi.string()
    .valid('development', 'test', 'production')
    .default('development'),
  PORT: Joi.number().port().default(3000),
  LOG_LEVEL: Joi.string()
    .valid('fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent')
    .default('info'),
  CLOUD_RUN_SIMULATOR_IAM: Joi.boolean().truthy('true').falsy('false').default(false),
  DATABASE_URL: Joi.string().uri().optional(),
  DB_HOST: Joi.string().default('localhost'),
  DB_PORT: Joi.number().port().default(5432),
  DB_USER: Joi.string().default('sgo'),
  DB_PASSWORD: Joi.string().min(8).default('sgo_dev_password'),
  DB_NAME: Joi.string().default('sgo'),
  DB_SSL: Joi.boolean().truthy('true').falsy('false').default(false),
  DB_SSL_REJECT_UNAUTHORIZED: Joi.boolean()
    .truthy('true')
    .falsy('false')
    .default(true),
  DB_LOGGING: Joi.boolean().truthy('true').falsy('false').default(false),
  JWT_SECRET: Joi.string()
    .min(64)
    .invalid(
      'replace-this-with-a-random-secret-of-at-least-64-characters-before-running',
    )
    .required(),
  JWT_ACCESS_TTL_SECONDS: Joi.number().integer().min(60).max(3600).default(900),
  AUTH_REFRESH_TTL_DAYS: Joi.number().integer().min(1).max(30).default(7),
  OUTBOX_WORKER_POLL_INTERVAL_MS: Joi.number()
    .integer()
    .min(100)
    .max(60_000)
    .default(1_000),
  OUTBOX_WORKER_SHUTDOWN_TIMEOUT_MS: Joi.number()
    .integer()
    .min(1_000)
    .max(300_000)
    .default(30_000),
  OUTBOX_WORKER_BATCH_SIZE: Joi.number().integer().min(1).max(100).default(10),
  OUTBOX_WORKER_LEASE_DURATION_MS: Joi.number()
    .integer()
    .min(1_000)
    .max(3_600_000)
    .default(60_000),
  OUTBOX_WORKER_MAX_ATTEMPTS: Joi.number().integer().min(1).max(100).default(5),
  OUTBOX_WORKER_RETRY_BASE_DELAY_MS: Joi.number()
    .integer()
    .min(100)
    .max(3_600_000)
    .default(30_000),
  OUTBOX_WORKER_RETRY_MAX_DELAY_MS: Joi.number()
    .integer()
    .min(Joi.ref('OUTBOX_WORKER_RETRY_BASE_DELAY_MS'))
    .max(3_600_000)
    .default(60_000),
  PAYKLIK_BASE_URL: Joi.string()
    .uri({ scheme: ['http', 'https'] })
    .default('http://payklik:3000'),
  PAYKLIK_API_KEY: Joi.string().min(8).default('payklik-demo-key'),
  PAYKLIK_REQUEST_TIMEOUT_MS: Joi.number()
    .integer()
    .min(100)
    .max(30_000)
    .default(5_000),
  PAYMENT_PENDING_STALE_SECONDS: Joi.number()
    .integer()
    .min(10)
    .max(86_400)
    .default(120),
  PAYMENT_RECONCILIATION_SWEEP_INTERVAL_MS: Joi.number()
    .integer()
    .min(1_000)
    .max(3_600_000)
    .default(30_000),
  PAYMENT_RECONCILIATION_SWEEP_BATCH_SIZE: Joi.number()
    .integer()
    .min(1)
    .max(500)
    .default(50),
  ERP_SALE_TIMEOUT_MS: Joi.number()
    .integer()
    .min(100)
    .max(30_000)
    .default(5_000),
  RESERVATION_EXPIRATION_SWEEP_INTERVAL_MS: Joi.number()
    .integer()
    .min(1_000)
    .max(3_600_000)
    .default(15_000),
  RESERVATION_EXPIRATION_SWEEP_BATCH_SIZE: Joi.number()
    .integer()
    .min(1)
    .max(500)
    .default(100),
  MESSAGING_BASE_URL: Joi.string()
    .uri({ scheme: ['http', 'https'] })
    .default('http://messaging:3000'),
  MESSAGING_REQUEST_TIMEOUT_MS: Joi.number()
    .integer()
    .min(100)
    .max(30_000)
    .default(10_000),
  LOGIEXPRESS_BASE_URL: Joi.string()
    .uri({ scheme: ['http', 'https'] })
    .default('http://logiexpress:3000'),
  LOGIEXPRESS_TIMEOUT_MS: Joi.number()
    .integer()
    .min(100)
    .max(30_000)
    .default(5_000),
  LOGIEXPRESS_WEBHOOK_SECRET: Joi.string()
    .min(8)
    .default('dev_logiexpress_webhook_secret'),
}).unknown(true);
