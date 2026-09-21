import type {
  AuthUserContext,
  CheckoutResultDto,
  CreateCheckoutDto,
  OperationContext,
} from '@sgo/contracts';

export interface CheckoutUseCases {
  processCheckout(
    user: AuthUserContext,
    dto: CreateCheckoutDto,
    context: OperationContext,
  ): Promise<CheckoutResultDto>;
}

export const CHECKOUT_USE_CASES = Symbol('CHECKOUT_USE_CASES');
