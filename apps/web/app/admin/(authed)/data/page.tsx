import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { DataRefresh } from '@/components/admin/features/refresh';
import { requireAdminPage } from '@/lib/admin/guard';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('admin.meta');
  return { title: t('refresh') };
}

export default async function DataRefreshPage() {
  await requireAdminPage();
  return <DataRefresh />;
}
