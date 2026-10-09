import type {
  AuthUserContext,
  CheckoutResultDto,
  CreateCheckoutDto,
  CreditApplicationResultV1,
  CreditEligibilityResultV1,
  OperationContext,
  OrderDto,
} from '@sgo/contracts';

export interface CheckoutUseCases {
  processCheckout(
    user: AuthUserContext,
    dto: CreateCheckoutDto,
    context: OperationContext,
  ): Promise<CheckoutResultDto>;

  checkCreditEligibility(
    user: AuthUserContext,
    channel?: string,
  ): Promise<CreditEligibilityResultV1>;

  getCreditApplication(
    orderId: string,
    user: AuthUserContext,
  ): Promise<CreditApplicationResultV1 | null>;

  switchToPayklik(
    orderId: string,
    user: AuthUserContext,
    context: OperationContext,
  ): Promise<OrderDto>;
}

export const CHECKOUT_USE_CASES = Symbol('CHECKOUT_USE_CASES');
