// Private Finanzbücher: Jeder Login liest und ändert nur sein eigenes Buch.
// Die Bücher liegen nicht im gemeinsamen Daten-Repository, sondern getrennt pro Konto in der Server-Ablage.
// Beim ersten Aufruf wird ein vorhandenes Buch aus dem Daten-Repository (firmen/<id>/privat.json)
// übernommen und dort gelöscht, damit es für die andere Person nicht mehr lesbar ist.
import { ablageLesen, ablageSchreiben } from './_ablage.js';
import { DATEN, Fehler, angemeldet, antwortFehler, eigeneHerkunft, entsiegeln, koerper, versiegeln } from './_kern.js';
import { bereit } from './_kern.js';

const LEER = { einnahmen: [], ausgaben: [], fixkosten: [] };
const MAX = 2_000_000;
const name = (kontoId) => `privat/${String(kontoId).replace(/[^a-zA-Z0-9_-]/g, '')}.json`;

// Kurz- und Spitznamen, unter denen ihr euch angemeldet habt → Vorname im Personen-Bereich
const SPITZNAMEN = { cani: 'carsten', kani: 'carsten', dani: 'daniela', danny: 'daniela' };
const vorname = (t) => String(t ?? '').trim().toLowerCase().split(/[\s.@_-]+/)[0] ?? '';
function passt(konto, personName) {
  const p = vorname(personName);
  if (p.length < 3) return false;
  return [vorname(konto.name), vorname(konto.email)].some((kandidat) => {
    const k = SPITZNAMEN[kandidat] ?? Object.entries(SPITZNAMEN).find(([n]) => kandidat.startsWith(n))?.[1] ?? kandidat;
    return k.length >= 3 && (p.startsWith(k) || k.startsWith(p) || p.slice(0, 3) === k.slice(0, 3));
  });
}

async function gh(token, pfad, init = {}) {
  const r = await fetch(`https://api.github.com/repos/${DATEN.owner}/${DATEN.repo}${pfad}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(20000),
  });
  if (r.status === 404) return null;
  if (!r.ok) throw new Fehler(502, `GitHub antwortet nicht (${r.status}).`);
  return r.json();
}
const inhalt = (j) => JSON.parse(Buffer.from(j.content, 'base64').toString('utf8'));
const sicherungPfad = (kontoId) => `sicherung/privat-${String(kontoId).replace(/[^a-zA-Z0-9_-]/g, '')}.enc`;

/** Verschlüsselte Sicherung des privaten Buchs im Daten-Repository (nur der Server kann sie lesen) */
async function sichern(konto, d, stand) {
  if (!d.token) return;
  const token = entsiegeln(d.token);
  const pfad = sicherungPfad(konto.id);
  const alt = await gh(token, `/contents/${pfad}`).catch(() => null);
  const text = versiegeln(JSON.stringify(stand));
  await gh(token, `/contents/${pfad}`, {
    method: 'PUT',
    body: JSON.stringify({ message: 'Sicherung privates Finanzbuch (verschlüsselt)', content: Buffer.from(text).toString('base64'), branch: DATEN.branch, ...(alt?.sha ? { sha: alt.sha } : {}) }),
  });
}
async function ausSicherung(konto, d) {
  if (!d.token) return null;
  try {
    const { entsiegeln: ent } = await import('./_kern.js');
    const f = await gh(entsiegeln(d.token), `/contents/${sicherungPfad(konto.id)}`);
    return f ? JSON.parse(ent(Buffer.from(f.content, 'base64').toString('utf8'))) : null;
  } catch { return null; }
}

/** Vorhandenes Buch aus dem Daten-Repository übernehmen (einmalig) */
async function uebernehmen(konto, d) {
  const neu = { buch: { ...LEER }, version: 1, personId: `k-${konto.id}`, personName: konto.name };
  if (!d.token) return neu;
  const token = entsiegeln(d.token);
  const ordner = (await gh(token, '/contents/firmen')) ?? [];
  for (const o of ordner.filter((x) => x.type === 'dir')) {
    const f = await gh(token, `/contents/firmen/${o.name}/firma.json`);
    if (!f) continue;
    const firma = inhalt(f);
    if (!passt(konto, firma.name)) continue;
    neu.personId = firma.id ?? o.name;
    neu.personName = firma.name;
    const p = await gh(token, `/contents/firmen/${o.name}/privat.json`);
    if (p) {
      neu.buch = { ...LEER, ...inhalt(p) };
      // Erst speichern, dann im gemeinsamen Repository löschen
      await ablageSchreiben(name(konto.id), JSON.stringify(neu));
      await gh(token, `/contents/firmen/${o.name}/privat.json`, {
        method: 'DELETE',
        body: JSON.stringify({ message: `Privates Finanzbuch von ${firma.name} in den geschützten Bereich verschoben`, sha: p.sha, branch: DATEN.branch }),
      });
    }
    return neu;
  }
  return neu;
}

/** Eigenes Buch holen (beim ersten Mal aus dem Daten-Repository übernehmen) */
export async function privatStandLaden(konto, d) {
  const datei = name(konto.id);
  let stand = JSON.parse((await ablageLesen(datei)) || 'null');
  if (!stand) {
    // Zuerst die verschlüsselte Sicherung, sonst ein altes Buch aus dem Daten-Repository übernehmen
    const uebernommen = (await ausSicherung(konto, d)) ?? (await uebernehmen(konto, d));
    // Lief parallel schon eine Übernahme? Dann deren Ergebnis nehmen, nie überschreiben
    const inzwischen = JSON.parse((await ablageLesen(datei)) || 'null');
    stand = inzwischen ?? uebernommen;
    if (!inzwischen) await ablageSchreiben(datei, JSON.stringify(stand));
  }
  return stand;
}

export default async function handler(req, res) {
  await bereit().catch(() => undefined); // Server-Geheimnis laden (auf Vercel nötig, auf Netlify schon erledigt)
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (req.method !== 'GET' && !eigeneHerkunft(req)) throw new Fehler(403, 'Ungültige Herkunft.');
    const a = await angemeldet(req);
    if (!a) throw new Fehler(401, 'Bitte neu anmelden.');
    const datei = name(a.konto.id);
    const stand = await privatStandLaden(a.konto, a.daten);
    if (req.method === 'GET') return res.status(200).json(stand);
    if (req.method !== 'POST') throw new Fehler(405, 'Nicht erlaubt.');
    const roh = await koerper(req);
    const text = Buffer.isBuffer(roh) ? roh.toString('utf8') : JSON.stringify(roh);
    if (text.length > MAX) throw new Fehler(413, 'Das Finanzbuch ist zu groß.');
    let b;
    try { b = JSON.parse(text); } catch { throw new Fehler(400, 'Ungültige Daten.'); }
    if (!b || typeof b.buch !== 'object' || !Array.isArray(b.buch.einnahmen) || !Array.isArray(b.buch.ausgaben) || !Array.isArray(b.buch.fixkosten))
      throw new Fehler(400, 'Ungültige Daten.');
    if (b.version !== stand.version) throw new Fehler(409, 'Dein Finanzbuch wurde gerade auf einem anderen Gerät geändert. Bitte die Seite neu laden.');
    const neu = { ...stand, buch: b.buch, version: stand.version + 1, geaendert: new Date().toISOString() };
    await ablageSchreiben(datei, JSON.stringify(neu));
    try { await sichern(a.konto, a.daten, neu); } catch (e) { console.error('sicherung', e?.message); }
    return res.status(200).json({ version: neu.version });
  } catch (e) {
    return antwortFehler(res, e);
  }
}
