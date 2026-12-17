import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import { Role } from '@prisma/client';
import { AuthUser } from './auth-user';

export const IS_PUBLIC = 'isPublic';
export const Public = () => SetMetadata(IS_PUBLIC, true);

export const ROLES = 'roles';
/** Restreint l'accès à au moins un des rôles. */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES, roles);

export const REQUIRE_MFA = 'requireMfa';
/** Opération sensible : impose une session authentifiée par second facteur (§24). */
export const RequireMfa = () => SetMetadata(REQUIRE_MFA, true);

export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthUser => {
  return ctx.switchToHttp().getRequest().user;
});
