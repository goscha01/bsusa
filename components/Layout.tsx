import React from 'react';
import Header from './Header';
import Footer from './Footer';
import CookieConsent from './CookieConsent';

interface LayoutProps {
  children: React.ReactNode;
}

export default function Layout({ children }: LayoutProps) {
  return (
    <div className="min-h-screen flex flex-col">
      <Header />
      <main className="flex-grow">
        {children}
      </main>
      <Footer />
      {/*
        CookieConsent self-gates on sensitive routes — safe to always
        mount here. The admin shell (AdminLayout) does not use this
        Layout, so /admin/* never sees the banner.
      */}
      <CookieConsent />
    </div>
  );
}
