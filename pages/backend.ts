import { routes } from './shims/registry';

// Przechwytuje fetch('/api/...') i obsługuje je handlerami z server.ts uruchomionego w przeglądarce.
const realFetch = window.fetch.bind(window);

function match(method: string, pathname: string) {
  for (const r of routes) {
    if (r.method !== method) continue;
    const names: string[] = [];
    const rx = new RegExp('^' + r.pattern.replace(/:([A-Za-z_]+)/g, (_m, n) => { names.push(n); return '([^/]+)'; }) + '$');
    const m = pathname.match(rx);
    if (m) {
      const params: Record<string, string> = {};
      names.forEach((n, i) => (params[n] = decodeURIComponent(m[i + 1])));
      return { route: r, params };
    }
  }
  return null;
}

window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  if (!url.startsWith('/api/')) return realFetch(input as any, init);
  const u = new URL(url, location.origin);
  const method = (init?.method || (typeof input === 'object' && 'method' in input ? (input as Request).method : 'GET')).toUpperCase();
  const found = match(method, u.pathname);
  if (!found) return new Response(JSON.stringify({ error: 'Nie znaleziono trasy ' + u.pathname }), { status: 404, headers: { 'Content-Type': 'application/json' } });
  let body: any = {};
  if (typeof init?.body === 'string' && init.body) { try { body = JSON.parse(init.body); } catch { body = {}; } }
  return new Promise<Response>((resolve) => {
    const headers: Record<string, string> = {};
    let status = 200;
    const send = (payload: string) => resolve(new Response(payload, { status, headers }));
    const res: any = {
      status(c: number) { status = c; return res; },
      setHeader(k: string, v: string) { headers[k] = v; return res; },
      json(o: any) { headers['Content-Type'] = 'application/json'; send(JSON.stringify(o)); return res; },
      send(s: any) { send(typeof s === 'string' ? s : JSON.stringify(s)); return res; },
      end() { send(''); return res; },
    };
    const req = { body, params: found.params, query: Object.fromEntries(u.searchParams), method, path: u.pathname };
    Promise.resolve()
      .then(() => found.route.handler(req, res))
      .catch((e: any) => { status = 500; headers['Content-Type'] = 'application/json'; send(JSON.stringify({ error: String(e?.message || e) })); });
  });
};
