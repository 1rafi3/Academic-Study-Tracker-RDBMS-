import crypto from 'crypto';
import type { AuthenticatedUser } from '../types/auth.types.js';

const LOCAL_TOKEN_ISSUER = 'academic-tracker-rdbms';
const TOKEN_TTL_SECONDS = 24 * 60 * 60; // 24 hours

export class LocalAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LocalAuthError';
  }
}

const DEFAULT_LOCAL_SECRET = 'academic-tracker-rdbms-local-secret-2026';

const getTokenSecret = (): string => {
  return (
    process.env.AUTH_TOKEN_SECRET ||
    process.env.LEGACY_MIGRATION_SECRET ||
    DEFAULT_LOCAL_SECRET
  );
};

export const warnIfWeakProductionSecret = (): void => {
  if (process.env.NODE_ENV !== 'production') return;
  const secret = (process.env.AUTH_TOKEN_SECRET || '').trim();
  if (!secret || secret.startsWith('change_me') || secret === DEFAULT_LOCAL_SECRET || secret.length < 16) {
    console.warn(
      '⚠️ [Security] AUTH_TOKEN_SECRET is unset or weak in production. Configure a strong >=32-char AUTH_TOKEN_SECRET env var.'
    );
  }
};

const toBase64Url = (input: string | Buffer): string => {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
};

const fromBase64Url = (input: string): Buffer => {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64');
};

/**
 * Generates a salted scrypt password hash stored in MySQL `users.password_hash`.
 */
export const hashPassword = (password: string): string => {
  const salt = crypto.randomBytes(16).toString('hex');
  const derivedKey = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derivedKey}`;
};

/**
 * Verifies a plaintext password against a stored `salt:hash` using constant-time comparison.
 */
export const verifyPassword = (password: string, storedHash: string): boolean => {
  if (!password || !storedHash || !storedHash.includes(':')) {
    return false;
  }
  const [salt, expectedHex] = storedHash.split(':');
  if (!salt || !expectedHex) return false;

  const derived = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(derived, expectedBuf);
};

/**
 * Signs an HS256 JWT token for an authenticated MySQL RDBMS user.
 */
export const signLocalAuthToken = (user: AuthenticatedUser): string => {
  const now = Math.floor(Date.now() / 1000);
  const header = toBase64Url(
    JSON.stringify({
      alg: 'HS256',
      typ: 'JWT',
      iss: LOCAL_TOKEN_ISSUER,
    })
  );
  const payload = toBase64Url(
    JSON.stringify({
      sub: user.userId,
      email: user.email || '',
      name: user.name || '',
      iat: now,
      exp: now + TOKEN_TTL_SECONDS,
    })
  );

  const signingInput = `${header}.${payload}`;
  const signature = toBase64Url(
    crypto.createHmac('sha256', getTokenSecret()).update(signingInput).digest()
  );

  return `${signingInput}.${signature}`;
};

/**
 * Verifies an HS256 local token if issued by `academic-tracker-rdbms`.
 * Returns `null` if the token is NOT a local token (e.g., an Appwrite Cloud JWT or test token).
 * Throws `LocalAuthError` if the token claims to be local but fails signature or expiry checks.
 */
export const verifyLocalAuthToken = (token: string): AuthenticatedUser | null => {
  const parts = token.split('.');
  if (parts.length !== 3) {
    return null;
  }

  let headerObj: { alg?: string; iss?: string } | null = null;
  try {
    headerObj = JSON.parse(fromBase64Url(parts[0]).toString('utf8'));
  } catch {
    return null;
  }

  if (!headerObj || headerObj.iss !== LOCAL_TOKEN_ISSUER) {
    return null;
  }

  if (headerObj.alg !== 'HS256') {
    throw new LocalAuthError('Unsupported local token algorithm.');
  }

  const signingInput = `${parts[0]}.${parts[1]}`;
  const expectedSig = toBase64Url(
    crypto.createHmac('sha256', getTokenSecret()).update(signingInput).digest()
  );

  const providedBuf = Buffer.from(parts[2]);
  const expectedBuf = Buffer.from(expectedSig);
  if (
    providedBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(providedBuf, expectedBuf)
  ) {
    throw new LocalAuthError('Invalid local token signature.');
  }

  let payloadObj: { sub?: string; email?: string; name?: string; exp?: number };
  try {
    payloadObj = JSON.parse(fromBase64Url(parts[1]).toString('utf8'));
  } catch {
    throw new LocalAuthError('Malformed local token payload.');
  }

  const now = Math.floor(Date.now() / 1000);
  if (!payloadObj.sub || !payloadObj.exp || payloadObj.exp <= now) {
    throw new LocalAuthError('Local authentication token has expired.');
  }

  return {
    userId: payloadObj.sub,
    email: payloadObj.email || '',
    name: payloadObj.name || '',
  };
};
