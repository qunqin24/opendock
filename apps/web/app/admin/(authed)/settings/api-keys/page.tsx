import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { SettingsApiKeys } from '@/components/admin/features/settings/api-keys';
import { requireAdminPage } from '@/lib/admin/guard';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('admin.meta');
  return { title: t('apiKeys') };
}

export default async function ApiKeysPage() {
  await requireAdminPage();
  return <SettingsApiKeys />;
}
