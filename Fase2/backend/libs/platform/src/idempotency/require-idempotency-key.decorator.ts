import { SetMetadata } from '@nestjs/common';

export const REQUIRE_IDEMPOTENCY_KEY = 'sgo:require-idempotency-key';

export const RequireIdempotencyKey = () =>
  SetMetadata(REQUIRE_IDEMPOTENCY_KEY, true);
