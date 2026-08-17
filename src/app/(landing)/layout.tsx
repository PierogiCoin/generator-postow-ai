import React from 'react';
import { Footer } from '@/components/Footer';
import { LandingAuthShell } from '@/components/home/LandingAuthShell';

export default function LandingLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen flex flex-col">
      <main className="flex-grow mx-auto w-full max-w-none p-0 overflow-x-hidden">{children}</main>
      <Footer />
      <LandingAuthShell />
    </div>
  );
}
