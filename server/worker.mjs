import {resolveRequest} from './intent.mjs';
const limits = new Map();
const reply = (body, status = 200, type = 'text/plain') => new Response(body, {
  status, headers: { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
});

export async function voiceRequest(request, env) {
  const url = new URL(request.url);
  const ice = url.pathname === '/api/voice/ice';
  const intent = url.pathname === '/api/voice/intent';
  if (!intent && !ice && url.pathname !== '/api/voice/call') return reply('Unknown voice endpoint', 404);
  if (request.method !== 'POST') return reply('POST required', 405);
  if (request.headers.get('Origin') !== url.origin) return reply('Same-origin request required', 403);
  const now = Date.now();
  const caller = (intent?'intent:':'connect:')+(request.headers.get('CF-Connecting-IP') || 'local');
  if (limits.size > 2000) for (const [key, bucket] of limits) if (bucket.until < now) limits.delete(key);
  let bucket = limits.get(caller);
  if (!bucket || bucket.until < now) limits.set(caller, bucket = { until: now + 60000, requests: 0 });
  if (++bucket.requests > 24) return reply('Too many connection attempts. Retry in a minute.', 429);
  if (intent) return resolveRequest(request,env);
  if (!env.INWORLD_API_KEY) return reply('Inworld voice is unavailable on this host.', 503);
  const headers = { Authorization: 'Basic ' + env.INWORLD_API_KEY };
  try {
    if (ice) {
      const upstream = await fetch('https://api.inworld.ai/v1/realtime/ice-servers', { headers, signal: AbortSignal.timeout(10000) });
      if (!upstream.ok) return reply('Inworld voice configuration failed (' + upstream.status + ').', 502);
      const { ice_servers = [] } = await upstream.json();
      return reply(JSON.stringify({ iceServers: ice_servers }), 200, 'application/json');
    }
    if (request.headers.get('Content-Type') !== 'application/sdp') return reply('SDP required', 415);
    if (Number(request.headers.get('Content-Length')) > 65536) return reply('Offer too large', 413);
    const sdp = await request.text();
    if (sdp.length > 65536 || !sdp.startsWith('v=0') || !sdp.includes('m=audio ')) return reply('Invalid audio offer', 400);
    const upstream = await fetch('https://api.inworld.ai/v1/realtime/calls', {
      method: 'POST', headers: { ...headers, 'Content-Type': 'application/sdp' }, body: sdp,
      signal: AbortSignal.timeout(15000),
    });
    if (!upstream.ok) return reply('Inworld call setup failed (' + upstream.status + ').', 502);
    return reply(await upstream.text(), 200, 'application/sdp');
  } catch {
    return reply('Inworld voice service could not be reached.', 502);
  }
}

export default {
  fetch(request, env) {
    return new URL(request.url).pathname.startsWith('/api/voice/') ? voiceRequest(request, env) : env.ASSETS.fetch(request);
  },
};
