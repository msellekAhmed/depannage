import { Body, Controller, Delete, Get, HttpCode, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Request } from 'express';
import { AuthUser } from '../../common/auth/auth-user';
import { CurrentUser, Public } from '../../common/auth/decorators';
import { GuestStartDto, LoginDto, MfaCodeDto, PushTokenDto, RefreshDto, RegisterDto, ResetPasswordDto, SendOtpDto, VerifyPhoneDto } from './auth.dto';
import { AuthService } from './auth.service';

@ApiTags('Authentification')
@Controller('auth')
export class AuthController {
  constructor(private auth: AuthService) {}

  @Public() @Post('register') @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: 'Créer un compte automobiliste (envoie un code OTP)' })
  register(@Body() dto: RegisterDto) {
    return this.auth.register(dto);
  }

  @Public() @Post('send-otp') @HttpCode(200) @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: 'Renvoyer le code de vérification du téléphone' })
  sendOtp(@Body() dto: SendOtpDto) {
    return this.auth.sendVerification(dto.phone);
  }

  @Public() @Post('verify-phone') @HttpCode(200)
  @ApiOperation({ summary: 'Vérifier le téléphone par OTP et ouvrir la session' })
  verify(@Body() dto: VerifyPhoneDto, @Req() req: Request) {
    return this.auth.verifyPhone(dto.phone, dto.code, req.headers['user-agent']);
  }

  @Public() @Post('login') @HttpCode(200) @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Connexion (téléphone ou e-mail + mot de passe ; TOTP pour les administrateurs)' })
  login(@Body() dto: LoginDto, @Req() req: Request) {
    return this.auth.login(dto, req.headers['user-agent'], req.ip);
  }

  @Public() @Post('guest/start') @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: 'Commande sans compte : démarrer (OTP)' })
  guestStart(@Body() dto: GuestStartDto) {
    return this.auth.guestStart(dto);
  }

  @Public() @Post('guest/verify') @HttpCode(200)
  @ApiOperation({ summary: 'Commande sans compte : vérifier l’OTP et obtenir un profil temporaire' })
  guestVerify(@Body() dto: VerifyPhoneDto, @Req() req: Request) {
    return this.auth.guestVerify(dto.phone, dto.code, req.headers['user-agent']);
  }

  @Public() @Post('refresh') @HttpCode(200)
  @ApiOperation({ summary: 'Renouveler la session (rotation du refresh token)' })
  refresh(@Body() dto: RefreshDto, @Req() req: Request) {
    return this.auth.refresh(dto.refreshToken, req.headers['user-agent']);
  }

  @Public() @Post('logout') @HttpCode(200)
  logout(@Body() dto: RefreshDto) {
    return this.auth.logout(dto.refreshToken);
  }

  @Public() @Post('forgot-password') @HttpCode(200) @Throttle({ default: { limit: 3, ttl: 60_000 } })
  forgot(@Body() dto: SendOtpDto) {
    return this.auth.forgotPassword(dto.phone);
  }

  @Public() @Post('reset-password') @HttpCode(200)
  reset(@Body() dto: ResetPasswordDto) {
    return this.auth.resetPassword(dto);
  }

  @ApiBearerAuth() @Get('me')
  me(@CurrentUser() u: AuthUser) {
    return this.auth.me(u);
  }

  @ApiBearerAuth() @Post('mfa/setup')
  @ApiOperation({ summary: 'Initialiser la double authentification TOTP' })
  mfaSetup(@CurrentUser() u: AuthUser) {
    return this.auth.mfaSetup(u);
  }

  @ApiBearerAuth() @Post('mfa/enable') @HttpCode(200)
  mfaEnable(@CurrentUser() u: AuthUser, @Body() dto: MfaCodeDto) {
    return this.auth.mfaEnable(u, dto.code);
  }

  @ApiBearerAuth() @Post('push-tokens') @HttpCode(200)
  push(@CurrentUser() u: AuthUser, @Body() dto: PushTokenDto) {
    return this.auth.registerPushToken(u, dto.token, dto.platform);
  }

  @ApiBearerAuth() @Delete('account')
  @ApiOperation({ summary: 'Supprimer son compte (pseudonymisation RGPD)' })
  deleteAccount(@CurrentUser() u: AuthUser) {
    return this.auth.deleteAccount(u);
  }
}
