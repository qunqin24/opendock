export function publisherOf(p: { name: string; publisher?: string | null }): string | null;
export function findRepublishes(
  plugins: { name: string; repoSlug?: string | null; publisher?: string | null }[],
): Map<string, { original: string; publisher: string }>;
