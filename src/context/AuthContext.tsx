import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  getRedirectResult,
  signInWithPopup,
  signInWithRedirect,
  signOut as firebaseSignOut,
} from 'firebase/auth';
import { auth, googleAuthProvider } from '../lib/firebase';
import { apiRequest, setInMemoryToken } from '../lib/api';
import { TRANSLATIONS, type Lang } from '../i18n/translations';
import type { AuthUser } from '../types/auth';

const PENDING_GOOGLE_ROLE_KEY = 'lifeline_pending_google_role';

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  needsSuperAdminSetup: boolean;
  lang: Lang;
  darkMode: boolean;
  activeRoleSlug: string | null;
  setActiveRoleSlug: (slug: string) => void;
  setLang: (lang: Lang) => void;
  toggleDarkMode: () => void;
  t: (typeof TRANSLATIONS)['en'] | (typeof TRANSLATIONS)['bn'];
  setAuthenticatedSession: (accessToken: string, user: AuthUser) => void;
  refreshSession: () => Promise<void>;
  signInWithGoogle: (preferredRoleSlug?: string) => Promise<{ ok: boolean; error?: string }>;
  logout: () => Promise<void>;
  reloadBootstrapStatus: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function formatGoogleAuthError(err: unknown, lang: Lang): string {
  const code = (err as { code?: string })?.code || '';
  if (code === 'auth/unauthorized-domain') {
    return lang === 'bn'
      ? 'এই ডোমেইনটি এখনও Firebase Authorized Domains-এ যুক্ত নয়। নিচের ইউজারনেম ও পাসওয়ার্ড ব্যবহার করে সরাসরি সাইন ইন করুন।'
      : 'This published URL is not yet in Firebase Authorized Domains. Please sign in anytime using the Email/Username & Password below.';
  }
  if (code === 'auth/popup-blocked') {
    return lang === 'bn'
      ? 'ব্রাউজার গুগল পপ-আপ ব্লক করেছে। পপ-আপ অনুমতি দিন অথবা নিচের ইউজারনেম ও পাসওয়ার্ড দিয়ে লগ ইন করুন।'
      : 'Browser blocked the Google sign-in popup. Allow popups or sign in directly using Email/Username & Password below.';
  }
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return lang === 'bn'
      ? 'গুগল পপ-আপ সম্পূর্ণ হওয়ার আগেই বন্ধ হয়েছে। আবার চেষ্টা করুন অথবা নিচের রেডি অ্যাকাউন্ট দিয়ে সহজেই সাইন ইন করুন।'
      : 'Google sign-in popup closed before finishing (common in embedded views). Retry or use the ready Email/Username & Password below.';
  }
  return err instanceof Error ? err.message : 'Google sign-in failed.';
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [needsSuperAdminSetup, setNeedsSuperAdminSetup] = useState(false);
  const [lang, setLangState] = useState<Lang>('en');
  const [darkMode, setDarkMode] = useState(false);
  const [activeRoleSlug, setActiveRoleSlug] = useState<string | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  const pickDefaultRole = (u: AuthUser | null) => {
    if (!u || u.roles.length === 0) return null;
    const primaryApproved = u.roles.find((r) => r.isPrimary && r.approvalStatus === 'APPROVED');
    const anyApproved = u.roles.find((r) => r.approvalStatus === 'APPROVED');
    return primaryApproved?.slug || anyApproved?.slug || u.roles[0].slug;
  };

  const setAuthenticatedSession = (accessToken: string, nextUser: AuthUser) => {
    setInMemoryToken(accessToken);
    setUser(nextUser);
    setNeedsSuperAdminSetup(false);
    if (nextUser.preferredLang === 'bn' || nextUser.preferredLang === 'en') {
      setLangState(nextUser.preferredLang);
    }
    setActiveRoleSlug((prev) =>
      prev && nextUser.roles.some((r) => r.slug === prev) ? prev : pickDefaultRole(nextUser),
    );
  };

  const reloadBootstrapStatus = async () => {
    const res = await apiRequest<{ needsSuperAdminSetup: boolean }>('/auth/bootstrap-status');
    if (res.success && res.data) {
      setNeedsSuperAdminSetup(res.data.needsSuperAdminSetup);
    }
  };

  const syncFirebaseIdToken = async (idToken: string, preferredRoleSlug?: string) => {
    const res = await apiRequest<{ accessToken: string; user: AuthUser }>('/auth/google', {
      method: 'POST',
      body: JSON.stringify({ idToken, preferredRoleSlug }),
    });
    if (!res.success || !res.data) {
      return { ok: false, error: res.error?.message || 'Google sign-in sync failed.' };
    }
    setAuthenticatedSession(res.data.accessToken, res.data.user);
    return { ok: true };
  };

  const refreshSession = async () => {
    const res = await apiRequest<{ accessToken: string; user: AuthUser }>('/auth/refresh', {
      method: 'POST',
    });
    if (res.success && res.data) {
      setAuthenticatedSession(res.data.accessToken, res.data.user);
    } else {
      setInMemoryToken(null);
      setUser(null);
    }
  };

  useEffect(() => {
    (async () => {
      try {
        await reloadBootstrapStatus();
        let syncedFromRedirect = false;
        try {
          const redirectCred = await getRedirectResult(auth);
          if (redirectCred?.user) {
            const preferredRoleSlug = sessionStorage.getItem(PENDING_GOOGLE_ROLE_KEY) || undefined;
            sessionStorage.removeItem(PENDING_GOOGLE_ROLE_KEY);
            const idToken = await redirectCred.user.getIdToken();
            const synced = await syncFirebaseIdToken(idToken, preferredRoleSlug);
            syncedFromRedirect = synced.ok;
          }
        } catch {
          sessionStorage.removeItem(PENDING_GOOGLE_ROLE_KEY);
        }
        if (!syncedFromRedirect) {
          await refreshSession();
        }
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const signInWithGoogle = async (preferredRoleSlug?: string) => {
    const startedAt = Date.now();
    try {
      const cred = await signInWithPopup(auth, googleAuthProvider);
      const idToken = await cred.user.getIdToken();
      return await syncFirebaseIdToken(idToken, preferredRoleSlug);
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      const isTopWindow = typeof window !== 'undefined' && window.self === window.top;
      const closedImmediately = code === 'auth/popup-closed-by-user' && Date.now() - startedAt < 1200;

      if (
        isTopWindow &&
        (code === 'auth/popup-blocked' ||
          code === 'auth/operation-not-supported-in-this-environment' ||
          closedImmediately)
      ) {
        try {
          if (preferredRoleSlug) {
            sessionStorage.setItem(PENDING_GOOGLE_ROLE_KEY, preferredRoleSlug);
          }
          await signInWithRedirect(auth, googleAuthProvider);
          return { ok: true };
        } catch (redirectErr) {
          return { ok: false, error: formatGoogleAuthError(redirectErr, lang) };
        }
      }
      return { ok: false, error: formatGoogleAuthError(err, lang) };
    }
  };

  const logout = async () => {
    await apiRequest('/auth/logout', { method: 'POST' });
    try {
      await firebaseSignOut(auth);
    } catch {
      // ignore if not firebase-signed-in
    }
    setInMemoryToken(null);
    setUser(null);
    setActiveRoleSlug(null);
  };

  const setLang = (next: Lang) => {
    setLangState(next);
  };

  const toggleDarkMode = () => setDarkMode((d) => !d);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        needsSuperAdminSetup,
        lang,
        darkMode,
        activeRoleSlug,
        setActiveRoleSlug,
        setLang,
        toggleDarkMode,
        t: TRANSLATIONS[lang],
        setAuthenticatedSession,
        refreshSession,
        signInWithGoogle,
        logout,
        reloadBootstrapStatus,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
