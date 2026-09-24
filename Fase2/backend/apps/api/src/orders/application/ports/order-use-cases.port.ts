import type {
  AuthUserContext,
  CreateOrderDto,
  OperationContext,
  OrderChannel,
  OrderDto,
  OrderQueryDto,
  OrderStatus,
  OrderStatusDto,
  PaginatedOrdersResultDto,
  SupportOrderSearchQueryDto,
} from '@sgo/contracts';
import type { EntityManager } from 'typeorm';

export const ORDER_USE_CASES = Symbol('ORDER_USE_CASES');

export interface OrderUseCases {
  createOrder(
    customerId: string,
    channel: OrderChannel,
    dto: CreateOrderDto,
    context: OperationContext,
  ): Promise<OrderDto>;

  getCustomerOrders(
    customerId: string,
    query: OrderQueryDto,
  ): Promise<PaginatedOrdersResultDto>;

  getOrderById(orderId: string, user: AuthUserContext): Promise<OrderDto>;

  getOrderStatus(
    orderId: string,
    user: AuthUserContext,
  ): Promise<OrderStatusDto>;

  searchSupportOrders(
    query: SupportOrderSearchQueryDto,
    context: OperationContext,
  ): Promise<PaginatedOrdersResultDto>;

  getSupportOrderById(
    orderId: string,
    context: OperationContext,
    agentUser: AuthUserContext,
  ): Promise<OrderDto>;

  transitionOrderStatus(
    orderId: string,
    newStatus: OrderStatus,
    context: OperationContext,
    reason?: string,
    transactionManager?: EntityManager,
  ): Promise<OrderDto>;
}
