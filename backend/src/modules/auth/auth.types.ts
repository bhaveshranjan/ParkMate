import type { Request } from 'express';

export enum UserRole {
  DRIVER = 'DRIVER',
  HOST = 'HOST',
  ADMIN = 'ADMIN',
}

export enum AccountStatus {
  ACTIVE = 'ACTIVE',
  SUSPENDED = 'SUSPENDED',
  DELETED = 'DELETED',
}

export interface AuthenticatedUser {
  sub: string;
  email: string;
  role: UserRole;
}

export type AuthenticatedRequest = Request & {
  user: AuthenticatedUser;
};
