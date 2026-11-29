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
        /* Flag + stars backdrop. Faded on mobile so text stays readable;
            full opacity on desktop. The crisp bottom waves are rendered
            inside the home hero itself so they're sized to the hero, not
            scaled up by the backdrop's tall container. */
        /* eslint-disable-next-line @next/next/no-img-element */
        <img
          src="/hero-flag.svg?v=4"
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute top-0 left-0 w-full h-[640px] md:h-[720px] lg:h-[840px] object-cover opacity-30 md:opacity-100 z-0"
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
