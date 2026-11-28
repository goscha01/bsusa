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
        /* Single patriotic backdrop for the home page. Sits at the Layout
           level so it extends behind the transparent home header and flows
           continuously from above the nav down through the hero. Height is
           sized to end at roughly the bottom of the hero so the SVG's bottom
           waves line up there. Hidden on mobile to keep text readable. */
        /* eslint-disable-next-line @next/next/no-img-element */
        <img
          src="/patriotic-bg.svg"
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute top-0 left-0 w-full h-[640px] md:h-[560px] lg:h-[620px] object-cover opacity-30 md:opacity-100 z-0"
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
