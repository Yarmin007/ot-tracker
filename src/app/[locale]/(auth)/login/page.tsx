"use client";

import { useLocale, useTranslations } from 'next-intl';
import { authErrorKey } from '@/lib/authErrors';
import { use, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createClient } from '@/lib/supabase/client';
import { isSchoolEmail } from '@/lib/schoolEmail';
import { useRouter } from 'next/navigation';
import { Logo } from '@/components/Logo';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import { InstallApp } from '@/components/InstallApp';

const noop = () => () => {};

/** Installed to the iPhone/iPad Home Screen (its cookies are separate from Safari's). */
function isIosHomeScreenApp() {
  const nav = navigator as Navigator & { standalone?: boolean };
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  return ios && (nav.standalone === true || window.matchMedia('(display-mode: standalone)').matches);
}

const toBase64Url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

const inputClass =
  "w-full px-4 py-3 rounded-xl border border-gray-200 bg-gray-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#991525]/20 focus:border-[#991525] transition-all duration-200 text-gray-900 font-medium";

export default function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error: callbackError } = use(searchParams);
  const t = useTranslations('Auth');
  const tDash = useTranslations('Dashboard');
  const locale = useLocale();
  const [supabase] = useState(() => createClient());
  const router = useRouter();

  const [isLoading, setIsLoading] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  // The page works only once its code has loaded: until then "Sign in" is
  // greyed out, and anything typed (or filled in by the phone) is kept.
  const ready = useSyncExternalStore(noop, () => true, () => false);
  useEffect(() => {
    const typed = (id: string) => (document.getElementById(id) as HTMLInputElement | null)?.value ?? '';
    const e = typed('email');
    const p = typed('password');
    // One-time copy of what the page already shows (typed or autofilled before the code loaded).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (e) setEmail((v) => v || e);
    if (p) setPassword((v) => v || p);
  }, []);
  // Errors passed back from the OAuth callback arrive as ?error=...
  const [error, setError] = useState<string | null>(
    callbackError === 'EmailConfirmed' ? null
    : callbackError === 'ResetLinkElsewhere' ? t('resetLinkElsewhere')
    : callbackError === 'SchoolEmailOnly' ? t('schoolEmailOnly')
    : callbackError ? t('authError')
    : null,
  );
  // A confirmation link opened in another browser still confirms the email.
  const [message, setMessage] = useState<string | null>(callbackError === 'EmailConfirmed' ? t('emailConfirmed') : null);
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  // Offer "resend confirmation email" when sign-in fails because the email isn't confirmed.
  const [canResend, setCanResend] = useState(false);
  const signingUp = mode === 'signup';

  // iPhone Home Screen app: Google sign-in happens in a Safari window and is
  // handed back here. The secret is made in advance so the window can open
  // straight from the tap (iOS blocks windows opened after an await).
  const handoff = useRef<{ secret: string; hash: string } | null>(null);
  const [waitingForGoogle, setWaitingForGoogle] = useState(false);
  useEffect(() => {
    if (!isIosHomeScreenApp() || !crypto.subtle) return;
    const secret = toBase64Url(crypto.getRandomValues(new Uint8Array(32)));
    crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret)).then((buf) => {
      handoff.current = { secret, hash: [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('') };
    });
  }, []);

  // Collect the session once the Safari window has finished signing in.
  useEffect(() => {
    if (!waitingForGoogle || !handoff.current) return;
    const { secret } = handoff.current;
    let stopped = false;
    const startedAt = Date.now();
    const check = async () => {
      if (stopped) return;
      if (Date.now() - startedAt > 10 * 60 * 1000) {
        stopped = true;
        setWaitingForGoogle(false);
        return;
      }
      try {
        const res = await fetch('/api/auth/handoff', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ secret }),
          cache: 'no-store',
        });
        const data = await res.json();
        if (stopped || data.pending) return;
        stopped = true;
        if (!res.ok || !data.access_token) {
          setWaitingForGoogle(false);
          setError(t('authError'));
          return;
        }
        const { error } = await supabase.auth.setSession({ access_token: data.access_token, refresh_token: data.refresh_token });
        if (error) {
          setWaitingForGoogle(false);
          setError(t(authErrorKey(error)));
          return;
        }
        router.replace(`/${locale}`);
        router.refresh();
      } catch {
        /* offline for a moment: try again on the next tick */
      }
    };
    const timer = setInterval(check, 2000);
    const onVisible = () => document.visibilityState === 'visible' && check();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, [waitingForGoogle, supabase, router, locale, t]);

  const handleSignUp = async () => {
    if (!isSchoolEmail(email)) {
      setError(t('schoolEmailOnly'));
      setIsLoading(false);
      return;
    }
    if (password.length < 6) {
      setError(t('passwordTooShort'));
      setIsLoading(false);
      return;
    }
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { emailRedirectTo: `${window.location.origin}/auth/callback?next=/${locale}/onboarding` },
    });
    if (error) {
      setError(t(authErrorKey(error)));
      setIsLoading(false);
      return;
    }
    // Supabase reports success for an email that already has an account (to
    // avoid revealing who is registered) but sends no email: the returned user
    // then has no sign-in identities.
    if (data.user && (data.user.identities?.length ?? 0) === 0) {
      setError(t('alreadyRegistered'));
      setMode('signin');
      setIsLoading(false);
      return;
    }
    if (data.session) {
      // Signed in straight away (email confirmation disabled): ask for their details.
      router.replace(`/${locale}/onboarding`);
      router.refresh();
      return;
    }
    setMessage(t('checkEmail'));
    setMode('signin');
    setIsLoading(false);
  };

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError(null);
    setMessage(null);
    setCanResend(false);

    if (signingUp) {
      await handleSignUp();
      return;
    }

    const { error } = await supabase.auth.signInWithPassword({ email, password });

    if (error) {
      const code = (error as { code?: string }).code;
      if (code === 'email_not_confirmed' || /not confirmed/i.test(error.message)) {
        setError(t('emailNotConfirmed'));
        setCanResend(true);
      } else if (code === 'invalid_credentials' || /invalid login credentials/i.test(error.message)) {
        setError(t('invalidCredentials'));
      } else {
        setError(t(authErrorKey(error)));
      }
      setIsLoading(false);
    } else {
      // The proxy forwards to onboarding if the profile isn't set up yet.
      router.replace(`/${locale}`);
      router.refresh();
    }
  };

  const resendConfirmation = async () => {
    setIsLoading(true);
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email,
      options: { emailRedirectTo: `${window.location.origin}/auth/callback?next=/${locale}/onboarding` },
    });
    setIsLoading(false);
    if (error) {
      setError(t(authErrorKey(error)));
      return;
    }
    setError(null);
    setCanResend(false);
    setMessage(t('confirmationResent'));
  };

  const handleGoogleLogin = async () => {
    setError(null);
    setMessage(null);

    if (handoff.current && isIosHomeScreenApp()) {
      // Must stay synchronous: opens Google sign-in in a Safari window.
      window.open(`/auth/google?h=${handoff.current.hash}&locale=${locale}`, '_blank');
      setWaitingForGoogle(true);
      return;
    }

    setIsGoogleLoading(true);

    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}/auth/callback?next=/${locale}`,
        // Always show Google's account chooser instead of reusing the last account.
        queryParams: { prompt: 'select_account' },
      },
    });

    if (error) {
      setError(t(authErrorKey(error)));
      setIsGoogleLoading(false);
    }
  };

  const handleResetPassword = async () => {
    if (!email) {
      setError(t('enterEmailFirst'));
      return;
    }

    setIsLoading(true);
    setError(null);
    setMessage(null);

    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/auth/callback?next=/${locale}/reset-password`,
    });

    if (error) {
      setError(t(authErrorKey(error)));
    } else {
      setMessage(t('resetSent'));
    }
    setIsLoading(false);
  };

  const busy = isLoading || isGoogleLoading;

  return (
    <div className="flex min-h-screen items-center justify-center bg-linear-to-br from-app via-app to-[#f6e9eb] px-4 py-20 relative">

      <div className="absolute top-6 end-6">
        <LanguageSwitcher />
      </div>

      <div className="home-in w-full max-w-md bg-white p-8 sm:p-10 rounded-3xl shadow-[0_8px_30px_rgb(0,0,0,0.08)] border border-white/60">

        <div className="text-center flex flex-col items-center mb-8">
          <div className="pop p-3 bg-white rounded-full shadow-sm border border-gray-50 mb-4">
            <Logo className="w-20 h-20 drop-shadow-sm" />
          </div>
          <p className="text-sm font-bold text-gray-500">{tDash('schoolName')}</p>
          <h1 className="mt-0.5 text-2xl sm:text-3xl font-extrabold text-[#991525] leading-tight">{tDash('appSubtitle')}</h1>
          <p className="mt-3 text-sm text-gray-500 font-medium">{t('subtitle')}</p>
        </div>

        {error && (
          <div role="alert" className="mb-4 p-3 rounded-lg bg-red-50 border border-red-100 text-sm text-red-600 text-center font-medium">
            {error}
            {canResend && (
              <button type="button" onClick={resendConfirmation} disabled={isLoading} className="block mx-auto mt-2 font-bold underline text-red-700 cursor-pointer disabled:opacity-50">
                {t('resendConfirmation')}
              </button>
            )}
          </div>
        )}
        {message && (
          <div role="status" className="mb-4 p-3 rounded-lg bg-green-50 border border-green-100 text-sm text-green-700 text-center font-medium">
            {message}
          </div>
        )}

        <form onSubmit={handleEmailLogin} className="space-y-5">
          <div>
            <label htmlFor="email" className="block text-sm font-bold text-gray-700 mb-1">{t('email')}</label>
            <input
              id="email"
              type="email"
              autoComplete="email"
              dir="ltr"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className={inputClass}
              placeholder="name@example.com"
            />
          </div>

          <div>
            <div className="flex justify-between items-center mb-1">
              <label htmlFor="password" className="block text-sm font-bold text-gray-700">{t('password')}</label>
              {signingUp ? (
                <span className="text-xs text-gray-500">{t('passwordHint')}</span>
              ) : (
                <button
                  type="button"
                  onClick={handleResetPassword}
                  disabled={busy}
                  className="py-3 -my-3 ps-2 text-xs font-bold text-[#991525] hover:text-[#7a111e] transition-colors cursor-pointer disabled:opacity-50"
                >
                  {t('forgotPassword')}
                </button>
              )}
            </div>
            <input
              id="password"
              type="password"
              autoComplete={signingUp ? 'new-password' : 'current-password'}
              dir="ltr"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              className={inputClass}
              placeholder="••••••••"
            />
          </div>

          <button
            type="submit"
            disabled={busy || !ready}
            className="w-full flex justify-center py-3.5 px-4 border border-transparent rounded-xl shadow-md text-sm font-extrabold text-white bg-[#991525] hover:bg-[#7a111e] focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-[#991525] transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            {isLoading ? (signingUp ? t('creating') : t('signingIn')) : signingUp ? t('createAccount') : t('signIn')}
          </button>

          <p className="text-center text-sm text-gray-600">
            {signingUp ? t('haveAccount') : t('noAccount')}{' '}
            <button
              type="button"
              onClick={() => {
                setMode(signingUp ? 'signin' : 'signup');
                setError(null);
                setMessage(null);
              }}
              className="py-3 -my-3 px-1 font-bold text-[#991525] hover:text-[#7a111e] cursor-pointer"
            >
              {signingUp ? t('signInCta') : t('signUpCta')}
            </button>
          </p>
        </form>

        <div className="mt-8 mb-8 relative">
          <div className="absolute inset-0 flex items-center">
            <div className="w-full border-t border-gray-200"></div>
          </div>
          <div className="relative flex justify-center text-sm">
            <span className="px-4 bg-white text-gray-500 font-medium">{t('orContinueWith')}</span>
          </div>
        </div>

        {waitingForGoogle && (
          <div role="status" className="mb-4 p-4 rounded-xl bg-blue-50 border border-blue-100 text-sm text-blue-900 text-center">
            <p className="font-bold flex items-center justify-center gap-2">
              <span className="w-4 h-4 rounded-full border-2 border-blue-300 border-t-blue-700 animate-spin" aria-hidden="true" />
              {t('googleWaiting')}
            </p>
            <p className="mt-1 text-blue-800">{t('googleWaitingHint')}</p>
            <button type="button" onClick={() => setWaitingForGoogle(false)} className="mt-2 font-bold underline cursor-pointer">
              {t('cancel')}
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={handleGoogleLogin}
          disabled={busy}
          className="w-full flex items-center justify-center gap-3 py-3.5 px-4 rounded-xl border border-gray-200 bg-white text-sm font-bold text-gray-700 shadow-sm hover:bg-gray-50 hover:border-gray-300 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-gray-200 transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
        >
          <svg className="h-5 w-5" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4" />
            <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
            <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05" />
            <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
          </svg>
          {isGoogleLoading ? t('connectingGoogle') : t('login')}
        </button>

        <div className="mt-6">
          <InstallApp variant="link" />
        </div>

      </div>
    </div>
  );
}
