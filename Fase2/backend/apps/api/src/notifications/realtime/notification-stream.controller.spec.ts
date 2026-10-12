import { UnauthorizedException, type MessageEvent } from '@nestjs/common';
import type { AuthUserContext } from '@sgo/contracts';
import type { Request } from 'express';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { NotificationStreamController } from './notification-stream.controller.js';
import type { NotificationStreamService } from './notification-stream.service.js';

describe('NotificationStreamController', () => {
  const user = { id: 'cliente-a' } as AuthUserContext;
  const expiration = Math.floor(Date.now() / 1_000) + 60;
  function request(payload: unknown): Request {
    const token = `cabecera.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.firma`;
    return { headers: { authorization: `Bearer ${token}` } } as Request;
  }

  it('usa exclusivamente al usuario autenticado y limita el stream al token validado por el guard', () => {
    const stream = of<MessageEvent>({
      type: 'notifications.resync',
      data: { version: 1 },
    });
    const open = vi.fn().mockReturnValue(stream);
    const controller = new NotificationStreamController({
      open,
    } as unknown as NotificationStreamService);
    expect(
      controller.stream(user, request({ sub: user.id, exp: expiration })),
    ).toBe(stream);
    expect(open).toHaveBeenCalledWith(user.id, expiration * 1_000);
  });

  it.each([
    { sub: 'otro', exp: expiration },
    { sub: user.id },
    { sub: user.id, exp: 'nunca' },
    null,
  ])('no abre streams con claims inconsistentes: %j', (payload) => {
    const open = vi.fn();
    const controller = new NotificationStreamController({
      open,
    } as unknown as NotificationStreamService);
    expect(() => controller.stream(user, request(payload))).toThrow(
      UnauthorizedException,
    );
    expect(open).not.toHaveBeenCalled();
  });
});
