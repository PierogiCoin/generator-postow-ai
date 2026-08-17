'use client';

import React, { Suspense, lazy } from 'react';
import { useUIStore } from '@/stores/uiStore';
import { usePendingCheckout } from '@/hooks/usePendingCheckout';

const LoginModal = lazy(() => import('@/components/LoginModal'));
const SignUpModal = lazy(() => import('@/components/SignUpModal'));
const CookieConsent = lazy(() => import('@/components/CookieConsent'));
const ExitIntentPopup = lazy(() => import('@/components/ExitIntentPopup'));

const ModalFallback: React.FC = () => (
  <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/20 backdrop-blur-sm">
    <div className="h-5 w-5 animate-spin rounded-full border-2 border-[var(--hero-accent)] border-t-transparent" />
  </div>
);

/** Auth + Stripe resume + cookies for `/` — without app handlers. */
export const LandingAuthShell: React.FC = () => {
  const authModal = useUIStore((s) => s.authModal);
  const setAuthModal = useUIStore((s) => s.setAuthModal);
  usePendingCheckout();

  return (
    <>
      <Suspense fallback={null}>
        <ExitIntentPopup />
      </Suspense>
      <Suspense fallback={null}>
        <CookieConsent />
      </Suspense>
      {authModal === 'login' && (
        <Suspense fallback={<ModalFallback />}>
          <LoginModal
            isOpen
            onClose={() => setAuthModal(null)}
            onSwitchToSignUp={() => setAuthModal('signup')}
          />
        </Suspense>
      )}
      {authModal === 'signup' && (
        <Suspense fallback={<ModalFallback />}>
          <SignUpModal
            isOpen
            onClose={() => setAuthModal(null)}
            onSwitchToLogin={() => setAuthModal('login')}
          />
        </Suspense>
      )}
    </>
  );
};
