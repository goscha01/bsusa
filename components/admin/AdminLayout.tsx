import React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import {
  Home,
  Briefcase,
  Users as UsersIcon,
  Users2,
  MessageCircle,
  BarChart3,
  Shield,
  LogOut,
} from 'lucide-react';
import SeoHead from '../SeoHead';
import { useAdminAuth } from '../../lib/admin/auth';
import { AdminSignInPanel } from './AdminSignInPanel';

/**
 * Shared admin shell: SeoHead (noindex), top header with sign-out, left
 * nav with the Phase-1 sections.
 *
 * All admin pages render inside this. If the admin is not signed in,
 * the shell swaps the main content area for the sign-in panel — the
 * page component never renders without a valid token.
 */
export default function AdminLayout({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  const auth = useAdminAuth();
  const router = useRouter();

  const basePath = router.pathname;

  return (
    <>
      <SeoHead pagePath="/admin" title={`${title} — BSUSA Admin`} description="Admin interface for BSUSA staff." noindex />

      {!auth.idToken ? (
        <main className="min-h-[70vh] flex items-center justify-center bg-mist">
          <AdminSignInPanel />
        </main>
      ) : (
        <div className="min-h-[80vh] bg-mist">
          <div className="container-page py-6 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <Shield className="w-6 h-6 text-red" aria-hidden="true" />
              <div className="flex flex-col">
                <div className="eyebrow text-red">Admin</div>
                <div className="text-sm text-slate font-medium">
                  {auth.profile?.email || 'signed in'}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={auth.signOut}
              className="inline-flex items-center gap-2 text-sm font-bold text-navy hover:text-red"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
              Sign out
            </button>
          </div>

          <div className="container-page pb-16 grid grid-cols-1 lg:grid-cols-[220px_1fr] gap-8">
            <nav aria-label="Admin sections" className="flex lg:flex-col gap-1 bg-white border border-line rounded-2xl p-3 self-start overflow-x-auto">
              <AdminNavLink href="/admin" icon={<Home className="w-4 h-4" />} label="Overview" active={basePath === '/admin'} />
              <AdminNavLink href="/admin/opportunities" icon={<Briefcase className="w-4 h-4" />} label="Opportunities" active={basePath.startsWith('/admin/opportunities')} />
              <AdminNavLink href="/admin/applications" icon={<UsersIcon className="w-4 h-4" />} label="Applications" active={basePath.startsWith('/admin/applications')} />
              <AdminNavLink href="/admin/partners" icon={<Users2 className="w-4 h-4" />} label="Partners" active={basePath.startsWith('/admin/partners')} />
              <AdminNavLink href="/admin/feedback" icon={<MessageCircle className="w-4 h-4" />} label="Feedback" badge="soon" active={basePath.startsWith('/admin/feedback')} />
              <AdminNavLink href="/admin/impact" icon={<BarChart3 className="w-4 h-4" />} label="Impact" badge="soon" active={basePath.startsWith('/admin/impact')} />
              <div className="my-1 border-t border-line lg:block hidden" />
              <AdminNavLink href="/admin/audit" icon={<Shield className="w-4 h-4" />} label="Audit log" active={basePath === '/admin/audit'} />
            </nav>

            <main className="min-w-0">
              <h1 className="text-[28px] md:text-[34px] font-extrabold tracking-tight text-navy mb-6">
                {title}
              </h1>
              {children}
            </main>
          </div>
        </div>
      )}
    </>
  );
}

function AdminNavLink({
  href,
  icon,
  label,
  active,
  badge,
}: {
  href: string;
  icon: React.ReactNode;
  label: string;
  active: boolean;
  badge?: string;
}) {
  return (
    <Link
      href={href}
      className={`flex items-center justify-between gap-3 px-3 py-2 rounded-lg text-[14px] font-semibold ${
        active ? 'bg-navy text-white' : 'text-ink hover:bg-mist'
      }`}
    >
      <span className="inline-flex items-center gap-2">
        {icon}
        {label}
      </span>
      {badge && (
        <span className={`text-[10px] uppercase tracking-wider font-bold px-1.5 py-0.5 rounded-full ${active ? 'bg-white/20 text-white' : 'bg-accent-tint text-navy border border-accent/40'}`}>
          {badge}
        </span>
      )}
    </Link>
  );
}
