import type {
  AddItemToCartDto,
  CartDto,
  UpdateCartItemDto,
} from '@sgo/contracts';
import type { CartChannel } from '../../domain/cart.types.js';

export interface CartUseCases {
  getOrCreateCart(customerId: string, channel: CartChannel): Promise<CartDto>;
  addItem(
    customerId: string,
    channel: CartChannel,
    dto: AddItemToCartDto,
  ): Promise<CartDto>;
  updateItemQuantity(
    customerId: string,
    channel: CartChannel,
    skuIdentifier: string,
    dto: UpdateCartItemDto,
  ): Promise<CartDto>;
  removeItem(
    customerId: string,
    channel: CartChannel,
    skuIdentifier: string,
    expectedVersion?: number,
  ): Promise<CartDto>;
  clearCart(
    customerId: string,
    channel: CartChannel,
    expectedVersion?: number,
  ): Promise<CartDto>;
}

export const CART_USE_CASES = Symbol('CART_USE_CASES');
