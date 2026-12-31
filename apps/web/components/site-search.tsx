'use client';

import { Search } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState } from 'react';
import { PluginAvatar } from '@/components/plugin-avatar';
import { Link, useRouter } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { formatNumber } from '@/lib/format';

/** What one line of the panel shows; /api/search answers with more. */
export interface SearchItem {
  slug: string;
  name: string;
  title: string;
  description: string | null;
  ownerAvatar: string | null;
  categoryLabel: string | null;
}

interface Answer {
  q: string;
  total: number;
  items: SearchItem[];
}

const SHOWN = 7;
const EVENT = 'od-search';
const openSearch = () => window.dispatchEvent(new Event(EVENT));

/** The magnifier in the header. */
export function SearchButton() {
  const t = useTranslations('search');
  return (
    <button type="button" onClick={openSearch} className="btn ic" aria-label={t('label')} title={`${t('label')} (⌘K)`}>
      <Search aria-hidden strokeWidth={1.75} />
    </button>
  );
}

/** The big field on the home page. A link underneath, so it leads somewhere before the page's scripts run. */
export function SearchField() {
  const t = useTranslations('search');
  return (
    <Link
      href="/plugins"
      className="ask"
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey) return;
        e.preventDefault();
        openSearch();
      }}
    >
      <Search aria-hidden strokeWidth={1.75} />
      <span className="cut">{t('hint')}</span>
      <kbd aria-hidden>⌘K</kbd>
    </Link>
  );
}

/**
 * The search panel: `⌘K` or `/` from anywhere, or one of the buttons above.
 * Shows what is trending until something is typed, then the best matches and
 * a link to all of them.
 */
export function SearchPanel({ total, trending }: { total: number; trending: SearchItem[] }) {
  const router = useRouter();
  const t = useTranslations('search');
  const home = useTranslations('home');
  const common = useTranslations('common');
  const locale = useLocale() as Locale;
  const listId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [active, setActive] = useState(0);

  useEffect(() => {
    const open = () => {
      const dialog = dialogRef.current;
      if (!dialog || dialog.open) return;
      // On a results page, start from the words that led there.
      const current = /\/plugins\/?$/.test(window.location.pathname) ? new URLSearchParams(window.location.search).get('q') : null;
      setQuery(current ?? '');
      setActive(0);
      dialog.showModal();
      requestAnimationFrame(() => inputRef.current?.select());
    };
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.isContentEditable;
      if ((e.key.toLowerCase() === 'k' && (e.metaKey || e.ctrlKey)) || (e.key === '/' && !typing)) {
        e.preventDefault();
        open();
      }
    };
    window.addEventListener(EVENT, open);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener(EVENT, open);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  useEffect(() => {
    if (!query.trim()) {
      setAnswer(null);
      setActive(0);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/search?${new URLSearchParams({ q: query, limit: String(SHOWN), locale })}`, { signal: controller.signal });
        const data = await res.json();
        setAnswer({ q: query, total: data.total, items: data.items.slice(0, SHOWN) });
        setActive(0);
      } catch {
        /* aborted, or offline: Enter still opens the results page */
      }
    }, 110);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [query, locale]);

  const typed = query.trim() !== '';
  const pending = typed && answer?.q !== query;
  const items = typed ? (answer?.items ?? []) : trending;
  const viewAll = `/plugins?q=${encodeURIComponent(query.trim())}`;
  const optionCount = items.length + (typed ? 1 : 0);

  function go(index: number) {
    dialogRef.current?.close();
    router.push(index < items.length ? `/plugins/${items[index].slug}` : viewAll);
  }

  function move(step: number) {
    if (!optionCount) return;
    const next = (active + step + optionCount) % optionCount;
    setActive(next);
    document.getElementById(`${listId}-${next}`)?.scrollIntoView({ block: 'nearest' });
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    // Enter while an input method is composing picks a candidate, not a plugin.
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      move(e.key === 'ArrowDown' ? 1 : -1);
    } else if (e.key === 'Enter' && optionCount) {
      e.preventDefault();
      go(pending ? items.length : active);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="pal"
      aria-label={t('label')}
      onClick={(e) => {
        // The panel fills the dialog, so a click on the dialog itself is on the backdrop.
        if (e.target === e.currentTarget) e.currentTarget.close();
      }}
    >
      <div className="pal-in">
        <Search aria-hidden strokeWidth={1.75} />
        <input
          ref={inputRef}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder={t('placeholder', { count: formatNumber(total, locale) })}
          aria-label={t('label')}
          role="combobox"
          aria-expanded
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={optionCount ? `${listId}-${active}` : undefined}
          autoComplete="off"
          enterKeyHint="search"
          spellCheck={false}
          style={{ outline: 'none' }}
        />
        <button type="button" onClick={() => dialogRef.current?.close()} aria-label={t('close')}>esc</button>
      </div>
      <div className="pal-list" style={pending ? { opacity: 0.6 } : undefined}>
        {!typed && <p className="pal-label">{home('trending')}</p>}
        {typed && !pending && items.length === 0 && <p className="pal-label">{t('none', { query })}</p>}
        <ul id={listId} role="listbox" aria-label={t('results')}>
          {items.map((r, i) => (
            <li
              key={r.slug}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onPointerMove={() => setActive(i)}
              onClick={() => go(i)}
              className="pal-item"
            >
              <PluginAvatar avatar={r.ownerAvatar} name={r.title || r.name} px={96} />
              <span>
                <span className="cut font-semibold">{r.title || r.name}</span>
                <small className="cut">{r.description ?? common('noDescription')}</small>
              </span>
              <small className="whitespace-nowrap">{r.categoryLabel}</small>
            </li>
          ))}
          {typed && (
            <li
              id={`${listId}-${items.length}`}
              role="option"
              aria-selected={active === items.length}
              onPointerMove={() => setActive(items.length)}
              onClick={() => go(items.length)}
              className="pal-item all"
            >
              {t('viewAll')}
              {answer && answer.total > 0 && <small>{formatNumber(answer.total, locale)}</small>}
            </li>
          )}
        </ul>
      </div>
    </dialog>
  );
}
