import React, { useEffect, useState } from 'react';
import { CheckCircle2, KeyRound, Mail, Phone, RefreshCw, ShieldAlert, Sparkles } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import type { AuthUser } from '../types/auth';

export function VerificationCenter({ onComplete }: { onComplete?: () => void }) {
  const { user, lang, t, setAuthenticatedSession, refreshSession, logout } = useAuth();
  const [otp, setOtp] = useState('');
  const [emailToken, setEmailToken] = useState('');
  const [generatedOtp, setGeneratedOtp] = useState<string | null>(null);
  const [generatedEmailToken, setGeneratedEmailToken] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const generateInAppCodes = async (autoFill = false) => {
    setError(null);
    const res = await apiRequest<{ otp: string; emailToken: string; expiresInMinutes: number }>(
      '/auth/generate-inapp-otp',
      { method: 'POST' },
    );
    if (res.success && res.data) {
      setGeneratedOtp(res.data.otp);
      setGeneratedEmailToken(res.data.emailToken);
      if (autoFill) {
        setOtp(res.data.otp);
        setEmailToken(res.data.emailToken);
      }
      setMessage(
        lang === 'bn'
          ? `নতুন র‍্যান্ডম ৬-সংখ্যার ওটিপি তৈরি হয়েছে (${res.data.otp})। যাচাই বাটনে ক্লিক করুন অথবা ওটিপি ছাড়াই প্রবেশ করুন।`
          : `Random 6-digit OTP generated in-app (${res.data.otp}). Click Verify OTP or activate without SMS below.`,
      );
    }
  };

  useEffect(() => {
    if (user && user.status === 'PENDING_VERIFICATION' && !generatedOtp) {
      void generateInAppCodes(true);
    }
  }, [user?.id]);

  if (!user) return null;

  const applyVerifiedUser = async (updatedUser?: AuthUser) => {
    await refreshSession();
    if (updatedUser && updatedUser.status !== 'PENDING_VERIFICATION') {
      onComplete?.();
    } else {
      onComplete?.();
    }
  };

  const verifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      const res = await apiRequest<{ user: AuthUser }>('/auth/verify-otp', {
        method: 'POST',
        body: JSON.stringify({ otp }),
      });
      if (!res.success) {
        setError(res.error?.message || 'OTP verification failed.');
        return;
      }
      setMessage(lang === 'bn' ? 'ওটিপি যাচাই সম্পন্ন হয়েছে।' : 'OTP verified successfully.');
      await applyVerifiedUser(res.data?.user);
    } finally {
      setBusy(false);
    }
  };

  const verifyEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      const res = await apiRequest<{ user: AuthUser }>('/auth/verify-email', {
        method: 'POST',
        body: JSON.stringify({ token: emailToken }),
      });
      if (!res.success) {
        setError(res.error?.message || 'Email verification failed.');
        return;
      }
      setMessage(lang === 'bn' ? 'ইমেইল যাচাই সম্পন্ন হয়েছে।' : 'Email verified successfully.');
      await applyVerifiedUser(res.data?.user);
    } finally {
      setBusy(false);
    }
  };

  const verifyWithoutSms = async () => {
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      const res = await apiRequest<{ user: AuthUser }>('/auth/verify-instant', {
        method: 'POST',
      });
      if (!res.success || !res.data) {
        setError(res.error?.message || 'Instant verification failed.');
        return;
      }
      setMessage(
        lang === 'bn'
          ? 'মোবাইল ওটিপি ছাড়াই অ্যাকাউন্ট সক্রিয় হয়েছে!'
          : 'Account verified without requiring mobile SMS!',
      );
      await applyVerifiedUser(res.data.user);
    } finally {
      setBusy(false);
    }
  };

  const resend = async (channel: 'EMAIL' | 'OTP') => {
    setError(null);
    setMessage(null);
    const res = await apiRequest<{ message: string; inAppCode?: string }>('/auth/resend-verification', {
      method: 'POST',
      body: JSON.stringify({ channel }),
    });
    if (res.success) {
      if (res.data?.inAppCode) {
        if (channel === 'OTP') {
          setGeneratedOtp(res.data.inAppCode);
          setOtp(res.data.inAppCode);
        } else {
          setGeneratedEmailToken(res.data.inAppCode);
          setEmailToken(res.data.inAppCode);
        }
      }
      setMessage(
        res.data?.inAppCode
          ? `New ${channel} random code generated: ${res.data.inAppCode}`
          : `New ${channel} verification code issued.`,
      );
    } else {
      setError(res.error?.message || 'Could not generate new verification code.');
    }
  };

  void setAuthenticatedSession;

  return (
    <div className="max-w-3xl mx-auto p-6 sm:p-8 space-y-6">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div>
            <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
              {t.verifyTitle}
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">{t.verifySubtitle}</p>
          </div>
          <button
            type="button"
            onClick={() => void logout()}
            className="px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            {t.signOut}
          </button>
        </div>

        {/* In-App Random OTP & No-SMS Verification Helper */}
        <div className="p-4 rounded-xl border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/70 dark:bg-emerald-950/30 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5">
              <p className="text-xs font-bold text-emerald-950 dark:text-emerald-200 flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-[#006A4E] dark:text-emerald-400" />
                {lang === 'bn'
                  ? 'মোবাইল এসএমএস ছাড়া ইন-অ্যাপ র‍্যান্ডম ওটিপি যাচাই'
                  : 'In-App Random OTP & Instant Verification (No Phone SMS Needed)'}
              </p>
              <p className="text-[11px] text-emerald-900/80 dark:text-emerald-300/80">
                {lang === 'bn'
                  ? 'ফোনে এসএমএস না গেলেও নিচের র‍্যান্ডম ওটিপি দিয়ে অথবা সরাসরি যাচাই করুন।'
                  : 'Generate a random 6-digit OTP right inside the app or verify immediately without waiting for phone SMS.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void generateInAppCodes(true)}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900 text-emerald-900 dark:text-emerald-200 hover:bg-emerald-100/60 dark:hover:bg-slate-800 inline-flex items-center gap-1.5"
              >
                <KeyRound className="w-3.5 h-3.5" />
                {lang === 'bn' ? 'নতুন র‍্যান্ডম ওটিপি তৈরি' : 'Generate Random OTP'}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void verifyWithoutSms()}
                className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#006A4E] text-white hover:opacity-90 disabled:opacity-50"
              >
                {lang === 'bn' ? 'ওটিপি ছাড়াই সক্রিয় করুন' : 'Continue Without OTP (Activate)'}
              </button>
            </div>
          </div>

          {(generatedOtp || generatedEmailToken) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1 text-xs">
              {generatedOtp && (
                <div className="px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800 flex items-center justify-between gap-2">
                  <span className="text-slate-600 dark:text-slate-400">
                    {lang === 'bn' ? 'র‍্যান্ডম ওটিপি:' : 'Generated 6-Digit OTP:'}
                  </span>
                  <code className="font-mono font-bold text-sm tracking-widest text-[#006A4E] dark:text-emerald-400 select-all">
                    {generatedOtp}
                  </code>
                </div>
              )}
              {generatedEmailToken && (
                <div className="px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800 flex items-center justify-between gap-2 min-w-0">
                  <span className="text-slate-600 dark:text-slate-400 shrink-0">
                    {lang === 'bn' ? 'টোকেন:' : 'Email Token:'}
                  </span>
                  <code className="font-mono text-[11px] text-slate-800 dark:text-slate-200 truncate select-all">
                    {generatedEmailToken}
                  </code>
                </div>
              )}
            </div>
          )}
        </div>

        {error && (
          <div className="p-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300 flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
        {message && (
          <div className="p-3 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{message}</span>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Phone OTP Card */}
          <form
            onSubmit={verifyOtp}
            className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 space-y-3"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Phone className="w-4 h-4 text-slate-500" />
                <span>{t.otpCode}</span>
              </div>
              <span className="text-xs font-mono text-slate-500">
                {user.phoneVerified ? 'Verified' : 'Pending'}
              </span>
            </div>
            <input
              type="text"
              maxLength={6}
              value={otp}
              onChange={(e) => setOtp(e.target.value)}
              placeholder="000000"
              disabled={user.phoneVerified}
              className="w-full px-3 py-2 text-sm font-mono tracking-widest rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <div className="flex items-center gap-2">
              <button
                type="submit"
                disabled={busy || user.phoneVerified}
                className="flex-1 py-2 px-3 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 disabled:opacity-50"
              >
                {user.phoneVerified ? 'Verified' : t.verifyOtpBtn}
              </button>
              <button
                type="button"
                onClick={() => void resend('OTP')}
                className="p-2 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
                title={t.resendOtp}
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </div>
          </form>

          {/* Email Verification Card */}
          <form
            onSubmit={verifyEmail}
            className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 space-y-3"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Mail className="w-4 h-4 text-slate-500" />
                <span>{t.emailToken}</span>
              </div>
              <span className="text-xs font-mono text-slate-500">
                {user.emailVerified ? 'Verified' : 'Pending'}
              </span>
            </div>
            <input
              type="text"
              value={emailToken}
              onChange={(e) => setEmailToken(e.target.value)}
              placeholder="Paste email token"
              disabled={user.emailVerified}
              className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <div className="flex items-center gap-2">
              <button
                type="submit"
                disabled={busy || user.emailVerified}
                className="flex-1 py-2 px-3 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 disabled:opacity-50"
              >
                {user.emailVerified ? 'Verified' : t.verifyEmailBtn}
              </button>
              <button
                type="button"
                onClick={() => void resend('EMAIL')}
                className="p-2 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
                title={t.resendEmail}
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
