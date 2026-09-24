import {
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Ip,
  Post,
  Req,
  Res,
  Body,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type {
  AuthenticationResponseDto,
  AuthUserContext,
  UserSummaryDto,
} from '@sgo/contracts';
import { LoginRequestDto } from '@sgo/contracts';
import { RegisterClientRequestDto } from '@sgo/contracts';
import type { Request, Response } from 'express';
import { AuthService } from './auth.service.js';
import { CurrentUser } from './decorators/current-user.decorator.js';
import { JwtAuthGuard } from './guards/jwt-auth.guard.js';
import { RefreshCookieService } from './infrastructure/http/refresh-cookie.service.js';

@ApiTags('Authentication')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly refreshCookies: RefreshCookieService,
  ) {}

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Iniciar sesión con correo o identificador' })
  @ApiBody({ type: LoginRequestDto })
  @ApiOkResponse({
    description: 'Sesión iniciada y refresh token enviado como cookie HttpOnly',
  })
  @ApiUnauthorizedResponse({
    description: 'Credenciales incorrectas o cuenta inactiva',
  })
  async login(
    @Body() dto: LoginRequestDto,
    @Headers('user-agent') userAgent: string | undefined,
    @Ip() ipAddress: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AuthenticationResponseDto> {
    const result = await this.authService.login(dto, { userAgent, ipAddress });
    this.refreshCookies.write(response, result.refreshToken);
    this.disableCaching(response);
    return result.response;
  }

  @Post('register')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Registrar una cuenta de cliente web' })
  @ApiBody({ type: RegisterClientRequestDto })
  @ApiCreatedResponse({
    description: 'Cliente registrado y sesión iniciada',
  })
  @ApiConflictResponse({
    description: 'El correo o CUI ya pertenece a otra cuenta',
  })
  async register(
    @Body() dto: RegisterClientRequestDto,
    @Headers('user-agent') userAgent: string | undefined,
    @Ip() ipAddress: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AuthenticationResponseDto> {
    const result = await this.authService.registerClient(dto, {
      userAgent,
      ipAddress,
    });
    this.refreshCookies.write(response, result.refreshToken);
    this.disableCaching(response);
    return result.response;
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Rotar la sesión y renovar el access token' })
  @ApiOkResponse({
    description: 'Access token renovado y refresh token rotado',
  })
  @ApiNoContentResponse({
    description: 'No existe una sesión; el visitante continúa como anónimo',
  })
  @ApiUnauthorizedResponse({
    description: 'Sesión inválida, expirada o reutilizada',
  })
  async refresh(
    @Req() request: Request,
    @Headers('user-agent') userAgent: string | undefined,
    @Ip() ipAddress: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AuthenticationResponseDto | void> {
    const refreshToken = this.refreshCookies.read(request);
    if (!refreshToken) {
      response.status(HttpStatus.NO_CONTENT);
      return;
    }

    let result: Awaited<ReturnType<AuthService['refresh']>>;
    try {
      result = await this.authService.refresh(refreshToken, {
        userAgent,
        ipAddress,
      });
    } catch (error) {
      if (!(error instanceof UnauthorizedException)) {
        throw error;
      }

      this.refreshCookies.clear(response);
      response.status(HttpStatus.NO_CONTENT);
      return;
    }
    this.refreshCookies.write(response, result.refreshToken);
    this.disableCaching(response);
    return result.response;
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Cerrar y revocar la sesión actual' })
  @ApiNoContentResponse({
    description: 'Sesión cerrada; la operación también es idempotente',
  })
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.authService.logout(this.refreshCookies.read(request));
    this.refreshCookies.clear(response);
    this.disableCaching(response);
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Consultar la identidad autenticada' })
  @ApiOkResponse({ description: 'Identidad y roles vigentes' })
  @ApiUnauthorizedResponse({
    description: 'Access token ausente, inválido o expirado',
  })
  async me(@CurrentUser() user: AuthUserContext): Promise<UserSummaryDto> {
    return this.authService.getCurrentUser(user.id);
  }

  private disableCaching(response: Response): void {
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('Pragma', 'no-cache');
  }
}
