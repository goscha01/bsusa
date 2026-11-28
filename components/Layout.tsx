import React from 'react';
import { useRouter } from 'next/router';
import Header from './Header';
import Footer from './Footer';

interface LayoutProps {
  children: React.ReactNode;
}

export default function Layout({ children }: LayoutProps) {
  const { pathname } = useRouter();
  const isHome = pathname === '/';
  return (
    <div className="relative min-h-screen flex flex-col">
      {isHome && (
        /* Patriotic backdrop for the home hero. Lives at the Layout level so
           it can extend behind the transparent home-page header. */
        /* eslint-disable-next-line @next/next/no-img-element */
        <img
          src="/patriotic-bg.svg"
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute top-0 left-0 w-full h-[720px] object-cover hidden md:block z-0"
          style={{ objectPosition: 'right bottom' }}
        />
      )}
      <Header />
      <main className="flex-grow relative">
        {children}
      </main>
      <Footer />
    </div>
  );
}
