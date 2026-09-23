import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  AuthUserContext,
  CreateReservationDto,
  OperationContext,
  PaginatedReservationsResponse,
  ReservationDto,
  ReservationItemDto,
  ReservationsQueryDto,
} from '@sgo/contracts';
import {
  ReservationsStore,
  type ReservationRecord,
} from '@sgo/reservations';
import {
  CART_USE_CASES,
  type CartUseCases,
} from '../../cart/application/ports/cart-use-cases.port.js';
import type { ReservationUseCases } from './ports/reservation-use-cases.port.js';

const OPERATIONS_ROLES = ['INVENTORY', 'LOGISTICS', 'ADMIN'];
const DEFAULT_RESERVATION_TTL_SECONDS = 900;

@Injectable()
export class ReservationsService implements ReservationUseCases {
  constructor(
    private readonly store: ReservationsStore,
    @Inject(CART_USE_CASES) private readonly cartService: CartUseCases,
  ) {}

  async createReservation(
    user: AuthUserContext,
    dto: CreateReservationDto,
    context: OperationContext,
  ): Promise<ReservationDto> {
    const channel = dto.channel || 'WEB';
    // El carrito se busca por el perfil de cliente (identity.customers, igual
    // que checkout), pero la reserva se atribuye al usuario autenticado
    // (identity.users, igual que orders.customer_id) — son dos FKs distintas.
    const cartCustomerId = user.customerId || user.id;

    let cartId: string | null = null;
    let items = dto.items;

    if (!items || items.length === 0) {
      const cart = await this.cartService.getOrCreateCart(cartCustomerId, channel);
      if (!cart.items || cart.items.length === 0) {
        throw new NotFoundException(
          'El carrito está vacío, no hay nada que reservar.',
        );
      }
      cartId = cart.snapshot?.cartId ?? null;
      items = cart.snapshot.items.map((item) => ({
        skuId: item.product.skuId,
        quantity: item.quantity,
      }));
    }

    if (!context.idempotencyKey) {
      throw new BadRequestException(
        'Se requiere un Idempotency-Key para crear una reserva.',
      );
    }

    const record = await this.store.createReservation({
      customerId: user.id,
      channel,
      cartId,
      items,
      ttlSeconds: DEFAULT_RESERVATION_TTL_SECONDS,
      idempotencyKey: context.idempotencyKey,
      correlationId: context.correlationId,
    });

    return this.toDto(record);
  }

  async getReservation(
    id: string,
    user: AuthUserContext,
  ): Promise<ReservationDto> {
    const record = await this.store.getReservation(id);
    this.assertVisible(record, user);
    return this.toDto(record!);
  }

  async consumeReservation(
    id: string,
    user: AuthUserContext,
  ): Promise<ReservationDto> {
    const existing = await this.store.getReservation(id);
    this.assertVisible(existing, user);
    const record = await this.store.consumeReservation(id);
    return this.toDto(record);
  }

  async releaseReservation(
    id: string,
    user: AuthUserContext,
  ): Promise<ReservationDto> {
    const existing = await this.store.getReservation(id);
    this.assertVisible(existing, user);
    const record = await this.store.releaseReservation(id);
    return this.toDto(record);
  }

  async listReservations(
    query: ReservationsQueryDto,
  ): Promise<PaginatedReservationsResponse> {
    const result = await this.store.listReservations({
      status: query.status,
      customerId: query.customerId,
      sku: query.sku,
      orderId: query.orderId,
      page: query.page,
      limit: query.limit,
    });

    return {
      data: result.data.map((record) => this.toDto(record)),
      meta: result.meta,
    };
  }

  private assertVisible(
    record: ReservationRecord | null,
    user: AuthUserContext,
  ): asserts record is ReservationRecord {
    if (!record) {
      throw new NotFoundException('La reserva no existe.');
    }
    const isOperations = user.roles.some((role) =>
      OPERATIONS_ROLES.includes(role),
    );
    if (!isOperations && record.customerId !== user.id) {
      throw new NotFoundException('La reserva no existe.');
    }
  }

  private toDto(record: ReservationRecord): ReservationDto {
    const items: ReservationItemDto[] = record.items.map((item) => ({
      skuId: item.skuId,
      skuCode: item.skuCode,
      productName: item.productName,
      quantity: item.quantity,
      locationId: item.locationId,
    }));

    return {
      id: record.id,
      status: record.status,
      expiresAt: record.expiresAt.toISOString(),
      cartId: record.cartId,
      customerId: record.customerId,
      channel: record.channel,
      items,
      createdAt: record.createdAt.toISOString(),
      updatedAt: record.updatedAt.toISOString(),
    };
  }
}
