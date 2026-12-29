import { HttpStatus, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Prisma, User } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { randomBytes } from 'crypto';
import { authenticator } from 'otplib';
import { AppConfig } from '../../config/app-config';
import { AuditService } from '../../common/audit/audit.service';
import { AuthUser } from '../../common/auth/auth-user';
import { CryptoService } from '../../common/crypto/crypto.service';
import { DomainError, Errors } from '../../common/http/errors';
import { PrismaService } from '../../common/prisma/prisma.service';
import { RedisService } from '../../common/redis/redis.service';
import { GuestStartDto, LoginDto, RegisterDto, ResetPasswordDto } from './auth.dto';
import { isVerified, OtpService } from './otp.service';
import { currentCountry } from '../../common/context/request-context';
import { DIAL_PREFIX, normalizePhone } from './phone';

const MAX_FAILED_LOGINS = 5;
const LOCK_MINUTES = 15;

@Injectable()
export class AuthService {
  constructor(
    private prisma: PrismaService,
    private jwt: JwtService,
    private cfg: AppConfig,
    private otp: OtpService,
    private redis: RedisService,
    private crypto: CryptoService,
    private audit: AuditService,
  ) {}

  phone(raw: string): string {
    const p = normalizePhone(raw, currentCountry());
    if (!p) throw Errors.invalid('PHONE_INVALID', 'Numéro de téléphone invalide');
    return p;
  }

  /** Pays de l'utilisateur : celui choisi dans l'application (en-tête X-Country), France par défaut. */
  country(): string {
    const c = currentCountry();
    return c && DIAL_PREFIX[c] ? c : 'FR';
  }

  async register(dto: RegisterDto) {
    const phone = this.phone(dto.phone);
    const email = dto.email.toLowerCase().trim();
    const existing = await this.prisma.user.findFirst({ where: { OR: [{ phone }, { email }] } });
    if (existing && !existing.isGuest) throw Errors.conflict('ACCOUNT_EXISTS', 'Un compte existe déjà avec ce téléphone ou cet e-mail');
    const now = new Date();
    const data = {
      firstName: dto.firstName.trim(),
      lastName: dto.lastName.trim(),
      email,
      phone,
      countryCode: this.country(),
      ...(dto.city?.trim() ? { city: dto.city.trim() } : {}),
      passwordHash: await bcrypt.hash(dto.password, 12),
      isGuest: false,
      termsAcceptedAt: now,
      privacyAcceptedAt: now,
    };
    // Un profil invité vérifié est converti en compte complet (historique conservé)
    const user = existing
      ? await this.prisma.user.update({ where: { id: existing.id }, data })
      : await this.prisma.user.create({ data: { ...data, roles: ['CUSTOMER'], customerProfile: { create: {} } } });
    const otp = await this.otp.send(phone, 'verify', email);
    return { userId: user.id, phone, ...otp };
  }

  async sendVerification(rawPhone: string) {
    const phone = this.phone(rawPhone);
    const user = await this.prisma.user.findUnique({ where: { phone } });
    // Réponse identique que le compte existe ou non (pas d'énumération)
    if (!user || isVerified(user)) return { otpSent: true, channel: this.otp.channel };
    return this.otp.send(phone, 'verify');
  }

  async verifyPhone(rawPhone: string, code: string, userAgent?: string) {
    const phone = this.phone(rawPhone);
    await this.otp.verify(phone, 'verify', code);
    const user = await this.prisma.user.update({ where: { phone }, data: this.otp.verifiedField() });
    return this.issueTokens(user, false, userAgent);
  }

  async login(dto: LoginDto, userAgent?: string, ip?: string) {
    const id = dto.identifier.trim().toLowerCase();
    const phone = normalizePhone(id, currentCountry());
    const user = await this.prisma.user.findFirst({ where: { deletedAt: null, OR: [{ email: id }, ...(phone ? [{ phone }] : [])] } });
    const ipHits = await this.redis.hit(`login-ip:${ip ?? 'na'}`, 300);
    if (ipHits > 30) throw new DomainError('TOO_MANY_ATTEMPTS', 'Trop de tentatives', HttpStatus.TOO_MANY_REQUESTS);
    if (!user || !user.passwordHash) {
      await bcrypt.compare(dto.password, '$2a$12$invalidinvalidinvalidinvalidinvalidinvalidinvalidinv'); // temps constant
      throw new UnauthorizedException({ code: 'INVALID_CREDENTIALS', message: 'Identifiants incorrects' });
    }
    if (user.lockedUntil && user.lockedUntil > new Date()) {
      throw new DomainError('ACCOUNT_LOCKED', 'Compte temporairement verrouillé suite à plusieurs échecs', HttpStatus.TOO_MANY_REQUESTS);
    }
    const ok = await bcrypt.compare(dto.password, user.passwordHash);
    if (!ok) {
      const failed = user.failedLogins + 1;
      await this.prisma.user.update({
        where: { id: user.id },
        data: { failedLogins: failed >= MAX_FAILED_LOGINS ? 0 : failed, lockedUntil: failed >= MAX_FAILED_LOGINS ? new Date(Date.now() + LOCK_MINUTES * 60_000) : null },
      });
      throw new UnauthorizedException({ code: 'INVALID_CREDENTIALS', message: 'Identifiants incorrects' });
    }
    if (!isVerified(user)) {
      // Identifiants corrects : on renvoie un code et on indique où (le téléphone sert de clé pour la vérification)
      const sent = await this.otp.send(user.phone, 'verify').catch(() => null);
      const where = this.otp.channel === 'email' ? 'par e-mail' : 'par SMS';
      throw new DomainError('PHONE_NOT_VERIFIED', `Compte non vérifié : un code vient de vous être envoyé ${where}`, HttpStatus.FORBIDDEN, {
        phone: user.phone, channel: this.otp.channel, sentTo: sent?.sentTo, devCode: sent?.devCode,
      });
    }
    const staff = user.roles.includes('ADMIN') || user.roles.includes('SUPPORT');
    let mfa = false;
    if (user.mfaEnabled && user.mfaSecret) {
      if (!dto.mfaCode) throw new DomainError('MFA_CODE_REQUIRED', 'Code d’authentification requis', HttpStatus.UNAUTHORIZED);
      if (!authenticator.verify({ token: dto.mfaCode, secret: this.crypto.decrypt(user.mfaSecret) })) {
        throw new UnauthorizedException({ code: 'MFA_INVALID', message: 'Code d’authentification incorrect' });
      }
      mfa = true;
    }
    await this.prisma.user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: null } });
    if (staff) await this.audit.log({ id: user.id, roles: user.roles }, 'auth.staff_login', 'user', user.id, { ip, after: { mfa } });
    return this.issueTokens(user, mfa, userAgent);
  }

  /** Commande sans compte (§4.1) : profil temporaire vérifié par OTP (REG-002). */
  async guestStart(dto: GuestStartDto) {
    const phone = this.phone(dto.phone);
    const email = dto.email?.toLowerCase().trim() || null;
    if (this.otp.channel === 'email' && !email) throw Errors.invalid('EMAIL_REQUIRED', 'Adresse e-mail obligatoire pour recevoir le code');
    const existing = await this.prisma.user.findUnique({ where: { phone } });
    if (existing && !existing.isGuest) throw Errors.conflict('ACCOUNT_EXISTS', 'Un compte existe pour ce numéro : connectez-vous');
    if (email) {
      const byEmail = await this.prisma.user.findUnique({ where: { email } });
      if (byEmail && byEmail.id !== existing?.id) {
        throw Errors.conflict('ACCOUNT_EXISTS', byEmail.isGuest ? 'Cette adresse e-mail est déjà utilisée avec un autre numéro' : 'Un compte existe pour cette adresse e-mail : connectez-vous');
      }
    }
    await this.redis.setJson(`guest:${phone}`, { firstName: dto.firstName, lastName: dto.lastName, email }, 900);
    return this.otp.send(phone, 'guest', email ?? existing?.email);
  }

  async guestVerify(rawPhone: string, code: string, userAgent?: string) {
    const phone = this.phone(rawPhone);
    await this.otp.verify(phone, 'guest', code);
    const pending = await this.redis.getJson<{ firstName: string; lastName: string; email?: string | null }>(`guest:${phone}`);
    const now = new Date();
    const verified = this.otp.verifiedField();
    const email = pending?.email || undefined;
    const user = await this.prisma.user.upsert({
      where: { phone },
      update: { ...verified, ...(email ? { email } : {}) },
      create: {
        phone, email, firstName: pending?.firstName ?? 'Invité', lastName: pending?.lastName ?? '', roles: ['CUSTOMER'], isGuest: true,
        ...verified, termsAcceptedAt: now, privacyAcceptedAt: now, customerProfile: { create: {} },
      },
    });
    if (!user.isGuest) throw Errors.conflict('ACCOUNT_EXISTS', 'Un compte existe pour ce numéro');
    return this.issueTokens(user, false, userAgent);
  }

  async refresh(refreshToken: string, userAgent?: string) {
    const hash = CryptoService.sha256(refreshToken);
    const row = await this.prisma.refreshToken.findUnique({ where: { tokenHash: hash }, include: { user: true } });
    if (!row) throw new UnauthorizedException({ code: 'REFRESH_INVALID', message: 'Session invalide' });
    if (row.revokedAt) {
      // Réutilisation d'un jeton révoqué : vol probable → révocation de toutes les sessions
      await this.prisma.refreshToken.updateMany({ where: { userId: row.userId, revokedAt: null }, data: { revokedAt: new Date() } });
      throw new UnauthorizedException({ code: 'REFRESH_REUSED', message: 'Session révoquée' });
    }
    if (row.expiresAt < new Date() || row.user.deletedAt) throw new UnauthorizedException({ code: 'REFRESH_EXPIRED', message: 'Session expirée' });
    await this.prisma.refreshToken.update({ where: { id: row.id }, data: { revokedAt: new Date() } });
    // Le second facteur n'est pas reporté sur un rafraîchissement : les opérations sensibles exigent une reconnexion MFA
    return this.issueTokens(row.user, false, userAgent);
  }

  async logout(refreshToken: string) {
    await this.prisma.refreshToken.updateMany({ where: { tokenHash: CryptoService.sha256(refreshToken), revokedAt: null }, data: { revokedAt: new Date() } });
    return { ok: true };
  }

  /** Compte désigné par son téléphone ou son adresse e-mail. */
  private async byIdentifier(raw: string) {
    const id = raw.trim().toLowerCase();
    if (id.includes('@')) return this.prisma.user.findUnique({ where: { email: id } });
    return this.prisma.user.findUnique({ where: { phone: this.phone(raw) } });
  }

  async forgotPassword(identifier: string) {
    const user = await this.byIdentifier(identifier);
    // Réponse identique que le compte existe ou non (pas d'énumération)
    if (!user || user.deletedAt) return { otpSent: true, channel: this.otp.channel };
    const sent = await this.otp.send(user.phone, 'reset').catch((e) => {
      if ((e as { response?: { code?: string } }).response?.code === 'EMAIL_REQUIRED') return null;
      throw e;
    });
    return { otpSent: true, channel: this.otp.channel, ...(sent?.devCode ? { devCode: sent.devCode } : {}) };
  }

  async resetPassword(dto: ResetPasswordDto) {
    const found = await this.byIdentifier(dto.phone);
    if (!found || found.deletedAt) throw new DomainError('OTP_EXPIRED', 'Code expiré, demandez-en un nouveau', HttpStatus.BAD_REQUEST);
    const phone = found.phone;
    await this.otp.verify(phone, 'reset', dto.code);
    const user = await this.prisma.user.update({
      where: { phone },
      data: { passwordHash: await bcrypt.hash(dto.newPassword, 12), failedLogins: 0, lockedUntil: null, ...this.otp.verifiedField() },
    });
    await this.prisma.refreshToken.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: new Date() } });
    return { ok: true };
  }

  async mfaSetup(u: AuthUser) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: u.id } });
    if (user.mfaEnabled) throw Errors.conflict('MFA_ALREADY_ENABLED', 'Double authentification déjà active');
    const secret = authenticator.generateSecret();
    await this.prisma.user.update({ where: { id: u.id }, data: { mfaSecret: this.crypto.encrypt(secret) } });
    return { secret, otpauthUrl: authenticator.keyuri(user.email ?? user.phone, 'Towzly', secret) };
  }

  async mfaEnable(u: AuthUser, code: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: u.id } });
    if (!user.mfaSecret || !authenticator.verify({ token: code, secret: this.crypto.decrypt(user.mfaSecret) })) {
      throw Errors.invalid('MFA_INVALID', 'Code incorrect');
    }
    await this.prisma.user.update({ where: { id: u.id }, data: { mfaEnabled: true } });
    await this.audit.log(u, 'auth.mfa_enabled', 'user', u.id);
    return { mfaEnabled: true };
  }

  /** Suppression de compte (RGPD) : pseudonymisation, conservation de l'historique des interventions. */
  async deleteAccount(u: AuthUser) {
    const active = await this.prisma.serviceRequest.count({
      where: { customerId: u.id, status: { notIn: ['COMPLETED', 'CANCELLED', 'FAILED', 'DRAFT'] } },
    });
    if (active) throw Errors.conflict('ACTIVE_REQUEST', 'Impossible de supprimer le compte pendant une intervention en cours');
    if (u.providerId) {
      const missions = await this.prisma.serviceRequest.count({ where: { assignedProviderId: u.providerId, status: { notIn: ['COMPLETED', 'CANCELLED', 'FAILED'] } } });
      if (missions) throw Errors.conflict('ACTIVE_MISSION', 'Impossible de supprimer le compte pendant une mission en cours');
    }
    const anon = `deleted-${randomBytes(6).toString('hex')}`;
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: u.id },
        data: { deletedAt: new Date(), email: null, phone: `+000${Date.now()}${Math.floor(Math.random() * 1000)}`, firstName: 'Utilisateur', lastName: 'supprimé', passwordHash: null, mfaSecret: null, avatarFileId: null },
      }),
      this.prisma.refreshToken.updateMany({ where: { userId: u.id }, data: { revokedAt: new Date() } }),
      this.prisma.pushToken.deleteMany({ where: { userId: u.id } }),
      this.prisma.vehicle.updateMany({ where: { ownerId: u.id }, data: { deletedAt: new Date(), plate: null } }),
      this.prisma.customerProfile.updateMany({ where: { userId: u.id }, data: { homeAddress: null, homeLat: null, homeLng: null } }),
      ...(u.providerId ? [this.prisma.providerProfile.update({ where: { id: u.providerId }, data: { availability: 'HORS_LIGNE', currentLat: null, currentLng: null } })] : []),
    ]);
    await this.audit.log(u, 'account.deleted', 'user', u.id, { after: { anon } });
    return { deleted: true };
  }

  async registerPushToken(u: AuthUser, token: string, platform: string) {
    await this.prisma.pushToken.upsert({ where: { token }, create: { userId: u.id, token, platform }, update: { userId: u.id, platform } });
    return { ok: true };
  }

  async me(u: AuthUser) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: u.id },
      include: { providerProfile: { select: { id: true, kind: true, verificationStatus: true, availability: true, companyId: true } }, companyMembers: { where: { active: true }, include: { company: { select: { id: true, legalName: true, verificationStatus: true } } } } },
    });
    const { passwordHash, mfaSecret, failedLogins, lockedUntil, ...safe } = user;
    void passwordHash; void mfaSecret; void failedLogins; void lockedUntil;
    return safe;
  }

  /** Construit le contexte d'autorisation (profil pro, entreprise) et émet les jetons. */
  async issueTokens(user: User, mfa: boolean, userAgent?: string) {
    const [provider, membership] = await Promise.all([
      this.prisma.providerProfile.findUnique({ where: { userId: user.id }, select: { id: true } }),
      this.prisma.companyMember.findFirst({ where: { userId: user.id, active: true }, orderBy: { createdAt: 'asc' } }),
    ]);
    const payload = { sub: user.id, roles: user.roles, pid: provider?.id, cid: membership?.companyId, crole: membership?.role, mfa };
    const accessToken = await this.jwt.signAsync(payload, { secret: this.cfg.jwtAccessSecret, expiresIn: this.cfg.jwtAccessTtl });
    const refreshToken = randomBytes(48).toString('base64url');
    await this.prisma.refreshToken.create({
      data: { userId: user.id, tokenHash: CryptoService.sha256(refreshToken), userAgent: userAgent?.slice(0, 255), expiresAt: new Date(Date.now() + this.cfg.jwtRefreshTtlDays * 86_400_000) },
    });
    return {
      accessToken,
      refreshToken,
      expiresIn: this.cfg.jwtAccessTtl,
      user: { id: user.id, firstName: user.firstName, lastName: user.lastName, roles: user.roles, isGuest: user.isGuest, providerId: provider?.id, companyId: membership?.companyId, companyRole: membership?.role },
    };
  }
}

export type TokenBundle = Prisma.PromiseReturnType<AuthService['issueTokens']>;
