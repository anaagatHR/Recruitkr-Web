/**
 * api.recruitkr.com failover, like an inverter: every request goes to the office
 * server (Cloudflare Tunnel). Only when Cloudflare can't reach it is the same request
 * sent to the Render standby, which runs the same backend on the same database.
 * Nothing to switch back: the next request tries the office first again.
 */
export const STANDBY_ORIGIN = 'https://recruitkr-web.onrender.com';

// The request never reached the backend: 502 = tunnel up but container down,
// 521-523 = origin unreachable, 530 = tunnel down. Anything else (incl. 504/524
// timeouts) may have reached it, so a write there must not be repeated on Render.
const CANT_REACH = new Set([502, 521, 522, 523, 530]);

const tag = (res, upstream) => {
  const out = new Response(res.body, res);
  out.headers.set('x-rk-upstream', upstream);
  return out;
};

export default {
  async fetch(request) {
    // Sockets keep the office connection; socket.io falls back to polling, which fails over.
    if (request.headers.get('upgrade')) return fetch(request);

    const init = {
      method: request.method,
      headers: request.headers,
      redirect: 'manual',
      // Buffered so the same body can be sent a second time.
      body: ['GET', 'HEAD'].includes(request.method) ? undefined : await request.arrayBuffer(),
    };

    try {
      const res = await fetch(request.url, init);
      if (!CANT_REACH.has(res.status)) return tag(res, 'office');
    } catch {
      // Office unreachable: fall through to the standby.
    }

    const url = new URL(request.url);
    // Render picks the service by Host, so it must not see api.recruitkr.com.
    const headers = new Headers(init.headers);
    headers.delete('host');
    return tag(await fetch(STANDBY_ORIGIN + url.pathname + url.search, { ...init, headers }), 'standby');
  },
};
