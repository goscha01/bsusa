import React from 'react';
import { useDict, useLocale } from '../lib/i18n';

/**
 * Florida Statute §496.411 Charitable Solicitation disclosure.
 *
 * The statutory English wording is REQUIRED on every charitable
 * solicitation addressed to or made from Florida. Translations (RU/ES)
 * are displayed below as an informational aid only — the English
 * disclosure is the authoritative one.
 *
 * ## CH registration number
 *
 * The Florida CH# is displayed ONLY when `NEXT_PUBLIC_FL_CH_NUMBER` is
 * set to a value matching `CH` + 4+ digits. Any other value (empty,
 * placeholder text like "pending", malformed) is suppressed — the
 * statute explicitly prohibits displaying pending-application numbers
 * as registration numbers. When FDACS issues the real CH#, add the
 * GitHub Actions secret `NEXT_PUBLIC_FL_CH_NUMBER=CH12345` and
 * rebuild; the number appears everywhere this component renders.
 */

export const FL_STATUTORY_EN =
  'A COPY OF THE OFFICIAL REGISTRATION AND FINANCIAL INFORMATION MAY BE OBTAINED FROM THE DIVISION OF CONSUMER SERVICES BY CALLING TOLL-FREE (800-435-7352) WITHIN THE STATE. REGISTRATION DOES NOT IMPLY ENDORSEMENT, APPROVAL, OR RECOMMENDATION BY THE STATE.';
export const FL_PHONE_WORDS = '1-800-HELP-FLA';
export const FL_PHONE_DIGITS = '1-800-435-7352';
export const FL_WEBSITE_DISPLAY = 'www.FloridaConsumerHelp.com';
export const FL_WEBSITE_URL = 'https://www.FloridaConsumerHelp.com';

/** tel: links strip punctuation except the leading +. */
const FL_PHONE_TEL = 'tel:+18004357352';

function isValidChNumber(raw: string | undefined): string {
  if (!raw) return '';
  const trimmed = raw.trim().toUpperCase();
  return /^CH\d{4,}$/.test(trimmed) ? trimmed : '';
}

export const FL_CH_NUMBER = isValidChNumber(process.env.NEXT_PUBLIC_FL_CH_NUMBER);

/** Canonical FDACS Check-A-Charity lookup URL. Opens a page where anyone
 * can verify our registration by CH# or legal name. */
export const FL_FDACS_CHECK_A_CHARITY_URL =
  'https://www.fdacs.gov/CSPublicApp/CheckACharity/CheckACharity.aspx';

export function hasFlRegistrationNumber(): boolean {
  return FL_CH_NUMBER.length > 0;
}

type Variant = 'footer' | 'body' | 'compact';

interface Props {
  variant?: Variant;
  className?: string;
  /** Override for scenarios where the component is rendered without i18n context. */
  showTranslation?: boolean;
}

/**
 * Click targets for the phone + website. Rendered as standalone
 * elements rather than inline so screen readers announce them as
 * separate interactive controls.
 */
function ClickTargets({ size }: { size: 'sm' | 'md' }) {
  const text = size === 'sm' ? 'text-[12px]' : 'text-[13px]';
  return (
    <p className={`${text} font-semibold leading-relaxed`}>
      <a href={FL_PHONE_TEL} className="underline hover:no-underline">
        {FL_PHONE_WORDS} ({FL_PHONE_DIGITS})
      </a>
      <span aria-hidden="true" className="mx-2 opacity-60">|</span>
      <a
        href={FL_WEBSITE_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="underline hover:no-underline"
      >
        {FL_WEBSITE_DISPLAY}
      </a>
    </p>
  );
}

export default function FloridaSolicitationDisclosure({
  variant = 'body',
  className,
  showTranslation,
}: Props) {
  const locale = useLocale();
  const dict = useDict();
  const heading = dict.common.footer.flDisclosureHeading;
  const translation = dict.common.footer.flDisclosureNote;
  const includeTranslation =
    showTranslation !== undefined
      ? showTranslation
      : locale !== 'en' && !!translation;

  const chSuffix = FL_CH_NUMBER ? ` Florida Registration #${FL_CH_NUMBER}.` : '';

  if (variant === 'footer') {
    return (
      <div
        className={
          'rounded border border-[#2A3F5F] bg-[#0B1A32] p-4 text-[12px] leading-relaxed text-[#C9D4E5] ' +
          (className || '')
        }
      >
        <p className="font-semibold mb-1.5 text-white">{heading}</p>
        <p>
          {FL_STATUTORY_EN}
          {chSuffix}
        </p>
        <div className="mt-2">
          <ClickTargets size="sm" />
        </div>
        {includeTranslation && translation ? (
          <p className="mt-3 italic text-[#A9B6CA] text-[11px]">{translation}</p>
        ) : null}
      </div>
    );
  }

  if (variant === 'compact') {
    return (
      <div className={'text-[12px] leading-relaxed text-slate ' + (className || '')}>
        <p>
          <span className="font-semibold text-navy">{heading}: </span>
          {FL_STATUTORY_EN}
          {chSuffix}
        </p>
        <div className="mt-1.5 text-navy">
          <ClickTargets size="sm" />
        </div>
      </div>
    );
  }

  // 'body' — default, used on donation pages
  return (
    <aside
      aria-label={heading}
      className={
        'rounded-xl border border-line bg-mist p-5 text-[13px] leading-relaxed text-slate ' +
        (className || '')
      }
    >
      <p className="font-bold text-navy mb-2">{heading}</p>
      <p>
        {FL_STATUTORY_EN}
        {chSuffix}
      </p>
      <div className="mt-2 text-navy">
        <ClickTargets size="md" />
      </div>
      {includeTranslation && translation ? (
        <p className="mt-3 italic text-muted">{translation}</p>
      ) : null}
    </aside>
  );
}
