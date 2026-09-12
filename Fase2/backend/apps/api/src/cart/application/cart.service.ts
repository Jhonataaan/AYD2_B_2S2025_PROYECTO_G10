import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import type {
  AddItemToCartDto,
  CartDto,
  CartItemDto,
  CartSnapshot,
  CartSnapshotItem,
  ProductRef,
  UpdateCartItemDto,
} from '@sgo/contracts';
import type { CartUseCases } from './ports/cart-use-cases.port.js';

interface CartDbRow {
  id: string;
  customer_id: string;
  status: string;
  version: number;
  last_channel: 'WEB' | 'CALL_CENTER';
  created_at: string;
  updated_at: string;
}

interface CartItemDbRow {
  item_id: string;
  sku_id: string;
  sku_code: string;
  sku_name: string;
  sku_attributes: Record<string, string>;
  product_id: string;
  product_name: string;
  product_slug: string;
  product_brand: string | null;
  product_image_url: string | null;
  quantity: number;
  current_price_amount: string;
  current_price_currency: string;
}

function decimalToMinor(value: string | number | null | undefined): number {
  const normalized = String(value ?? '0').trim();
  const [whole = '0', fraction = ''] = normalized.split('.');
  const sign = whole.startsWith('-') ? -1 : 1;
  const absoluteWhole = whole.replace('-', '') || '0';
  const cents = `${fraction}00`.slice(0, 2);
  return sign * (Number(absoluteWhole) * 100 + Number(cents));
}

function minorToAmount(amountMinor: number): number {
  return amountMinor / 100;
}

@Injectable()
export class CartService implements CartUseCases {
  constructor(private readonly dataSource: DataSource) {}

  async getOrCreateCart(
    customerId: string,
    channel: 'WEB' | 'CALL_CENTER' = 'WEB',
  ): Promise<CartDto> {
    const cart = await this.findOrCreateActiveCartRow(customerId, channel);
    return this.buildCartDto(cart);
  }

  async addItem(
    customerId: string,
    channel: 'WEB' | 'CALL_CENTER',
    dto: AddItemToCartDto,
  ): Promise<CartDto> {
    const cart = await this.findOrCreateActiveCartRow(customerId, channel);

    // Concurrency version check
    if (
      dto.expectedVersion !== undefined &&
      cart.version !== dto.expectedVersion
    ) {
      throw new ConflictException(
        'El carrito fue modificado desde otro canal (CART_VERSION_CONFLICT)',
      );
    }

    // Resolve SKU
    const sku = await this.resolveSku(dto.skuId, dto.skuCode);
    if (!sku) {
      throw new NotFoundException(
        'El SKU especificado no existe o no está activo.',
      );
    }

    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      // Check if SKU is already in cart
      const existingItem = await queryRunner.query(
        `SELECT "id", "quantity" FROM "cart"."cart_items" WHERE "cart_id" = $1 AND "sku_id" = $2 LIMIT 1;`,
        [cart.id, sku.id],
      );

      if (existingItem && existingItem.length > 0) {
        const newQuantity = existingItem[0].quantity + dto.quantity;
        await queryRunner.query(
          `UPDATE "cart"."cart_items" 
           SET "quantity" = $1, "unit_price_reference" = $2, "updated_at" = NOW() 
           WHERE "id" = $3;`,
          [newQuantity, sku.price_amount, existingItem[0].id],
        );
      } else {
        await queryRunner.query(
          `INSERT INTO "cart"."cart_items" ("cart_id", "sku_id", "quantity", "unit_price_reference")
           VALUES ($1, $2, $3, $4);`,
          [cart.id, sku.id, dto.quantity, sku.price_amount],
        );
      }

      // Increment version and update last_channel
      await queryRunner.query(
        `UPDATE "cart"."carts" 
         SET "version" = "version" + 1, "last_channel" = $1, "updated_at" = NOW()
         WHERE "id" = $2;`,
        [channel, cart.id],
      );

      await queryRunner.commitTransaction();

      return this.getOrCreateCart(customerId, channel);
    } catch (err) {
      await queryRunner.rollbackTransaction();
      throw err;
    } finally {
      await queryRunner.release();
    }
  }

  async updateItemQuantity(
    customerId: string,
    channel: 'WEB' | 'CALL_CENTER',
    skuIdentifier: string,
    dto: UpdateCartItemDto,
  ): Promise<CartDto> {
    const cart = await this.findOrCreateActiveCartRow(customerId, channel);

    // Concurrency version check
    if (
      dto.expectedVersion !== undefined &&
      cart.version !== dto.expectedVersion
    ) {
      throw new ConflictException(
        'El carrito fue modificado desde otro canal (CART_VERSION_CONFLICT)',
      );
    }

    const sku = await this.resolveSku(skuIdentifier, skuIdentifier);
    if (!sku) {
      throw new NotFoundException('El SKU especificado no existe.');
    }

    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      if (dto.quantity <= 0) {
        await queryRunner.query(
          `DELETE FROM "cart"."cart_items" WHERE "cart_id" = $1 AND "sku_id" = $2;`,
          [cart.id, sku.id],
        );
      } else {
        const existing = await queryRunner.query(
          `SELECT "id" FROM "cart"."cart_items" WHERE "cart_id" = $1 AND "sku_id" = $2 LIMIT 1;`,
          [cart.id, sku.id],
        );

        if (!existing || existing.length === 0) {
          throw new NotFoundException(
            'El producto no se encuentra en el carrito.',
          );
        }

        await queryRunner.query(
          `UPDATE "cart"."cart_items" 
           SET "quantity" = $1, "unit_price_reference" = $2, "updated_at" = NOW() 
           WHERE "cart_id" = $3 AND "sku_id" = $4;`,
          [dto.quantity, sku.price_amount, cart.id, sku.id],
        );
      }

      await queryRunner.query(
        `UPDATE "cart"."carts" 
         SET "version" = "version" + 1, "last_channel" = $1, "updated_at" = NOW()
         WHERE "id" = $2;`,
        [channel, cart.id],
      );

      await queryRunner.commitTransaction();

      return this.getOrCreateCart(customerId, channel);
    } catch (err) {
      await queryRunner.rollbackTransaction();
      throw err;
    } finally {
      await queryRunner.release();
    }
  }

  async removeItem(
    customerId: string,
    channel: 'WEB' | 'CALL_CENTER',
    skuIdentifier: string,
    expectedVersion?: number,
  ): Promise<CartDto> {
    const cart = await this.findOrCreateActiveCartRow(customerId, channel);

    if (expectedVersion !== undefined && cart.version !== expectedVersion) {
      throw new ConflictException(
        'El carrito fue modificado desde otro canal (CART_VERSION_CONFLICT)',
      );
    }

    const sku = await this.resolveSku(skuIdentifier, skuIdentifier);
    if (!sku) {
      throw new NotFoundException('El SKU especificado no existe.');
    }

    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      await queryRunner.query(
        `DELETE FROM "cart"."cart_items" WHERE "cart_id" = $1 AND "sku_id" = $2;`,
        [cart.id, sku.id],
      );

      await queryRunner.query(
        `UPDATE "cart"."carts" 
         SET "version" = "version" + 1, "last_channel" = $1, "updated_at" = NOW()
         WHERE "id" = $2;`,
        [channel, cart.id],
      );

      await queryRunner.commitTransaction();

      return this.getOrCreateCart(customerId, channel);
    } catch (err) {
      await queryRunner.rollbackTransaction();
      throw err;
    } finally {
      await queryRunner.release();
    }
  }

  async clearCart(
    customerId: string,
    channel: 'WEB' | 'CALL_CENTER',
    expectedVersion?: number,
  ): Promise<CartDto> {
    const cart = await this.findOrCreateActiveCartRow(customerId, channel);

    if (expectedVersion !== undefined && cart.version !== expectedVersion) {
      throw new ConflictException(
        'El carrito fue modificado desde otro canal (CART_VERSION_CONFLICT)',
      );
    }

    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      await queryRunner.query(
        `DELETE FROM "cart"."cart_items" WHERE "cart_id" = $1;`,
        [cart.id],
      );

      await queryRunner.query(
        `UPDATE "cart"."carts" 
         SET "version" = "version" + 1, "last_channel" = $1, "updated_at" = NOW()
         WHERE "id" = $2;`,
        [channel, cart.id],
      );

      await queryRunner.commitTransaction();

      return this.getOrCreateCart(customerId, channel);
    } catch (err) {
      await queryRunner.rollbackTransaction();
      throw err;
    } finally {
      await queryRunner.release();
    }
  }

  private async findOrCreateActiveCartRow(
    customerId: string,
    channel: 'WEB' | 'CALL_CENTER',
  ): Promise<CartDbRow> {
    const rows = await this.dataSource.query(
      `SELECT * FROM "cart"."carts" WHERE "customer_id" = $1 AND "status" = 'ACTIVE' LIMIT 1;`,
      [customerId],
    );

    if (rows && rows.length > 0) {
      return rows[0] as CartDbRow;
    }

    const insertRes = await this.dataSource.query(
      `INSERT INTO "cart"."carts" ("customer_id", "status", "version", "last_channel")
       VALUES ($1, 'ACTIVE', 1, $2)
       RETURNING *;`,
      [customerId, channel],
    );

    return insertRes[0] as CartDbRow;
  }

  private async buildCartDto(cart: CartDbRow): Promise<CartDto> {
    const itemRows: CartItemDbRow[] = await this.dataSource.query(
      `SELECT 
        ci."id" AS item_id,
        ci."quantity",
        s."id" AS sku_id,
        s."code" AS sku_code,
        s."name" AS sku_name,
        s."attributes" AS sku_attributes,
        p."id" AS product_id,
        p."name" AS product_name,
        p."slug" AS product_slug,
        p."brand" AS product_brand,
        p."image_url" AS product_image_url,
        COALESCE(pp."amount", ci."unit_price_reference") AS current_price_amount,
        COALESCE(pp."currency", 'GTQ') AS current_price_currency
      FROM "cart"."cart_items" ci
      INNER JOIN "catalog"."skus" s ON s."id" = ci."sku_id"
      INNER JOIN "catalog"."products" p ON p."id" = s."product_id"
      LEFT JOIN "catalog"."product_prices" pp ON pp."sku_id" = s."id" AND pp."is_current" = true
      WHERE ci."cart_id" = $1
      ORDER BY ci."created_at" ASC;`,
      [cart.id],
    );

    let totalMinor = 0;
    let totalItems = 0;
    const currency = itemRows[0]?.current_price_currency || 'GTQ';

    const items: CartItemDto[] = itemRows.map((row) => {
      const unitMinor = decimalToMinor(row.current_price_amount);
      const itemSubtotalMinor = unitMinor * row.quantity;
      totalMinor += itemSubtotalMinor;
      totalItems += row.quantity;
      const unitAmount = minorToAmount(unitMinor);
      const itemSubtotal = minorToAmount(itemSubtotalMinor);

      return {
        id: row.item_id,
        skuId: row.sku_id,
        skuCode: row.sku_code,
        productName: row.product_name,
        productSlug: row.product_slug,
        brand: row.product_brand ?? undefined,
        attributes: row.sku_attributes || {},
        imageUrl: row.product_image_url ?? undefined,
        quantity: row.quantity,
        unitPrice: {
          amount: unitAmount,
          currency: row.current_price_currency || 'GTQ',
          formatted: this.formatCurrency(
            unitAmount,
            row.current_price_currency || 'GTQ',
          ),
        },
        subtotal: {
          amount: itemSubtotal,
          currency: row.current_price_currency || 'GTQ',
          formatted: this.formatCurrency(
            itemSubtotal,
            row.current_price_currency || 'GTQ',
          ),
        },
      };
    });

    const snapshotItems: CartSnapshotItem[] = items.map((item) => {
      const productRef: ProductRef = {
        productId:
          itemRows.find((r) => r.sku_id === item.skuId)?.product_id || '',
        skuId: item.skuId,
        sku: item.skuCode,
        name: item.productName,
        unitPrice: {
          amountMinor: decimalToMinor(item.unitPrice.amount),
          currency: item.unitPrice.currency,
        },
        attributes: item.attributes,
      };

      return {
        product: productRef,
        quantity: item.quantity,
        subtotal: {
          amountMinor: decimalToMinor(item.subtotal.amount),
          currency: item.subtotal.currency,
        },
      };
    });

    const snapshot: CartSnapshot = {
      cartId: cart.id,
      customerId: cart.customer_id,
      channel: cart.last_channel,
      version: cart.version,
      items: snapshotItems,
      total: {
        amountMinor: totalMinor,
        currency,
      },
      capturedAt: new Date().toISOString(),
    };

    return {
      id: cart.id,
      customerId: cart.customer_id,
      channel: cart.last_channel,
      version: cart.version,
      items,
      subtotal: {
        amount: minorToAmount(totalMinor),
        currency,
        formatted: this.formatCurrency(minorToAmount(totalMinor), currency),
      },
      total: {
        amount: minorToAmount(totalMinor),
        currency,
        formatted: this.formatCurrency(minorToAmount(totalMinor), currency),
      },
      totalItems,
      snapshot,
      updatedAt: cart.updated_at,
    };
  }

  private async resolveSku(
    skuId?: string,
    skuCode?: string,
  ): Promise<{ id: string; code: string; price_amount: string } | null> {
    const isUuid =
      skuId &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        skuId,
      );

    const query = `
      SELECT 
        s."id",
        s."code",
        COALESCE(pp."amount", 0) AS price_amount
      FROM "catalog"."skus" s
      LEFT JOIN "catalog"."product_prices" pp ON pp."sku_id" = s."id" AND pp."is_current" = true
      WHERE (${isUuid ? 's."id" = $1' : 's."code" = $1 OR s."id"::text = $1'}) AND s."active" = true
      LIMIT 1;
    `;

    const identifier = skuId || skuCode;
    if (!identifier) return null;

    const rows = await this.dataSource.query(query, [identifier.trim()]);
    return rows && rows.length > 0 ? rows[0] : null;
  }

  private formatCurrency(amount: number, currency: string): string {
    const symbol = currency === 'GTQ' ? 'Q' : '$';
    return `${symbol} ${amount.toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
}
