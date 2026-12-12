import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import type { AppwriteUser, AppwriteSession, AuthContextType } from '../types/auth.js';
import {
  getCurrentUser,
  isAppwriteConfigured,
  login as appwriteLogin,
  register as appwriteRegister,
  logout as appwriteLogout,
  createJWT,
} from '../services/appwrite.js';
import {
  API_BASE,
  setAuthFailureHandler,
  clearCachedToken,
  setLocalAuthSession,
  getStoredLocalUser,
  getOrRefreshJWT,
} from '../api/apiClient.js';

const AuthContext = createContext<AuthContextType | undefined>(undefined);

interface LocalLoginResponse {
  success: boolean;
  message?: string;
  data?: {
    token: string;
    user: AppwriteUser;
  };
}

async function authenticateWithLocalMySQL(
  email: string,
  password: string
): Promise<{ token: string; user: AppwriteUser }> {
  const response = await fetch(`${API_BASE}/auth/local-login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });

  const payload = (await response.json()) as LocalLoginResponse;
  if (!response.ok || !payload.success || !payload.data) {
    throw new Error(payload.message || 'Invalid email or password.');
  }

  return payload.data;
}

async function registerWithLocalMySQL(
  email: string,
  password: string,
  name?: string
): Promise<{ token: string; user: AppwriteUser }> {
  const response = await fetch(`${API_BASE}/auth/local-register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, name }),
  });

  const payload = (await response.json()) as LocalLoginResponse;
  if (!response.ok || !payload.success || !payload.data) {
    throw new Error(payload.message || 'Registration failed. Please try again.');
  }

  return payload.data;
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AppwriteUser | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [authNotification, setAuthNotification] = useState<string | null>(null);

  const clearAuthNotification = useCallback(() => {
    setAuthNotification(null);
  }, []);

  const initAuth = useCallback(async () => {
    try {
      const localUser = getStoredLocalUser();
      if (localUser) {
        setUser(localUser);
        return;
      }

      const currentUser = await getCurrentUser();
      setUser(currentUser);
    } catch {
      setUser(null);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    initAuth();
  }, [initAuth]);

  useEffect(() => {
    setAuthFailureHandler((msg: string) => {
      setUser(null);
      setAuthNotification(msg);
    });

    return () => {
      setAuthFailureHandler(null);
    };
  }, []);

  const refreshUser = useCallback(async (): Promise<AppwriteUser | null> => {
    try {
      const localUser = getStoredLocalUser();
      if (localUser) {
        setUser(localUser);
        return localUser;
      }

      const currentUser = await getCurrentUser();
      setUser(currentUser);
      return currentUser;
    } catch {
      setUser(null);
      return null;
    }
  }, []);

  const loginDemoUser = useCallback(
    async (email: string, password: string): Promise<void> => {
      clearAuthNotification();
      clearCachedToken();
      const { token, user: localUser } = await authenticateWithLocalMySQL(email, password);
      const userObj: AppwriteUser = { ...localUser, authProvider: 'mysql-rdbms' };
      setLocalAuthSession(token, userObj);
      setUser(userObj);
    },
    [clearAuthNotification]
  );

  const login = useCallback(
    async (email: string, password: string): Promise<AppwriteSession> => {
      clearAuthNotification();

      // 1. Check MySQL RDBMS user accounts first
      let localAuthError: unknown = null;
      try {
        const { token, user: localUser } = await authenticateWithLocalMySQL(email, password);
        const userObj: AppwriteUser = { ...localUser, authProvider: 'mysql-rdbms' };
        setLocalAuthSession(token, userObj);
        setUser(userObj);
        return {
          $id: token.slice(0, 24),
          userId: userObj.$id,
        } as AppwriteSession;
      } catch (err: unknown) {
        localAuthError = err;
      }

      // 2. Fallback to Appwrite Cloud only if explicitly configured
      if (!isAppwriteConfigured()) {
        throw localAuthError instanceof Error
          ? localAuthError
          : new Error('Invalid email or password.');
      }

      clearCachedToken();
      const session = await appwriteLogin(email, password);
      const currentUser = await getCurrentUser();
      setUser(currentUser);
      return session;
    },
    [clearAuthNotification]
  );

  const register = useCallback(
    async (email: string, password: string, name?: string): Promise<AppwriteUser> => {
      clearAuthNotification();
      clearCachedToken();

      // Register directly in MySQL RDBMS when Appwrite Cloud is not configured
      if (!isAppwriteConfigured()) {
        const { token, user: localUser } = await registerWithLocalMySQL(email, password, name);
        const userObj: AppwriteUser = { ...localUser, authProvider: 'mysql-rdbms' };
        setLocalAuthSession(token, userObj);
        setUser(userObj);
        return userObj;
      }

      const newUser = await appwriteRegister(email, password, name);
      try {
        await appwriteLogin(email, password);
        const currentUser = await getCurrentUser();
        setUser(currentUser);
      } catch {
        setUser(newUser);
      }
      return newUser;
    },
    [clearAuthNotification]
  );

  const logout = useCallback(async (): Promise<void> => {
    const isLocal = getStoredLocalUser() !== null;
    try {
      if (!isLocal) {
        await appwriteLogout();
      }
    } catch {
      // Ignore remote logout errors if session already expired
    } finally {
      clearCachedToken();
      setUser(null);
      setAuthNotification(null);
    }
  }, []);

  const getJWT = useCallback(async (): Promise<string | null> => {
    return getOrRefreshJWT() || createJWT();
  }, []);

  const value: AuthContextType = {
    user,
    isLoading,
    isAuthenticated: Boolean(user),
    register,
    login,
    loginDemoUser,
    logout,
    refreshUser,
    getJWT,
    authNotification,
    clearAuthNotification,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
