import { CompanyRole, Role } from '@prisma/client';

export interface AuthUser {
  id: string;
  roles: Role[];
  providerId?: string;
  companyId?: string;
  companyRole?: CompanyRole;
  mfa?: boolean;
}

export const isStaff = (u: AuthUser) => u.roles.includes('ADMIN') || u.roles.includes('SUPPORT');
export const isAdmin = (u: AuthUser) => u.roles.includes('ADMIN');
