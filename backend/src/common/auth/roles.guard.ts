import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Role } from '@prisma/client';
import { AuthUser } from './auth-user';
import { REQUIRE_MFA, ROLES } from './decorators';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  canActivate(ctx: ExecutionContext): boolean {
    const roles = this.reflector.getAllAndOverride<Role[]>(ROLES, [ctx.getHandler(), ctx.getClass()]);
    const mfa = this.reflector.getAllAndOverride<boolean>(REQUIRE_MFA, [ctx.getHandler(), ctx.getClass()]);
    const user: AuthUser | undefined = ctx.switchToHttp().getRequest().user;
    if (roles?.length && !user?.roles?.some((r) => roles.includes(r))) {
      throw new ForbiddenException({ code: 'FORBIDDEN_ROLE', message: 'Droits insuffisants' });
    }
    if (mfa && !user?.mfa) {
      throw new ForbiddenException({ code: 'MFA_REQUIRED', message: 'Authentification forte requise pour cette opération' });
    }
    return true;
  }
}
