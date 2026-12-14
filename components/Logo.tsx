import React from 'react';

type Tone = 'light' | 'dark';

interface EmblemProps {
  /** Height in px. Width scales with the 300:202 aspect ratio. */
  size?: number;
  /** 'light' for white backgrounds (color icon), 'dark' for navy backgrounds (white icon). */
  tone?: Tone;
  className?: string;
  title?: string;
}

/** BSUSA icon mark: sun rising over two crossed roads (navy + red). */
export function Emblem({ size = 48, tone = 'light', className, title }: EmblemProps) {
  const src = tone === 'dark' ? '/bsusa-icon-white.svg' : '/bsusa-icon-color.svg';
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={title ?? ''}
      height={size}
      style={{ height: size, width: 'auto' }}
      className={className}
    />
  );
}

interface LockupProps {
  /** Height in px of the full logo (icon + wordmark). Aspect ratio 755:214. */
  size?: number;
  tone?: Tone;
  className?: string;
}

/** Full Better Start USA Foundation logo: emblem + "BETTER START USA / FOUNDATION" wordmark. */
export function LogoLockup({ size = 50, tone = 'light', className }: LockupProps) {
  const src =
    tone === 'dark'
      ? '/better-start-usa-logo-white.png'
      : '/better-start-usa-logo-color.png';
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt="Better Start USA Foundation"
      height={size}
      style={{ height: size, width: 'auto' }}
      className={className}
    />
  );
}
