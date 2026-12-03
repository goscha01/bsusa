import React, { useState } from "react";
import { Copy, Check, Mail } from "lucide-react";

type Props = {
  email: string;
  subject?: string;
  className?: string;
};

/**
 * Visible email address with a one-click copy button + mailto fallback.
 * Works even when the user has no default mail client (which is why the
 * plain mailto was silently doing nothing on some machines).
 */
export default function EmailCopy({ email, subject, className = "" }: Props) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(email);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API can fail in insecure contexts or old browsers.
      // The mailto fallback below still works; and the email text itself
      // is selectable so the user can copy manually.
    }
  }

  const mailto = subject ? `mailto:${email}?subject=${encodeURIComponent(subject)}` : `mailto:${email}`;

  return (
    <span className={`inline-flex items-center gap-2 flex-wrap ${className}`}>
      <span className="font-bold text-accent select-all break-all">{email}</span>
      <button
        type="button"
        onClick={copy}
        aria-label={copied ? "Copied" : "Copy email address"}
        className="inline-flex items-center gap-1 text-[12px] font-semibold text-accent hover:text-white underline-offset-4 hover:underline"
      >
        {copied ? (
          <>
            <Check className="w-3.5 h-3.5" aria-hidden="true" />
            Copied
          </>
        ) : (
          <>
            <Copy className="w-3.5 h-3.5" aria-hidden="true" />
            Copy
          </>
        )}
      </button>
      <a
        href={mailto}
        className="inline-flex items-center gap-1 text-[12px] font-semibold text-accent hover:text-white underline-offset-4 hover:underline"
      >
        <Mail className="w-3.5 h-3.5" aria-hidden="true" />
        Open mail app
      </a>
    </span>
  );
}
