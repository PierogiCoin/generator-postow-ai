'use client';

import React, { useState, useContext, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { AuthContext, AuthContextType } from '../contexts/AuthContext';

interface SignUpModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSwitchToLogin: () => void;
}

export const SignUpModal: React.FC<SignUpModalProps> = ({ isOpen, onSwitchToLogin, onClose }) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [validationErrors, setValidationErrors] = useState({ email: '', password: '' });
  const [isLoading, setIsLoading] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  
  const auth = useContext(AuthContext) as AuthContextType;
  const { t } = useTranslation();

  useEffect(() => {
    if (isOpen) {
        setIsClosing(false);
        // Reset state on open
        setEmail('');
        setPassword('');
        setShowPassword(false);
        setError(null);
        setValidationErrors({ email: '', password: '' });
        setTermsAccepted(false);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const validateField = (name: 'email' | 'password', value: string) => {
    let fieldError = '';
    switch (name) {
      case 'email':
        if (!value) {
          fieldError = t('auth.loginErrorEmailRequired');
        } else if (!/\S+@\S+\.\S+/.test(value)) {
          fieldError = t('auth.loginErrorEmailInvalid');
        }
        break;
      case 'password':
        if (!value) {
          fieldError = t('auth.loginErrorPasswordRequired');
        } else if (value.length < 6) {
          fieldError = t('auth.signupErrorPasswordLength');
        }
        break;
      default:
        break;
    }
    setValidationErrors(prev => ({ ...prev, [name]: fieldError }));
    return fieldError === '';
  };

  const handleBlur = (e: React.FocusEvent<HTMLInputElement>) => {
    const { name, value } = e.target as { name: 'email' | 'password', value: string };
    validateField(name, value);
  };


  const handleClose = () => {
    if (isLoading || isClosing) return;
    setIsClosing(true);
    setTimeout(() => {
        onClose();
    }, 300); // Animation duration
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const isEmailValid = validateField('email', email);
    const isPasswordValid = validateField('password', password);

    if (!isEmailValid || !isPasswordValid) return;
    if (!termsAccepted) {
      setError(t('auth.signupTermsRequired'));
      return;
    }

    setIsLoading(true);
    try {
      await auth.signup(email, password);
      handleClose();
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : t('auth.signupErrorGeneric');
      setError(errorMessage);
    } finally {
      setIsLoading(false);
    }
  };

  const handleGoogle = async () => {
    if (!termsAccepted) {
      setError(t('auth.signupTermsRequired'));
      return;
    }
    setError(null);
    setIsLoading(true);
    try {
      await auth.loginWithGoogle();
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : t('auth.loginErrorGoogle');
      setError(errorMessage);
      setIsLoading(false);
    }
  };
  
  const isSubmitDisabled = isLoading || !!validationErrors.email || !!validationErrors.password || !email || !password || !termsAccepted;

  if (!isOpen && !isClosing) return null;

  return (
    <div 
      className={`fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-50 transition-opacity duration-300 ease-out ${isOpen && !isClosing ? 'opacity-100' : 'opacity-0'}`}
      onClick={handleClose}
    >
      <div 
        role="dialog"
        aria-modal="true"
        aria-labelledby="signup-modal-title"
        className={`relative bg-white/95 dark:bg-[#0a1220]/95 backdrop-blur-xl border border-slate-200/80 dark:border-white/10 rounded-2xl shadow-2xl p-6 sm:p-8 w-full max-w-md m-4 transform transition-all duration-300 ease-out overflow-hidden ${isOpen && !isClosing ? 'opacity-100 scale-100' : 'opacity-0 scale-95'}`}
        onClick={e => e.stopPropagation()}
      >
        <div className="absolute -top-24 -left-24 w-48 h-48 bg-[var(--hero-accent)]/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 -right-24 w-48 h-48 bg-blue-500/10 rounded-full blur-3xl pointer-events-none" />

        <button
          type="button"
          onClick={handleClose}
          aria-label={t('auth.loginCloseAria')}
          className="absolute top-4 right-4 p-2 min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5 rounded-xl transition-all"
        >
          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
        <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-center" style={{ color: 'var(--hero-accent)' }}>
          {t('auth.signupEyebrow')}
        </p>
        <h2 id="signup-modal-title" className="mt-1.5 font-display text-2xl sm:text-3xl font-black text-center text-slate-900 dark:text-white tracking-tight">
          {t('auth.signupTitle')}
        </h2>
        <p className="text-center text-slate-500 dark:text-slate-400 mt-1.5 mb-6 text-xs sm:text-sm">
          {t('auth.signupSubtitle')}
        </p>
        
        <button
          type="button"
          onClick={handleGoogle}
          disabled={isLoading}
          className="w-full flex items-center justify-center gap-3 border border-slate-200 dark:border-white/15 bg-white dark:bg-[#071018] text-slate-800 dark:text-slate-100 font-bold text-sm py-3.5 px-4 rounded-xl hover:bg-slate-50 dark:hover:bg-white/5 hover:border-slate-300 dark:hover:border-white/25 active:scale-[0.99] disabled:opacity-50 transition-all mb-2.5 shadow-sm"
        >
          <svg className="w-5 h-5" viewBox="0 0 24 24" aria-hidden="true">
            <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
            <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
            <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
            <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
          </svg>
          {t('auth.signupGoogle')}
        </button>

        {/* Przycisk logowania jako Gość Demo */}
        <button
          type="button"
          onClick={async () => {
            setIsLoading(true);
            try {
              await auth.signup('gosc@generator-postow.pl', 'demo123');
              handleClose();
            } finally {
              setIsLoading(false);
            }
          }}
          disabled={isLoading}
          className="w-full flex items-center justify-center gap-2 border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 font-bold text-xs sm:text-sm py-3 px-4 rounded-xl active:scale-[0.99] disabled:opacity-50 transition-all mb-4"
        >
          <span>⚡ Wypróbuj jako Gość (Bez rejestracji)</span>
        </button>

        <div className="relative mb-5">
          <div className="absolute inset-0 flex items-center"><div className="w-full border-t border-slate-200 dark:border-white/10" /></div>
          <div className="relative flex justify-center text-xs"><span className="px-3 bg-white dark:bg-[#0a1220] text-slate-400 font-medium">{t('auth.loginOrEmail')}</span></div>
        </div>

        <label className="flex items-start gap-2.5 mb-4 cursor-pointer">
          <input
            type="checkbox"
            checked={termsAccepted}
            onChange={(e) => setTermsAccepted(e.target.checked)}
            className="mt-0.5 rounded border-slate-300 dark:border-slate-700 text-[var(--hero-accent)] focus:ring-[var(--hero-accent)]"
          />
          <span className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            {t('auth.signupTermsLabel', {
              terms: t('auth.signupTermsLink'),
              privacy: t('auth.signupPrivacyLink')
            })}
          </span>
        </label>

        <div className="relative mb-5">
          <div className="absolute inset-0 flex items-center"><div className="w-full border-t border-slate-200 dark:border-white/10" /></div>
          <div className="relative flex justify-center text-xs"><span className="px-3 bg-white dark:bg-[#0a1220] text-slate-400 font-medium">{t('auth.signupOrEmail')}</span></div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div className="bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-400 p-3 rounded-xl text-sm flex items-start gap-2.5 animate-fade-in">
              <svg className="w-5 h-5 flex-shrink-0 text-red-500 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              <span>{error}</span>
            </div>
          )}
          
          <div>
            <label htmlFor="signup-email" className="block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-1.5">
              {t('auth.signupEmailLabel')}
            </label>
            <div className="relative">
              <input
                type="email"
                id="signup-email"
                name="email"
                value={email}
                autoFocus
                autoComplete="email"
                onChange={e => setEmail(e.target.value)}
                onBlur={handleBlur}
                required
                className={`w-full bg-slate-50/80 dark:bg-[#071018]/90 border rounded-xl py-3 pl-3.5 pr-10 text-sm font-medium text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:border-[var(--hero-accent)] transition-all ${validationErrors.email ? 'border-red-500 focus:ring-red-500/30' : 'border-slate-200 dark:border-white/10 focus:ring-[var(--hero-accent)]/30'}`}
                placeholder={t('auth.signupEmailPlaceholder')}
                aria-invalid={!!validationErrors.email}
                aria-describedby={validationErrors.email ? "signup-email-error" : undefined}
              />
              <div className="absolute inset-y-0 right-0 flex items-center pr-3 pointer-events-none text-slate-400">
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 12a4 4 0 10-8 0 4 4 0 008 0zm0 0v1.5a2.5 2.5 0 005 0V12a9 9 0 10-9 9m4.5-1.206a8.959 8.959 0 01-4.5 1.207" />
                </svg>
              </div>
            </div>
            {validationErrors.email && <p id="signup-email-error" className="text-red-500 text-xs mt-1.5 font-medium">{validationErrors.email}</p>}
          </div>
          
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="signup-password" className="block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                {t('auth.signupPasswordLabel')}
              </label>
            </div>
            <div className="relative">
              <input
                type={showPassword ? "text" : "password"}
                id="signup-password"
                name="password"
                value={password}
                autoComplete="new-password"
                onChange={e => setPassword(e.target.value)}
                onBlur={handleBlur}
                required
                minLength={6}
                className={`w-full bg-slate-50/80 dark:bg-[#071018]/90 border rounded-xl py-3 pl-3.5 pr-11 text-sm font-medium text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:border-[var(--hero-accent)] transition-all ${validationErrors.password ? 'border-red-500 focus:ring-red-500/30' : 'border-slate-200 dark:border-white/10 focus:ring-[var(--hero-accent)]/30'}`}
                placeholder={t('auth.signupPasswordPlaceholder')}
                aria-invalid={!!validationErrors.password}
                aria-describedby={validationErrors.password ? "signup-password-error" : undefined}
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                tabIndex={-1}
                aria-label={showPassword ? "Ukryj hasło" : "Pokaż hasło"}
                className="absolute inset-y-0 right-0 flex items-center pr-3 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors"
              >
                {showPassword ? (
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l18 18" />
                  </svg>
                ) : (
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                  </svg>
                )}
              </button>
            </div>
            {validationErrors.password && <p id="signup-password-error" className="text-red-500 text-xs mt-1.5 font-medium">{validationErrors.password}</p>}
          </div>

          <button
            type="submit"
            disabled={isSubmitDisabled}
            className="w-full flex items-center justify-center gap-2 text-white font-bold py-3.5 px-4 rounded-xl shadow-lg shadow-[var(--hero-accent)]/20 hover:brightness-110 active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed disabled:shadow-none transition-all mt-6"
            style={{ backgroundColor: 'var(--hero-accent)' }}
          >
            {isLoading ? (
              <span className="flex items-center gap-2">
                <svg className="animate-spin h-5 w-5 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                </svg>
                <span>{t('auth.signupLoading', 'Rejestracja...')}</span>
              </span>
            ) : (
              <span>{t('auth.signupSubmit')}</span>
            )}
          </button>
        </form>
        
        <p className="text-center text-sm text-slate-500 dark:text-slate-400 mt-6 pt-4 border-t border-slate-100 dark:border-white/5">
          {t('auth.signupHasAccount')}{' '}
          <button 
            type="button"
            onClick={onSwitchToLogin} 
            className="font-bold hover:underline ml-1" 
            style={{ color: 'var(--hero-accent)' }}
          >
            {t('auth.signupSignIn')}
          </button>
        </p>
      </div>
    </div>
  );
};

export default SignUpModal;