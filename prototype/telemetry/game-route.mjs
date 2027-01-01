const origin = 'https://parry-game-origin.manlyredfish.com';

/** Stream an approved game path, with a friendly response during origin outages. */
export async function serveGame(request) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
  }

  const { pathname } = new URL(request.url);
  // Concatenate the vetted pathname to a fixed origin and handle redirects here
  // so the browser stays on the hub hostname and receives a relative release URL.
  try {
    const response = await fetch(origin + pathname, { method: request.method, redirect: 'manual' });
    if (response.status < 500) return response;
    await response.body?.cancel().catch(() => {});
  } catch {
    // Cloudflare can throw on a failed subrequest or return a tunnel 5xx.
  }

  const headers = { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' };
  const body = '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Game offline</title><p>Frog Parries the Universe is offline right now.</p><p><a href="/">Back to the prototypes</a></p>';
  return new Response(request.method === 'HEAD' ? null : body, { status: 503, headers });
}
