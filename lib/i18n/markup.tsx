import React from 'react';
import Link from 'next/link';
import { useLocaleHref } from './index';

/**
 * Lightweight inline-markup renderer for dictionary strings.
 *
 * Supported markers:
 *   **bold**           → <strong>
 *   _italic_           → <em>
 *   [label](href)      → <Link> (internal) or <a> (external / mailto / tel)
 *
 * Markers can be nested inside each other at one level (bold inside a link, etc.).
 * The renderer is small on purpose — we are not reimplementing Markdown; just
 * enough so translators can keep the same inline accents as the source.
 */
export function renderMarkup(text: string, key: string | number = 0): React.ReactNode {
  return <MarkupInner text={text} parentKey={String(key)} />;
}

function MarkupInner({ text, parentKey }: { text: string; parentKey: string }) {
  return <>{tokenize(text).map((t, i) => renderToken(t, `${parentKey}-${i}`))}</>;
}

function renderToken(t: Token, key: string): React.ReactNode {
  if (t.kind === 'text') return <React.Fragment key={key}>{t.text}</React.Fragment>;
  if (t.kind === 'strong') return <strong key={key} className="text-navy">{renderMarkup(t.text, key)}</strong>;
  if (t.kind === 'em') return <em key={key}>{renderMarkup(t.text, key)}</em>;
  if (t.kind === 'link') return <LinkToken key={key} tokenKey={key} label={t.label} href={t.href} />;
  return null;
}

function LinkToken({ tokenKey, label, href }: { tokenKey: string; label: string; href: string }) {
  const locHref = useLocaleHref();
  if (href.startsWith('mailto:') || href.startsWith('tel:') || /^https?:\/\//.test(href)) {
    const external = /^https?:\/\//.test(href);
    return (
      <a
        href={href}
        {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
        className="text-red font-semibold underline underline-offset-4 hover:no-underline"
      >
        {renderMarkup(label, tokenKey)}
      </a>
    );
  }
  return (
    <Link href={locHref(href)} className="text-navy font-semibold underline decoration-red underline-offset-4 hover:no-underline">
      {renderMarkup(label, tokenKey)}
    </Link>
  );
}

type Token =
  | { kind: 'text'; text: string }
  | { kind: 'strong'; text: string }
  | { kind: 'em'; text: string }
  | { kind: 'link'; label: string; href: string };

// Order matters: links first (they may contain bold/em), then strong/em.
const PATTERN = /\[([^\]]+)\]\(([^)]+)\)|\*\*([^*]+)\*\*|_([^_]+)_/g;

export function tokenize(text: string): Token[] {
  const out: Token[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  PATTERN.lastIndex = 0;
  while ((match = PATTERN.exec(text)) !== null) {
    if (match.index > lastIndex) {
      out.push({ kind: 'text', text: text.slice(lastIndex, match.index) });
    }
    if (match[1] !== undefined && match[2] !== undefined) {
      out.push({ kind: 'link', label: match[1], href: match[2] });
    } else if (match[3] !== undefined) {
      out.push({ kind: 'strong', text: match[3] });
    } else if (match[4] !== undefined) {
      out.push({ kind: 'em', text: match[4] });
    }
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < text.length) out.push({ kind: 'text', text: text.slice(lastIndex) });
  return out;
}
