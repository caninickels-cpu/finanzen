// Weiterleitung zur GitHub-API – der Schlüssel bleibt auf dem Server. Nur für angemeldete Benutzer
// und nur für das Daten-Repository.
import { DATEN, Fehler, angemeldet, antwortFehler, eigeneHerkunft, entsiegeln, koerper } from './_kern.js';
import { bereit } from './_kern.js';

const ERLAUBT = [`/repos/${DATEN.owner}/${DATEN.repo}`, '/user'];

export default async function handler(req, res) {
  await bereit().catch(() => undefined); // Server-Geheimnis laden (auf Vercel nötig, auf Netlify schon erledigt)
  res.setHeader('Cache-Control', 'no-store');
  try {
    const pfad = new URL(req.url, 'https://x').searchParams.get('pfad') || '';
    if (!pfad.startsWith('/') || pfad.includes('..') || !ERLAUBT.some((p) => pfad === p || pfad.startsWith(p + '/') || pfad.startsWith(p + '?')))
      throw new Fehler(403, 'Nicht erlaubt.');
    // Private Finanzbücher gehören nicht ins gemeinsame Repository – der Weg dorthin ist gesperrt
    if (/privat\.json|sicherung\//i.test(decodeURIComponent(pfad))) throw new Fehler(403, 'Nicht erlaubt.');
    if (req.method !== 'GET' && !eigeneHerkunft(req)) throw new Fehler(403, 'Ungültige Herkunft.');
    const a = await angemeldet(req, req.method === 'GET');
    if (!a) throw new Fehler(401, 'Bitte neu anmelden.');
    if (a.konto.rolle !== 'admin' && req.method !== 'GET') throw new Fehler(403, 'Nur lesen erlaubt.');
    if (!a.daten.token) throw new Fehler(503, 'Der GitHub-Zugang ist noch nicht eingerichtet.');
    const token = entsiegeln(a.daten.token);
    let body = ['GET', 'HEAD'].includes(req.method) ? undefined : await koerper(req);
    // Änderungsprotokoll (GoBD): Jede Änderung trägt die angemeldete Person als Autor – nicht den technischen Zugang
    if (body && req.method === 'POST' && /\/git\/commits$/.test(pfad)) {
      const c = JSON.parse(Buffer.isBuffer(body) ? body.toString('utf8') : JSON.stringify(body));
      c.author = { name: a.konto.name, email: a.konto.email, date: new Date().toISOString() };
      c.message = `${c.message}\n\nGeändert-von: ${a.konto.name} <${a.konto.email}>`;
      body = Buffer.from(JSON.stringify(c));
    }
    const r = await fetch('https://api.github.com' + pfad, {
      method: req.method,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: req.headers.accept || 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? (Buffer.isBuffer(body) ? body : JSON.stringify(body)) : undefined,
      signal: AbortSignal.timeout(60000),
    });
    if (r.status === 401) throw new Fehler(502, 'Der GitHub-Zugang des Servers funktioniert nicht mehr. Ein Admin muss unter Zahnrad → „GitHub-Zugang“ einen neuen Schlüssel hinterlegen.');
    res.status(r.status);
    const typ = r.headers.get('content-type'); if (typ) res.setHeader('Content-Type', typ);
    res.setHeader('X-Angemeldet', encodeURIComponent(a.konto.name));
    if (r.status === 204) return res.end();
    res.end(Buffer.from(await r.arrayBuffer()));
  } catch (e) { return antwortFehler(res, e); }
}
