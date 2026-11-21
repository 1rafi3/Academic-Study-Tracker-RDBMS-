import type { Models } from 'appwrite';

/**
 * Unified Authenticated User type (supports both Appwrite Cloud users and local MySQL RDBMS users).
 */
export type AppwriteUser = Models.User<Models.Preferences> & {
  authProvider?: 'appwrite' | 'mysql-rdbms';
};

export type AppwriteSession = Models.Session;

export interface DemoAccountSummary {
  id: string;
  email: string;
  name: string;
  track: string;
  focus: string;
  badgeColor: string;
  counts: {
    semesters: number;
    courses: number;
    classInstances: number;
    academicEvents: number;
  };
}

export interface AuthContextType {
  user: AppwriteUser | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  register: (email: string, password: string, name?: string) => Promise<AppwriteUser>;
  login: (email: string, password: string) => Promise<AppwriteSession>;
  loginDemoUser: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<AppwriteUser | null>;
  getJWT: () => Promise<string | null>;
  authNotification: string | null;
  clearAuthNotification: () => void;
}
