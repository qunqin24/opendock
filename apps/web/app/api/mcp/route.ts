import { type NextRequest } from 'next/server';
import { clientKey } from '@/lib/api';
import { handleMcpMessage, type JsonRpcMessage } from '@/lib/mcp';
import { syncOverrides } from '@/lib/overrides';
import { rateLimit } from '@/lib/rate-limit';
import { SITE } from '@/lib/seo';

/**
 * Remote MCP endpoint (Streamable HTTP, stateless, JSON responses only).
 * Connect an MCP client to https://www.opendock.net/api/mcp. Public and
 * read-only; rate limited per address (kept in memory only).
 */

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'POST, GET, OPTIONS',
  'access-control-allow-headers': 'content-type, accept, authorization, mcp-protocol-version, mcp-session-id, last-event-id',
};

const rpcError = (code: number, message: string, status = 200) =>
  Response.json({ jsonrpc: '2.0', id: null, error: { code, message } }, { status, headers: CORS });

export async function POST(req: NextRequest) {
  if (!rateLimit(`mcp:${clientKey(req)}`, 600, 60 * 60_000)) return rpcError(-32000, 'Too many requests. Try again later.', 429);
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return rpcError(-32700, 'Parse error', 400);
  }
  await syncOverrides();
  // Use the canonical public site origin rather than req.nextUrl.origin, which
  // reflects the internal bind address (e.g. https://0.0.0.0:3000) behind a proxy.
  const origin = SITE;
  const messages = Array.isArray(body) ? body : [body];
  if (!messages.length || messages.length > 50) return rpcError(-32600, 'Invalid request', 400);
  const responses = messages.map((m) => handleMcpMessage(m as JsonRpcMessage, origin)).filter((r) => r !== null);
  // Only notifications or responses: nothing to answer.
  if (!responses.length) return new Response(null, { status: 202, headers: CORS });
  return Response.json(Array.isArray(body) ? responses : responses[0], { headers: CORS });
}

/** No server-initiated stream: everything is answered on the POST. */
export function GET() {
  return new Response('Method Not Allowed', { status: 405, headers: { ...CORS, allow: 'POST, OPTIONS' } });
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}
