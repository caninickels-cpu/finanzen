// Unveränderbares Archiv (GoBD): kopiert alle geschäftlichen Unterlagen – ausgestellte Rechnungen (PDF/XML),
// Eingangsrechnungen, Belege und JEDE Version der Buchungsdaten – in einen Backblaze-B2-Bucket mit Object Lock
// im Compliance-Modus. Dort kann sie bis zum Ablauf der Frist niemand ändern oder löschen – auch wir selbst nicht.
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { ablageLesen, ablageSchreiben } from './_ablage.js';
import { DATEN, Fehler, angemeldet, antwortFehler, eigeneHerkunft, entsiegeln, jsonKoerper, laden, versiegeln } from './_kern.js';

const B2 = 'https://api.backblazeb2.com/b2api/v3';
const KONFIG = 'zugang/archiv.json';
const JAHRE = 10; // Rechnungen/Belege 8 Jahre, Bücher/Aufzeichnungen 10 Jahre → einheitlich 10 volle Jahre nach Jahresende

/** Was archiviert wird: alles Geschäftliche der Firmen (nicht Zuhause/Privat) */
export const zuArchivieren = (pfad) => /^verfahrensdoku\/[^/]+\.pdf$/.test(pfad)
  || /^firmen\/[^/]+\/(rechnungen|eingang|belege|angebote|bank)\//.test(pfad)
  || /^firmen\/[^/]+\/[^/]+\.json$/.test(pfad) && !/\/privat\.json$/.test(pfad);

export async function konfigLaden() {
  const t = await ablageLesen(KONFIG);
  return t ? JSON.parse(t) : { manifest: {} };
}
export async function konfigSpeichern(k) {
  await ablageSchreiben(KONFIG, JSON.stringify(k));
}

// ---------- Backblaze B2 ----------
export async function b2Anmelden(keyId, appKey) {
  const r = await fetch(`${B2}/b2_authorize_account`, { headers: { Authorization: 'Basic ' + Buffer.from(`${keyId}:${appKey}`).toString('base64') }, signal: AbortSignal.timeout(15000) });
  if (r.status === 401) throw new Fehler(400, 'Backblaze lehnt den Schlüssel ab. Bitte „keyID“ und „applicationKey“ genau so kopieren, wie Backblaze sie anzeigt.');
  if (!r.ok) throw new Fehler(502, `Backblaze antwortet nicht richtig (${r.status}).`);
  const j = await r.json();
  return { token: j.authorizationToken, apiUrl: j.apiInfo.storageApi.apiUrl, accountId: j.accountId, erlaubt: j.apiInfo.storageApi };
}
async function b2(sitzung, aufruf, daten) {
  const r = await fetch(`${sitzung.apiUrl}/b2api/v3/${aufruf}`, { method: 'POST', headers: { Authorization: sitzung.token, 'Content-Type': 'application/json' }, body: JSON.stringify(daten), signal: AbortSignal.timeout(20000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Fehler(502, `Backblaze (${aufruf}): ${j.message || r.status}`);
  return j;
}
const bisZeitpunkt = (jahr) => Date.UTC(jahr + JAHRE + 1, 0, 1); // z. B. 2026 → gesperrt bis 01.01.2037

async function hochladen(ziel, name, inhalt, sperreBis) {
  const r = await fetch(ziel.uploadUrl, {
    method: 'POST',
    headers: {
      Authorization: ziel.authorizationToken,
      'X-Bz-File-Name': encodeURIComponent(name).replace(/%2F/g, '/'),
      'Content-Type': 'b2/x-auto',
      'Content-Length': String(inhalt.length),
      'X-Bz-Content-Sha1': crypto.createHash('sha1').update(inhalt).digest('hex'),
      'X-Bz-File-Retention-Mode': 'compliance',
      'X-Bz-File-Retention-Retain-Until-Timestamp': String(sperreBis),
    },
    body: inhalt,
    signal: AbortSignal.timeout(60000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (r.status === 401 && /retention|lock/i.test(j.message || '')) throw new Fehler(400, 'Der Backblaze-Schlüssel darf keine Sperre setzen. Bitte einen Schlüssel mit „Read and Write“ für genau diesen Bucket erstellen.');
    throw new Fehler(502, `Hochladen fehlgeschlagen: ${j.message || r.status}`);
  }
  const ret = j.fileRetention?.value;
  if (ret?.mode !== 'compliance') throw new Fehler(400, 'Backblaze hat die Datei ohne Sperre gespeichert. Beim Bucket muss „Object Lock“ eingeschaltet sein.');
  return j.fileId;
}

// ---------- GitHub (Daten lesen) ----------
async function gh(token, pfad) {
  const r = await fetch('https://api.github.com' + pfad, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' }, signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Fehler(502, `GitHub antwortet nicht (${r.status}).`);
  return r.json();
}

/** Abgleich: alles noch nicht Archivierte hochladen. Jede neue Version einer Datei wird zusätzlich abgelegt. */
export async function abgleichen(zeitLimitMs = 240000) {
  const start = Date.now();
  const k = await konfigLaden();
  if (!k.b2) return { eingerichtet: false };
  const d = await laden();
  if (!d.token) throw new Fehler(503, 'Der GitHub-Zugang ist noch nicht eingerichtet.');
  const token = entsiegeln(d.token);
  const basis = `/repos/${DATEN.owner}/${DATEN.repo}`;
  const ref = await gh(token, `${basis}/git/ref/heads/${DATEN.branch}`);
  const commit = await gh(token, `${basis}/git/commits/${ref.object.sha}`);
  const baum = await gh(token, `${basis}/git/trees/${commit.tree.sha}?recursive=1`);
  const offen = baum.tree.filter((e) => e.type === 'blob' && zuArchivieren(e.path) && !k.manifest[`${e.path}@${e.sha}`]);
  let neu = 0;
  if (offen.length) {
    const s = await b2Anmelden(k.b2.keyId, entsiegeln(k.b2.appKey));
    const ziel = await b2(s, 'b2_get_upload_url', { bucketId: k.b2.bucketId });
    for (const e of offen) {
      if (Date.now() - start > zeitLimitMs) break;
      const blob = await gh(token, `${basis}/git/blobs/${e.sha}`);
      const roh = Buffer.from(blob.content, 'base64');
      const jahr = new Date().getUTCFullYear();
      // Name enthält die Git-Version: jede Fassung bleibt einzeln und unveränderbar erhalten.
      // Buchungslisten (JSON) wachsen mit jeder Buchung und werden bei jeder Änderung neu gesichert –
      // deshalb verlustfrei gepackt (.json.gz, ca. 1/10 der Größe; mit jedem Entpacker zu öffnen).
      const istJson = /\.json$/.test(e.path);
      const inhalt = istJson ? zlib.gzipSync(roh, { level: 9 }) : roh;
      const name = istJson ? `${e.path.replace(/\.json$/, '')}/${new Date().toISOString().slice(0, 19).replace(/:/g, '-')}_${e.sha.slice(0, 10)}.json.gz` : e.path;
      const fileId = await hochladen(ziel, name, inhalt, bisZeitpunkt(jahr));
      k.manifest[`${e.path}@${e.sha}`] = { am: new Date().toISOString(), bis: new Date(bisZeitpunkt(jahr)).toISOString().slice(0, 10), name, fileId };
      neu++;
    }
  }
  k.zuletzt = new Date().toISOString();
  k.letzterFehler = null;
  await konfigSpeichern(k);
  return { eingerichtet: true, neu, offen: offen.length - neu, gesamt: Object.keys(k.manifest).length, zuletzt: k.zuletzt };
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const aktion = new URL(req.url, 'https://x').searchParams.get('aktion') || 'status';
  try {
    // Täglicher Lauf (Vercel Cron) – auch wenn niemand die App öffnet. Auf Netlify: eigene geplante Funktion.
    if (aktion === 'cron') {
      if (!process.env.CRON_SECRET || req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`) throw new Fehler(401, 'Nicht erlaubt.');
      try { return res.status(200).json(await abgleichen()); }
      catch (e) { const k = await konfigLaden(); k.letzterFehler = { am: new Date().toISOString(), text: e.message }; await konfigSpeichern(k); throw e; }
    }
    // Öffentliche Kurz-Auskunft für die monatliche Kontrolle: nur ob das Archiv läuft, keine Inhalte
    if (aktion === 'gesundheit' && req.method === 'GET') {
      const k = await konfigLaden();
      return res.status(200).json({ eingerichtet: !!k.b2, zuletzt: k.zuletzt ?? null, fehler: !!k.letzterFehler, fehlerAm: k.letzterFehler?.am ?? null, dateien: Object.keys(k.manifest || {}).length });
    }
    const a = await angemeldet(req);
    if (!a) throw new Fehler(401, 'Bitte neu anmelden.');
    if (req.method === 'POST' && !eigeneHerkunft(req)) throw new Fehler(403, 'Ungültige Herkunft.');

    if (aktion === 'status') {
      const k = await konfigLaden();
      const eintraege = Object.values(k.manifest || {});
      return res.status(200).json({
        eingerichtet: !!k.b2, bucket: k.b2?.bucketName ?? null, gesamt: eintraege.length, zuletzt: k.zuletzt ?? null,
        sperreBis: eintraege.map((x) => x.bis).sort().at(-1) ?? null, fehler: k.letzterFehler ?? null,
      });
    }
    if (aktion === 'abgleich' && req.method === 'POST') {
      try { return res.status(200).json(await abgleichen(45000)); }
      catch (e) { const k = await konfigLaden(); k.letzterFehler = { am: new Date().toISOString(), text: e.message }; await konfigSpeichern(k); throw e; }
    }
    if (aktion === 'einrichten' && req.method === 'POST') {
      if (a.konto.rolle !== 'admin') throw new Fehler(403, 'Dafür brauchst du Admin-Rechte.');
      const b = await jsonKoerper(req);
      const keyId = String(b.keyId ?? '').trim(), appKey = String(b.appKey ?? '').trim(), bucketName = String(b.bucket ?? '').trim();
      if (!keyId || !appKey || !bucketName) throw new Fehler(400, 'Bitte keyID, applicationKey und den Bucket-Namen eintragen.');
      const s = await b2Anmelden(keyId, appKey);
      let bucketId = s.erlaubt.bucketId;
      if (!bucketId || s.erlaubt.bucketName !== bucketName) {
        const l = await b2(s, 'b2_list_buckets', { accountId: s.accountId, bucketName });
        bucketId = l.buckets?.[0]?.bucketId;
        if (!bucketId) throw new Fehler(400, `Einen Bucket „${bucketName}“ findet Backblaze mit diesem Schlüssel nicht.`);
      }
      // Probe: kleine Datei mit 1 Tag Sperre – beweist, dass Object Lock wirklich greift
      const ziel = await b2(s, 'b2_get_upload_url', { bucketId });
      await hochladen(ziel, '_einrichtung/pruefung.txt', Buffer.from(`C&D Finanzen – Archiv geprüft am ${new Date().toISOString()}\n`), Date.now() + 24 * 3600 * 1000);
      const k = await konfigLaden();
      k.b2 = { keyId, appKey: versiegeln(appKey), bucketId, bucketName, eingerichtetAm: new Date().toISOString(), von: a.konto.email };
      await konfigSpeichern(k);
      const ergebnis = await abgleichen(45000).catch((e) => ({ fehler: e.message }));
      return res.status(200).json({ ok: true, ...ergebnis });
    }
    throw new Fehler(404, 'Unbekannte Aktion.');
  } catch (e) { return antwortFehler(res, e); }
}
