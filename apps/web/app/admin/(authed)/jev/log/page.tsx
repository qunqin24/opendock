import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { JevLog } from '@/components/admin/features/jev/log';
import { requireAdminPage } from '@/lib/admin/guard';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('admin.meta');
  return { title: t('jevLog') };
}

export default async function JevLogPage() {
  await requireAdminPage();
  return <JevLog />;
}
