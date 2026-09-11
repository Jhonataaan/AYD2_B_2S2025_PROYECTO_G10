import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { AuthUserContext } from '@sgo/contracts';

export const CurrentUser = createParamDecorator(
  (
    data: keyof AuthUserContext | undefined,
    ctx: ExecutionContext,
  ): AuthUserContext | unknown => {
    const request = ctx.switchToHttp().getRequest<{ user?: AuthUserContext }>();
    const user = request.user;
    if (!user) {
      return null;
    }
    return data ? user[data] : user;
  },
);
