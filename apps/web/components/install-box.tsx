'use client';

import { Check, Copy } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useRef, useState } from 'react';
import { Link } from '@/i18n/navigation';
import type { InstallOption } from '@/lib/install';

type CopyState = 'idle' | 'copied' | 'manual';

/** A dark code box with one tab per way to install or connect, and one sentence on where the code goes. */
export function InstallBox({
  options,
  note = null,
  market,
}: {
  options: InstallOption[];
  note?: string | null;
  /** `/market <name>`: the same plugin from inside OpenCode, with the OpenDock plugin. */
  market?: string | null;
}) {
  const t = useTranslations('install');
  const [active, setActive] = useState(options[0].id);
  const [copy, setCopy] = useState<CopyState>('idle');
  const codeRef = useRef<HTMLElement>(null);
  const option = options.find((o) => o.id === active) ?? options[0];

  async function onCopy() {
    try {
      await navigator.clipboard.writeText(option.code);
      setCopy('copied');
    } catch {
      const el = codeRef.current;
      if (el) {
        const range = document.createRange();
        range.selectNodeContents(el);
        const sel = window.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(range);
      }
      setCopy('manual');
    }
    setTimeout(() => setCopy('idle'), 2400);
  }

  return (
    <div>
      <div className="snip">
        {options.length > 1 && (
          <div role="tablist" aria-label={t('method')} className="snip-tabs">
            {options.map((o) => (
              <button
                key={o.id}
                type="button"
                role="tab"
                aria-selected={o.id === active}
                onClick={() => {
                  setActive(o.id);
                  setCopy('idle');
                }}
              >
                {o.label}
              </button>
            ))}
          </div>
        )}
        <div role="tabpanel">
          <div className="code">
            <pre>
              <code ref={codeRef}>{option.code}</code>
            </pre>
            <button
              type="button"
              onClick={onCopy}
              aria-label={copy === 'copied' ? t('copied') : t('copy')}
              title={copy === 'copied' ? t('copied') : t('copy')}
              data-umami-event="install-copy"
              data-umami-event-method={option.id}
            >
              {copy === 'copied' ? <Check aria-hidden strokeWidth={2.2} /> : <Copy aria-hidden strokeWidth={1.75} />}
            </button>
          </div>
          <p className="snip-hint">{copy === 'manual' ? t('manual') : option.hint}</p>
          <span className="sr-only" aria-live="polite">
            {copy === 'copied' && t('copiedSr')}
          </span>
        </div>
      </div>
      {note && <p className="note">{note}</p>}
      {market && (
        <p className="note">
          {t('inOpenCode')} <code className="font-[family-name:var(--font-site-mono)] text-[var(--fg)]">{market}</code>
          <br />
          <Link href="/market" className="u">{t('marketLink')}</Link>
        </p>
      )}
    </div>
  );
}
