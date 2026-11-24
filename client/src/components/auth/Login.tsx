import React, { useState, useEffect } from 'react';
import {
  Mail,
  Lock,
  Eye,
  EyeOff,
  LogIn,
  Loader2,
  AlertCircle,
  Info,
  Users,
  Database,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.js';
import { API_BASE } from '../../api/apiClient.js';
import type { DemoAccountSummary } from '../../types/auth.js';

interface LoginProps {
  onSwitchToRegister: () => void;
}

const DEMO_DEFAULT_PASSWORD = 'DemoPass123!';

export const Login: React.FC<LoginProps> = ({ onSwitchToRegister }) => {
  const { login, loginDemoUser, authNotification, clearAuthNotification } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [loadingDemoEmail, setLoadingDemoEmail] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [demoAccounts, setDemoAccounts] = useState<DemoAccountSummary[]>([]);

  useEffect(() => {
    let active = true;
    fetch(`${API_BASE}/auth/demo-accounts`)
      .then((res) => res.json())
      .then((json) => {
        if (active && json?.success && Array.isArray(json.data)) {
          setDemoAccounts(json.data);
        }
      })
      .catch(() => {
        // Silently ignore if backend is not yet started
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    clearAuthNotification();

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setErrorMessage('Please enter your email address.');
      return;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(trimmedEmail)) {
      setErrorMessage('Please enter a valid email address (e.g., student@university.edu).');
      return;
    }

    if (!password) {
      setErrorMessage('Please enter your password.');
      return;
    }

    try {
      setIsSubmitting(true);
      await login(trimmedEmail, password);
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to log in. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleQuickDemoLogin = async (demoEmail: string) => {
    setErrorMessage(null);
    clearAuthNotification();
    try {
      setLoadingDemoEmail(demoEmail);
      await loginDemoUser(demoEmail, DEMO_DEFAULT_PASSWORD);
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Could not sign in to demo account. Ensure MySQL and backend server are running.'
      );
    } finally {
      setLoadingDemoEmail(null);
    }
  };

  return (
    <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Left Column: Standard Login Form */}
      <div className="lg:col-span-5 p-7 rounded-3xl bg-slate-900/90 border border-slate-800/80 shadow-2xl backdrop-blur-xl space-y-5">
        <div className="text-center space-y-1.5">
          <h2 className="text-2xl font-extrabold text-slate-100 tracking-tight">
            Welcome Back
          </h2>
          <p className="text-xs text-slate-400">
            Sign in with your account or pick a pre-configured MySQL demo profile.
          </p>
        </div>

        {authNotification && (
          <div className="p-3.5 rounded-2xl bg-amber-950/70 border border-amber-800/80 text-amber-200 text-xs flex items-start gap-2.5">
            <Info className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div className="flex-1 leading-relaxed">{authNotification}</div>
          </div>
        )}

        {errorMessage && (
          <div className="p-3.5 rounded-2xl bg-rose-950/70 border border-rose-800/80 text-rose-200 text-xs flex items-start gap-2.5 animate-in fade-in">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <div className="flex-1 leading-relaxed">{errorMessage}</div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
              <Mail className="w-3.5 h-3.5 text-indigo-400" />
              Email Address
            </label>
            <input
              type="email"
              autoComplete="email"
              placeholder="student@university.edu"
              value={email}
              disabled={isSubmitting || Boolean(loadingDemoEmail)}
              onChange={(e) => {
                setEmail(e.target.value);
                if (errorMessage) setErrorMessage(null);
              }}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-100 text-xs font-medium placeholder:text-slate-600 focus:outline-hidden focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition disabled:opacity-50"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-indigo-400" />
              Password
            </label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                placeholder="Enter your password"
                value={password}
                disabled={isSubmitting || Boolean(loadingDemoEmail)}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (errorMessage) setErrorMessage(null);
                }}
                className="w-full px-3.5 py-2.5 pr-10 rounded-xl bg-slate-950 border border-slate-800 text-slate-100 text-xs font-medium placeholder:text-slate-600 focus:outline-hidden focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition disabled:opacity-50"
              />
              <button
                type="button"
                tabIndex={-1}
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 transition cursor-pointer"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={isSubmitting || Boolean(loadingDemoEmail)}
            className="w-full mt-2 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 active:bg-indigo-700 text-white text-xs font-bold shadow-lg shadow-indigo-600/25 transition cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin text-white" />
                Signing In...
              </>
            ) : (
              <>
                <LogIn className="w-4 h-4" />
                Sign In
              </>
            )}
          </button>
        </form>

        <div className="pt-2 text-center border-t border-slate-800/80">
          <p className="text-xs text-slate-400">
            Don't have an account?{' '}
            <button
              type="button"
              onClick={onSwitchToRegister}
              className="text-indigo-400 hover:text-indigo-300 font-bold transition cursor-pointer hover:underline"
            >
              Create Account
            </button>
          </p>
        </div>
      </div>

      {/* Right Column: Live Pre-Seeded MySQL RDBMS Demo Accounts */}
      <div className="lg:col-span-7 p-6 rounded-3xl bg-slate-900/90 border border-slate-800/80 shadow-2xl backdrop-blur-xl space-y-4">
        <div className="flex items-start justify-between gap-3 border-b border-slate-800/80 pb-3.5">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="p-1.5 rounded-lg bg-indigo-500/15 border border-indigo-500/30 text-indigo-400">
                <Users className="w-4 h-4" />
              </span>
              <h3 className="text-sm font-bold text-slate-100">
                Pre-Configured Demo Accounts (MySQL RDBMS)
              </h3>
            </div>
            <p className="text-[11px] text-slate-400">
              Each student has isolated semesters, courses, routines, attendance & events in{' '}
              <code className="text-indigo-300">academic_tracker_db</code>. Password:{' '}
              <code className="px-1.5 py-0.5 rounded bg-slate-950 border border-slate-800 text-emerald-300 font-mono">
                {DEMO_DEFAULT_PASSWORD}
              </code>
            </p>
          </div>
          <span className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-[10px] font-semibold">
            <Database className="w-3 h-3" />
            Live Multi-Tenant
          </span>
        </div>

        {demoAccounts.length === 0 ? (
          <div className="p-5 rounded-2xl bg-slate-950/60 border border-slate-800 text-center text-xs text-slate-400 space-y-1">
            <p className="font-semibold text-slate-300">No demo accounts detected from MySQL yet</p>
            <p>Import <code className="text-indigo-300">database_docs/seed.sql</code> and start the backend server to enable one-click demo profiles.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {demoAccounts.map((acc) => {
              const isBusy = loadingDemoEmail === acc.email;
              return (
                <div
                  key={acc.id}
                  className="p-3.5 rounded-2xl bg-slate-950/80 border border-slate-800/90 hover:border-indigo-500/50 transition flex flex-col justify-between gap-3"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wide border"
                        style={{
                          backgroundColor: `${acc.badgeColor}18`,
                          borderColor: `${acc.badgeColor}45`,
                          color: acc.badgeColor,
                        }}
                      >
                        {acc.track}
                      </span>
                    </div>
                    <h4 className="text-sm font-bold text-slate-100 truncate">
                      {acc.name}
                    </h4>
                    <p className="text-[11px] font-mono text-indigo-300/90 truncate">
                      {acc.email}
                    </p>
                    <p className="text-[11px] text-slate-400 leading-snug">
                      {acc.focus}
                    </p>
                  </div>

                  <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between gap-2">
                    <span className="text-[10px] text-slate-400">
                      <strong className="text-slate-200">{acc.counts.courses}</strong> courses •{' '}
                      <strong className="text-slate-200">{acc.counts.classInstances}</strong> classes
                    </span>
                    <button
                      type="button"
                      disabled={isSubmitting || Boolean(loadingDemoEmail)}
                      onClick={() => handleQuickDemoLogin(acc.email)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-semibold transition cursor-pointer disabled:opacity-50"
                    >
                      {isBusy ? (
                        <>
                          <Loader2 className="w-3 h-3 animate-spin" />
                          <span>Entering...</span>
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-3 h-3" />
                          <span>Sign In</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
