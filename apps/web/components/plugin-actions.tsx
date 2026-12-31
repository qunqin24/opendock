'use client';

import { useTranslations } from 'next-intl';
import { toast } from '@/components/toast';

/** The plugin page's main button: copies the install command and says where it goes. */
export function CopyInstall({ command, where }: { command: string; where: string }) {
  const t = useTranslations('actions');
  async function copy() {
    try {
      await navigator.clipboard.writeText(command);
      toast(t('copiedHint', { hint: where }));
    } catch {
      toast(t('blocked'));
    }
  }
  return (
    <button type="button" onClick={copy} className="btn solid" data-umami-event="install-copy" data-umami-event-method="header">
      {t('copy')}
    </button>
  );
}
