import jwt, { SignOptions } from 'jsonwebtoken';
import { env } from '../../config/env';
import { UserRole } from '../users/user.entity';

export interface JwtAccessPayload {
  sub: string;
  email: string;
  role: UserRole;
  companyId: string;
}

export interface JwtRefreshPayload {
  sub: string;
  companyId: string;
  type: 'refresh';
}

export const signAccessToken = (payload: JwtAccessPayload): string =>
  jwt.sign(payload, env.JWT_SECRET, {
    expiresIn: env.JWT_ACCESS_EXPIRES,
  } as SignOptions);

export const signRefreshToken = (payload: Omit<JwtRefreshPayload, 'type'>): string =>
  jwt.sign({ ...payload, type: 'refresh' }, env.JWT_REFRESH_SECRET, {
    expiresIn: env.JWT_REFRESH_EXPIRES,
  } as SignOptions);

export const verifyAccessToken = (token: string): JwtAccessPayload =>
  jwt.verify(token, env.JWT_SECRET) as JwtAccessPayload;

export const verifyRefreshToken = (token: string): JwtRefreshPayload =>
  jwt.verify(token, env.JWT_REFRESH_SECRET) as JwtRefreshPayload;

export interface PasswordResetPayload {
  sub: string;
  email: string;
  type: 'password-reset';
}

export const signPasswordResetToken = (
  userId: string,
  email: string,
  passwordHash: string,
): string =>
  jwt.sign(
    { sub: userId, email, type: 'password-reset' } satisfies PasswordResetPayload,
    `${env.JWT_SECRET}:${passwordHash}`,
    { expiresIn: '30m' },
  );

export const decodePasswordResetToken = (token: string): PasswordResetPayload | null => {
  const decoded = jwt.decode(token);
  if (!decoded || typeof decoded !== 'object') return null;
  const payload = decoded as Partial<PasswordResetPayload>;
  if (!payload.sub || !payload.email || payload.type !== 'password-reset') return null;
  return payload as PasswordResetPayload;
};

export const verifyPasswordResetToken = (
  token: string,
  passwordHash: string,
): PasswordResetPayload =>
  jwt.verify(token, `${env.JWT_SECRET}:${passwordHash}`) as PasswordResetPayload;
