'use client';

import { useTranslations } from 'next-intl';
import { toast } from '@/components/toast';
import { useRouter } from '@/i18n/navigation';

/** "Install" on a card: copies the terminal command. Where copying is blocked, opens the plugin's page instead. */
export function GetButton({ slug, name, command }: { slug: string; name: string; command: string }) {
  const t = useTranslations('common');
  const router = useRouter();
  async function copy() {
    try {
      await navigator.clipboard.writeText(command);
      toast(t('installCopied'));
    } catch {
      router.push(`/plugins/${slug}`);
    }
  }
  return (
    <button type="button" onClick={copy} className="get" aria-label={t('copyInstall', { name })} data-umami-event="install-copy" data-umami-event-method="card">
      {t('install')}
    </button>
  );
}

/** A one-line command that copies itself when pressed. */
export function CopyCommand({ command }: { command: string }) {
  const t = useTranslations('install');
  const common = useTranslations('common');
  async function copy() {
    try {
      await navigator.clipboard.writeText(command);
      toast(common('installCopied'));
    } catch {
      window.prompt(t('copy'), command);
    }
  }
  return (
    <button type="button" onClick={copy} className="cmd" data-umami-event="install-copy" data-umami-event-method="command">
      {command}
      <span>{t('copy')}</span>
    </button>
  );
}
