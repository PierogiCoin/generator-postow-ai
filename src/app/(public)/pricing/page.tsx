"use client";

import React, { useEffect } from 'react';

import { useUIStore } from '@/stores/uiStore';
import HomeView from '@/components/home/HomeView';

/**
 * Strona /pricing — landing z otwartym modalem cennika.
 * Używana m.in. jako cancel_url po anulowaniu Stripe Checkout.
 */
export const PricingPage: React.FC = () => {
  const setIsPricingModalOpen = useUIStore((s) => s.setIsPricingModalOpen);

  useEffect(() => {
    setIsPricingModalOpen(true);
  }, [setIsPricingModalOpen]);

  return <HomeView />;
};


export default PricingPage;