import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

interface SeedProduct {
  id: string;
  active: boolean;
}

interface ProductPage {
  data: SeedProduct[];
  meta?: { totalPages?: number };
}

interface ProductDetail {
  skus?: Array<{ code: string; active: boolean }>;
}

interface LoginResponse {
  accessToken: string;
}

interface MovementResponse {
  id: string;
}

interface SkuAvailability {
  balances: Array<{
    location: { id: string; type: 'STORE' | 'DC' };
  }>;
}

interface ApiErrorResponse {
  detail?: string;
  message?: string | string[];
}

interface SeedOptions {
  allLocations: boolean;
  apiUrl: URL;
  identifier: string;
  locationId: string;
  password: string;
  quantity: number;
  runId: string;
}

@Injectable()
export class InventorySeedService {
  private readonly logger = new Logger(InventorySeedService.name);

  constructor(private readonly configService: ConfigService) {}

  async run(): Promise<void> {
    const options = this.readOptions();
    const session = await this.request<LoginResponse>(
      options.apiUrl,
      '/auth/login',
      { body: { identifier: options.identifier, password: options.password } },
    );
    const products = await this.listProducts(
      options.apiUrl,
      session.accessToken,
    );
    const skus = await this.listActiveSkus(
      options.apiUrl,
      products,
      session.accessToken,
    );

    if (skus.length === 0) {
      throw new Error('El catálogo no contiene SKUs activos para cargar.');
    }

    const locationIds = options.allLocations
      ? await this.listPhysicalLocations(
          options.apiUrl,
          skus[0],
          session.accessToken,
        )
      : [options.locationId];
    if (locationIds.length === 0) {
      throw new Error('No hay tiendas o centros de distribución activos.');
    }

    this.logger.log(
      `Cargando ${options.quantity} unidades por SKU en ${locationIds.length} ubicaciones físicas (${skus.length} SKU activos, ejecución ${options.runId}).`,
    );

    for (const locationId of locationIds) {
      for (const skuCode of skus) {
        const idempotencyKey = `inventory-seed:${options.runId}:${locationId}:${skuCode}`;
        if (idempotencyKey.length > 128) {
          throw new Error(
            `La clave de idempotencia excede 128 caracteres para el SKU ${skuCode}.`,
          );
        }

        const movement = await this.request<MovementResponse>(
          options.apiUrl,
          '/inventory/movements',
          {
            token: session.accessToken,
            idempotencyKey,
            body: {
              skuId: skuCode,
              locationId,
              type: 'INBOUND',
              quantity: options.quantity,
              reason: `Carga de demostración (${options.runId})`,
            },
          },
        );
        this.logger.log(
          `Movimiento confirmado para ${skuCode} en ${locationId}: ${movement.id}`,
        );
      }
    }

    this.logger.log(
      'Carga terminada mediante la API; los movimientos conservan actor e idempotencia.',
    );
  }

  private readOptions(): SeedOptions {
    const apiUrl = new URL(
      this.configService.get<string>(
        'INVENTORY_SEED_API_URL',
        'http://localhost:8080/api',
      ),
    );
    const localTarget =
      apiUrl.protocol === 'http:' &&
      ['localhost', '127.0.0.1'].includes(apiUrl.hostname);
    const stagingHost =
      apiUrl.protocol === 'https:' &&
      apiUrl.hostname.startsWith('sgo-api-staging-') &&
      apiUrl.hostname.endsWith('.run.app');
    if (stagingHost && apiUrl.pathname !== '/') {
      throw new Error(
        'En staging, INVENTORY_SEED_API_URL debe ser el origen Cloud Run sin rutas como /api.',
      );
    }
    const stagingTarget =
      stagingHost &&
      this.configService.get<string>('INVENTORY_SEED_REMOTE_CONFIRM') ===
        apiUrl.origin;
    if (!localTarget && !stagingTarget) {
      throw new Error(
        'La seed exige una API local o el origen HTTPS exacto de staging confirmado en INVENTORY_SEED_REMOTE_CONFIRM.',
      );
    }

    if (this.configService.get<string>('INVENTORY_SEED_CONFIRM') !== 'YES') {
      throw new Error(
        'Confirma la carga configurando INVENTORY_SEED_CONFIRM=YES.',
      );
    }

    const quantity = Number(
      this.configService.get<string>('INVENTORY_SEED_QUANTITY', '10'),
    );
    if (
      !Number.isSafeInteger(quantity) ||
      quantity < 1 ||
      quantity > 2_147_483_647
    ) {
      throw new Error(
        'INVENTORY_SEED_QUANTITY debe ser un entero positivo compatible con PostgreSQL.',
      );
    }

    const runId = this.configService.get<string>('INVENTORY_SEED_RUN_ID', 'v1');
    if (!/^[a-zA-Z0-9._-]{1,32}$/.test(runId)) {
      throw new Error(
        'INVENTORY_SEED_RUN_ID solo admite letras, números, punto, guion o guion bajo (máximo 32 caracteres).',
      );
    }

    return {
      allLocations:
        this.configService.get<string>('INVENTORY_SEED_ALL_LOCATIONS') ===
        'YES',
      apiUrl,
      identifier: this.configService.get<string>(
        'INVENTORY_SEED_USER',
        'inventario@megastore.com',
      ),
      locationId: this.configService.get<string>(
        'INVENTORY_SEED_LOCATION_ID',
        'DC-01',
      ),
      password: this.configService.getOrThrow<string>('AUTH_SEED_PASSWORD'),
      quantity,
      runId,
    };
  }

  private async listPhysicalLocations(
    apiUrl: URL,
    skuCode: string,
    token: string,
  ): Promise<string[]> {
    const availability = await this.request<SkuAvailability>(
      apiUrl,
      `/inventory/${encodeURIComponent(skuCode)}`,
      { token },
    );

    return [
      ...new Set(
        (availability.balances ?? [])
          .filter(
            ({ location }) =>
              location.type === 'STORE' || location.type === 'DC',
          )
          .map(({ location }) => location.id),
      ),
    ];
  }

  private async listProducts(
    apiUrl: URL,
    token: string,
  ): Promise<SeedProduct[]> {
    const firstPage = await this.request<ProductPage>(
      apiUrl,
      '/products?page=1&limit=50',
      { token },
    );
    const products = [...(firstPage.data ?? [])];
    const totalPages = Number(firstPage.meta?.totalPages ?? 1);

    for (let page = 2; page <= totalPages; page += 1) {
      const nextPage = await this.request<ProductPage>(
        apiUrl,
        `/products?page=${page}&limit=50`,
        { token },
      );
      products.push(...(nextPage.data ?? []));
    }
    return products.filter((product) => product.active);
  }

  private async listActiveSkus(
    apiUrl: URL,
    products: SeedProduct[],
    token: string,
  ): Promise<string[]> {
    const skuCodes = new Set<string>();
    for (const product of products) {
      const detail = await this.request<ProductDetail>(
        apiUrl,
        `/products/${encodeURIComponent(product.id)}`,
        { token },
      );
      for (const sku of detail.skus ?? []) {
        if (sku.active && sku.code) skuCodes.add(sku.code);
      }
    }
    return [...skuCodes];
  }

  private async request<T>(
    apiUrl: URL,
    path: string,
    options: {
      body?: Record<string, unknown>;
      idempotencyKey?: string;
      token?: string;
    } = {},
  ): Promise<T> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (options.body) headers['Content-Type'] = 'application/json';
    if (options.token) headers.Authorization = `Bearer ${options.token}`;
    if (options.idempotencyKey) {
      headers['Idempotency-Key'] = options.idempotencyKey;
    }

    const relativePath = path.replace(/^\/+/, '');
    const baseUrl = apiUrl.href.replace(/\/+$/, '');
    const response = await fetch(new URL(relativePath, `${baseUrl}/`), {
      method: options.body ? 'POST' : 'GET',
      headers,
      ...(options.body ? { body: JSON.stringify(options.body) } : {}),
      signal: AbortSignal.timeout(15_000),
    });
    const responseText = await response.text();
    let result: T | ApiErrorResponse | undefined;
    try {
      result = responseText ? (JSON.parse(responseText) as T) : undefined;
    } catch {
      result = undefined;
    }

    if (!response.ok) {
      const errorBody = result as ApiErrorResponse | undefined;
      const detail = errorBody?.detail ?? errorBody?.message ?? responseText;
      throw new Error(
        `${response.status} ${path}: ${Array.isArray(detail) ? detail.join(', ') : detail || 'Error de API'}`,
      );
    }
    if (result === undefined) {
      throw new Error(`La API no devolvió datos para ${path}.`);
    }
    return result as T;
  }
}
