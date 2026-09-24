import { Module } from '@nestjs/common';
import { PAYMENT_PROVIDER_PORT } from '@sgo/contracts';
import { PayklikHttpAdapter } from './payklik-http.adapter.js';

/** Publica el adaptador HTTP de PayKlik como `PaymentProviderPort` (requiere ConfigModule global). */
@Module({
  providers: [
    PayklikHttpAdapter,
    { provide: PAYMENT_PROVIDER_PORT, useExisting: PayklikHttpAdapter },
  ],
  exports: [PAYMENT_PROVIDER_PORT],
})
export class PaymentProviderModule {}
