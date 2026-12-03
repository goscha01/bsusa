import React, { useState } from "react";
import Link from "next/link";
import { Copy, Check, MessageSquare, Mail } from "lucide-react";

type Props = {
  email: string;
  subject?: string;
  /** If provided, the secondary action links to this in-app route (contact
   *  form) instead of a mailto. Preferred — mailto is a dead click for
   *  anyone without a configured default mail client. */
  contactHref?: string;
  className?: string;
};

export default function EmailCopy({ email, subject, contactHref, className = "" }: Props) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(email);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API can fail in insecure contexts or old browsers.
      // The email text is selectable, so manual copy still works.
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
      {contactHref ? (
        <Link
          href={contactHref}
          className="inline-flex items-center gap-1 text-[12px] font-semibold text-accent hover:text-white underline-offset-4 hover:underline"
        >
          <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
          Use contact form
        </Link>
      ) : (
        <a
          href={mailto}
          className="inline-flex items-center gap-1 text-[12px] font-semibold text-accent hover:text-white underline-offset-4 hover:underline"
        >
          <Mail className="w-3.5 h-3.5" aria-hidden="true" />
          Open mail app
        </a>
      )}
    </span>
  );
}
