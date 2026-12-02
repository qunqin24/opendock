/**
 * robots.txt. Search engines (Baiduspider included, which Cloudflare's
 * managed robots.txt blocks) may crawl everything but the admin and the API;
 * crawlers that collect for AI training may not. This replaces Cloudflare's
 * managed robots.txt (turned off for the zone), so the list lives here.
 */
// Built per request (it is tiny) so the cache header below is ours: Cloudflare
// caches .txt at the edge, and an hour lets a change show soon.
export const dynamic = 'force-dynamic';

/** AI training and scraping crawlers, from Cloudflare's managed list minus search engines. */
const AI_TRAINING = [
  'Amazonbot',
  'Applebot-Extended',
  'Bytespider',
  'CCBot',
  'ClaudeBot',
  'Claude-Web',
  'anthropic-ai',
  'Diffbot',
  'Google-Extended',
  'GoogleOther',
  'Google-CloudVertexBot',
  'GPTBot',
  'omgili',
  'cohere-ai',
  'MistralAI-Training',
  'meta-externalagent',
  'PetalBot',
  'AwarioSmartBot',
  'AwarioRssBot',
  'QualifiedBot',
  'Cotoyogi',
  'ICC-Crawler',
  'atlassian-bot',
  'FishBot',
  'BorderxBot',
  'NavuBot',
  'SemrushBot-SWA',
  'WARDBot',
  'magpie-crawler',
  'KimiBot',
  'CitibotSiteCrawler',
];

export function GET() {
  const body = [
    '# Search: yes. AI training: no. Answers in AI search may cite pages.',
    'User-agent: *',
    'Content-Signal: search=yes, ai-train=no, use=reference',
    'Allow: /',
    'Disallow: /admin',
    'Disallow: /api/',
    '',
    ...AI_TRAINING.flatMap((agent) => [`User-agent: ${agent}`]),
    'Disallow: /',
    '',
    'Sitemap: https://www.opendock.net/sitemap.xml',
    '',
  ].join('\n');
  return new Response(body, { headers: {
      'content-type': 'text/plain; charset=utf-8',
      // Cloudflare caches .txt at the edge: keep it short so a change shows within the hour.
      'cache-control': 'public, max-age=3600',
    }, });
}
