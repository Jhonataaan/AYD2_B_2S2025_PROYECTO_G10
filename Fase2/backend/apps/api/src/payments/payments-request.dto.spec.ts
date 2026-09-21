import { ValidationPipe } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import {
  CreatePaymentRequestDto,
  RefundPaymentRequestDto,
} from '@sgo/contracts';

// Misma configuración que la API (main.ts): rechaza propiedades desconocidas.
const pipe = new ValidationPipe({
  transform: true,
  whitelist: true,
  forbidNonWhitelisted: true,
});

const parse = <T>(metatype: new () => T, body: unknown) =>
  pipe.transform(body, { type: 'body', metatype });

describe('CreatePaymentRequestDto', () => {
  it('acepta una tarjeta tokenizada', async () => {
    await expect(
      parse(CreatePaymentRequestDto, {
        method: 'CARD',
        paymentToken: 'tok_demo_visa',
      }),
    ).resolves.toMatchObject({ method: 'CARD', paymentToken: 'tok_demo_visa' });
  });

  it('acepta transferencias y billeteras con o sin referencia', async () => {
    await expect(
      parse(CreatePaymentRequestDto, { method: 'BANK_TRANSFER' }),
    ).resolves.toBeDefined();
    await expect(
      parse(CreatePaymentRequestDto, {
        method: 'DIGITAL_WALLET',
        reference: 'wallet-001',
      }),
    ).resolves.toBeDefined();
  });

  it.each([
    [
      'un monto enviado desde la web',
      { method: 'CARD', paymentToken: 'tok_demo_visa', amount: 1 },
    ],
    [
      'el número de tarjeta',
      {
        method: 'CARD',
        paymentToken: 'tok_demo_visa',
        cardNumber: '4111111111111111',
      },
    ],
    ['el CVV', { method: 'CARD', paymentToken: 'tok_demo_visa', cvv: '123' }],
    [
      'un alias con forma de número de tarjeta',
      { method: 'CARD', paymentToken: '4111111111111111' },
    ],
    ['un alias demasiado corto', { method: 'CARD', paymentToken: 'abc' }],
    ['una tarjeta sin alias', { method: 'CARD' }],
    ['un método inexistente', { method: 'CASH' }],
    [
      'una referencia con caracteres no permitidos',
      { method: 'BANK_TRANSFER', reference: '<script>' },
    ],
  ])('rechaza %s', async (_name, body) => {
    await expect(parse(CreatePaymentRequestDto, body)).rejects.toMatchObject({
      status: 400,
    });
  });

  it('el mensaje de error no repite el número de tarjeta enviado', async () => {
    const error = await parse(CreatePaymentRequestDto, {
      method: 'CARD',
      paymentToken: '4111111111111111',
    }).catch((caught: unknown) => caught);

    expect(JSON.stringify(error)).not.toContain('4111111111111111');
  });
});

describe('RefundPaymentRequestDto', () => {
  it('acepta un cuerpo vacío o un monto entero positivo', async () => {
    await expect(parse(RefundPaymentRequestDto, {})).resolves.toBeDefined();
    await expect(
      parse(RefundPaymentRequestDto, {
        amountMinor: 5000,
        reason: 'Devolución',
      }),
    ).resolves.toBeDefined();
  });

  it.each([
    [{ amountMinor: 0 }],
    [{ amountMinor: -5 }],
    [{ amountMinor: 10.5 }],
    [{ amountMinor: 'mucho' }],
    [{ amount: 100 }],
  ])('rechaza %j', async (body) => {
    await expect(parse(RefundPaymentRequestDto, body)).rejects.toMatchObject({
      status: 400,
    });
  });
});
