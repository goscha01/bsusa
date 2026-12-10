import React from 'react';
import Link from 'next/link';
import { Mail } from 'lucide-react';
import { LogoLockup } from './Logo';

export default function Footer() {
  const year = new Date().getFullYear();
  const linkClass = 'text-[15px] text-[#C9D4E5] hover:text-white transition-colors';

  return (
    <footer className="bg-navy-dark text-white">
      <div className="container-page pt-16 pb-8 flex flex-col gap-10">
        <div className="flex flex-wrap gap-x-16 gap-y-10">
          <div className="flex-[2_1_340px] flex flex-col gap-5">
            <LogoLockup tone="dark" size={52} className="self-start" />
            <p className="max-w-[440px] text-[15px] leading-relaxed text-[#C9D4E5]">
              Adult education for immigrants and refugees in the United States: workshops on American life
              and work, career guidance, hands-on trade training, and small business support — so newcomers
              can become self-sufficient.
            </p>
            <div>
              <Link href="/donate" className="btn-primary">
                Donate
              </Link>
            </div>
          </div>

          <div className="flex-[1_1_200px] flex flex-col gap-3.5">
            <h3 className="eyebrow text-accent mb-1">Personal Integration</h3>
            <Link href="/programs/english" className={linkClass}>English Language Learning</Link>
            <Link href="/programs/emotional-support" className={linkClass}>Emotional Well-being</Link>
            <Link href="/programs/life-in-america" className={linkClass}>Life in America</Link>
            <h3 className="eyebrow text-accent mt-3 mb-1">Economic Development</h3>
            <Link href="/programs/career" className={linkClass}>Career Development</Link>
            <Link href="/programs/start-business" className={linkClass}>Start a Business</Link>
            <Link href="/programs/buy-business" className={linkClass}>Buy a Business</Link>
          </div>

          <div className="flex-[1_1_200px] flex flex-col gap-3.5">
            <h3 className="eyebrow text-accent mb-1">Get involved</h3>
            <Link href="/apply" className={linkClass}>Apply for a program</Link>
            <Link href="/volunteer" className={linkClass}>Volunteer with us</Link>
            <Link href="/partners" className={linkClass}>Partner with us</Link>
            <Link href="/about" className={linkClass}>About &amp; Mission</Link>
            <Link href="/articles" className={linkClass}>Articles</Link>
            <Link href="/contact" className={linkClass}>Contact</Link>
            <a href="mailto:info@betterstartusa.org" className={`${linkClass} inline-flex items-center gap-2 mt-2`}>
              <Mail className="h-4 w-4 text-accent" /> info@betterstartusa.org
            </a>
          </div>
        </div>

        <div className="border-t border-[#2A3F5F] pt-6 flex flex-col gap-5 text-[13px] text-[#A9B6CA]">
          <div className="flex flex-wrap justify-between gap-x-6 gap-y-2">
            <span>
              Better Start USA Foundation, Inc. — a nonprofit registered in the State of Florida. EIN: 43-2597508.
            </span>
            <div className="flex flex-wrap gap-x-5 gap-y-1">
              <Link href="/privacy" className="hover:text-white underline">
                Privacy Policy
              </Link>
              <Link href="/terms" className="hover:text-white underline">
                Terms of Service
              </Link>
              <Link href="/about#non-discrimination" className="hover:text-white underline">
                Non-discrimination
              </Link>
            </div>
          </div>

          <div className="rounded border border-[#2A3F5F] bg-[#0B1A32] p-4 text-[12px] leading-relaxed">
            <p className="font-semibold text-[#C9D4E5] mb-1">Florida Charitable Solicitation Disclosure</p>
            <p>
              A COPY OF THE OFFICIAL REGISTRATION AND FINANCIAL INFORMATION MAY BE OBTAINED FROM THE
              DIVISION OF CONSUMER SERVICES BY CALLING TOLL-FREE 1-800-HELP-FLA (435-7352) WITHIN THE
              STATE OR AT www.FloridaConsumerHelp.com. REGISTRATION DOES NOT IMPLY ENDORSEMENT,
              APPROVAL, OR RECOMMENDATION BY THE STATE. Florida Registration #CH[pending — update before launch].
            </p>
          </div>

          <p className="text-center text-[#A9B6CA]">
            © {year} Better Start USA Foundation, Inc. All rights reserved.
          </p>
        </div>
      </div>
    </footer>
  );
}
