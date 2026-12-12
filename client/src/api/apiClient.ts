import { createJWT } from '../services/appwrite.js';
import type { ApiResponse } from '../types/academic.js';
import type { AppwriteUser } from '../types/auth.js';

const rawApiUrl = (import.meta.env.VITE_API_URL || '').trim().replace(/\/+$/, '');

export const API_BASE = rawApiUrl
  ? /^https?:\/\//i.test(rawApiUrl) && !rawApiUrl.endsWith('/api')
    ? `${rawApiUrl}/api`
    : rawApiUrl
  : '/api';

const LOCAL_TOKEN_STORAGE_KEY = 'rdbms_local_auth_token';
const LOCAL_USER_STORAGE_KEY = 'rdbms_local_auth_user';

let cachedJWT: string | null = null;
let tokenExpiresAt = 0;

type AuthFailureHandler = (message: string) => void;
let authFailureHandler: AuthFailureHandler | null = null;

export const setAuthFailureHandler = (handler: AuthFailureHandler | null) => {
  authFailureHandler = handler;
};

export const setLocalAuthSession = (token: string, user: AppwriteUser) => {
  localStorage.setItem(LOCAL_TOKEN_STORAGE_KEY, token);
  localStorage.setItem(LOCAL_USER_STORAGE_KEY, JSON.stringify(user));
  cachedJWT = token;
  tokenExpiresAt = Date.now() + 23 * 60 * 60 * 1000;
};

export const getStoredLocalUser = (): AppwriteUser | null => {
  try {
    const token = localStorage.getItem(LOCAL_TOKEN_STORAGE_KEY);
    const rawUser = localStorage.getItem(LOCAL_USER_STORAGE_KEY);
    if (!token || !rawUser) return null;
    return JSON.parse(rawUser) as AppwriteUser;
  } catch {
    return null;
  }
};

export const getOrRefreshJWT = async (): Promise<string | null> => {
  const localToken = localStorage.getItem(LOCAL_TOKEN_STORAGE_KEY);
  if (localToken) {
    return localToken;
  }

  const now = Date.now();
  if (cachedJWT && tokenExpiresAt - now > 60 * 1000) {
    return cachedJWT;
  }

  try {
    const jwt = await createJWT();
    if (jwt) {
      cachedJWT = jwt;
      tokenExpiresAt = now + 13 * 60 * 1000;
      return jwt;
    }
    cachedJWT = null;
    tokenExpiresAt = 0;
    return null;
  } catch {
    cachedJWT = null;
    tokenExpiresAt = 0;
    return null;
  }
};

export const clearCachedToken = () => {
  cachedJWT = null;
  tokenExpiresAt = 0;
  localStorage.removeItem(LOCAL_TOKEN_STORAGE_KEY);
  localStorage.removeItem(LOCAL_USER_STORAGE_KEY);
};

export async function apiRequest<T>(
  endpoint: string,
  options: RequestInit = {},
  isPublic = false
): Promise<T> {
  const url = endpoint.startsWith('http')
    ? endpoint
    : `${API_BASE}${endpoint.startsWith('/') ? '' : '/'}${endpoint}`;

  const headers = new Headers(options.headers || {});

  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  if (!isPublic) {
    const jwt = await getOrRefreshJWT();
    if (jwt) {
      headers.set('Authorization', `Bearer ${jwt}`);
    }
  }

  const response = await fetch(url, {
    ...options,
    headers,
  });

  if (response.status === 401 && !isPublic) {
    clearCachedToken();
    const expiryMsg = 'Your session has expired. Please log in again.';
    if (authFailureHandler) {
      authFailureHandler(expiryMsg);
    }
    throw new Error(expiryMsg);
  }

  let json: ApiResponse<T>;
  try {
    json = await response.json();
  } catch {
    if (!response.ok) {
      throw new Error(`Request failed with status ${response.status}: ${response.statusText}`);
    }
    return {} as T;
  }

  if (!response.ok || json.success === false) {
    const errorMsg =
      json.errors && json.errors.length > 0
        ? json.errors.join(', ')
        : json.message || `Request failed with status ${response.status}`;
    throw new Error(errorMsg);
  }

  return (json.data !== undefined ? json.data : json) as T;
}

export async function apiBlobRequest(
  endpoint: string,
  options: RequestInit = {},
  isPublic = false
): Promise<Blob> {
  const url = endpoint.startsWith('http')
    ? endpoint
    : `${API_BASE}${endpoint.startsWith('/') ? '' : '/'}${endpoint}`;

  const headers = new Headers(options.headers || {});

  if (!isPublic) {
    const jwt = await getOrRefreshJWT();
    if (jwt) {
      headers.set('Authorization', `Bearer ${jwt}`);
    }
  }

  const response = await fetch(url, {
    ...options,
    headers,
  });

  if (response.status === 401) {
    clearCachedToken();
    const expiryMsg = 'Your session has expired. Please log in again.';
    if (authFailureHandler) {
      authFailureHandler(expiryMsg);
    }
    throw new Error(expiryMsg);
  }

  if (!response.ok) {
    throw new Error(`Download failed with status ${response.status}: ${response.statusText}`);
  }

  return response.blob();
}
