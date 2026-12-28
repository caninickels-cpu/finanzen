// Brücke: Die Server-Funktionen sind im Node-Stil (req/res) geschrieben. Netlify Functions arbeiten mit
// Request/Response. Diese Hülle übersetzt dazwischen, damit derselbe geprüfte Code auf Netlify läuft.
import { bereit } from './_kern.js';

export function alsNetlify(handler) {
  return async (request) => {
    process.env.CDF_ABLAGE = 'netlify';
    await bereit();
    const url = new URL(request.url);
    const headers = {};
    request.headers.forEach((wert, name) => { headers[name.toLowerCase()] = wert; });
    const koerper = ['GET', 'HEAD', 'OPTIONS'].includes(request.method) ? Buffer.alloc(0) : Buffer.from(await request.arrayBuffer());
    const req = {
      method: request.method,
      url: url.pathname + url.search,
      headers,
      async *[Symbol.asyncIterator]() { if (koerper.length) yield koerper; },
    };
    let status = 200;
    const kopf = new Headers();
    let inhalt = null;
    let fertig;
    const ende = new Promise((r) => { fertig = r; });
    const res = {
      status(s) { status = s; return res; },
      setHeader(n, w) { kopf.set(n, String(w)); return res; },
      getHeader(n) { return kopf.get(n); },
      json(o) { if (!kopf.has('content-type')) kopf.set('Content-Type', 'application/json; charset=utf-8'); inhalt = JSON.stringify(o); fertig(); return res; },
      send(x) { inhalt = x; fertig(); return res; },
      end(x) { if (x !== undefined) inhalt = x; fertig(); return res; },
    };
    await Promise.race([Promise.resolve(handler(req, res)).then(() => fertig()), ende]);
    await ende;
    const body = status === 204 || status === 304 || inhalt === null || inhalt === undefined ? null
      : (Buffer.isBuffer(inhalt) || inhalt instanceof Uint8Array ? inhalt : String(inhalt));
    return new Response(body, { status, headers: kopf });
  };
}
