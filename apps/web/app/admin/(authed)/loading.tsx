import { Main } from '@/components/admin/layout/main';
import { PageHeader } from '@/components/admin/page-header';
import { Skeleton } from '@/components/admin/ui/skeleton';

/**
 * Shown at once on every admin navigation while the server answers (a round
 * trip can take a second from far away), instead of leaving the old page up.
 */
export default function Loading() {
  return (
    <>
      <PageHeader />
      <Main className='space-y-4' aria-busy='true'>
        <div className='space-y-2'>
          <Skeleton className='h-8 w-48' />
          <Skeleton className='h-4 w-80 max-w-full' />
        </div>
        <div className='grid gap-3 sm:grid-cols-2 lg:grid-cols-4'>
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className='h-28 w-full' />
          ))}
        </div>
        <Skeleton className='h-72 w-full' />
      </Main>
    </>
  );
}
