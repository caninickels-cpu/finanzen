// Gemeinsamer Server-Kern für C&D Finanzen (Vercel Functions).
// Hält den GitHub-Zugang ausschließlich auf dem Server: Benutzer melden sich mit E-Mail/Benutzername + Passwort an.
import crypto from 'node:crypto';
import { get, put } from '@vercel/blob';

export const DATEN = { owner: 'caninickels-cpu', repo: 'rechnungen-daten', branch: 'main' };
export const ALTE_APP = 'https://caninickels-cpu.github.io';
const DATEI = 'zugang/konten.json';
const COOKIE = 'cdf_sitzung';
const JAHR = 365 * 24 * 3600;

function geheimnis() {
  const g = process.env.SITZUNG_GEHEIMNIS;
  if (!g || g.length < 32) throw new Fehler(503, 'Server ist noch nicht fertig eingerichtet (SITZUNG_GEHEIMNIS fehlt).');
  return g;
}
export class Fehler extends Error { constructor(status, text) { super(text); this.status = status; } }

// ---------- Ablage (privater Vercel-Blob) ----------
// Nur für lokale Tests: Ablage in einer Datei statt im Blob
const LOKAL = process.env.CDF_LOKAL_DATEI;
export async function laden() {
  if (LOKAL) { const fs = await import('node:fs'); return fs.existsSync(LOKAL) ? JSON.parse(fs.readFileSync(LOKAL, 'utf8')) : { konten: [], token: null, einladung: null, version: 1 }; }
  const r = await get(DATEI, { access: 'private', useCache: false }).catch((e) => { if (e?.name === 'BlobNotFoundError') return null; throw e; });
  if (!r) return { konten: [], token: null, einladung: null, version: 1 };
  const text = await new Response(r.stream).text();
  return JSON.parse(text);
}
export async function speichern(daten) {
  if (LOKAL) { const fs = await import('node:fs'); fs.writeFileSync(LOKAL, JSON.stringify(daten)); return; }
  await put(DATEI, JSON.stringify(daten), { access: 'private', allowOverwrite: true, addRandomSuffix: false, contentType: 'application/json' });
}

// ---------- GitHub-Schlüssel verschlüsselt ablegen ----------
const tresorKey = () => crypto.createHash('sha256').update('tresor:' + geheimnis()).digest();
export function versiegeln(text) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', tresorKey(), iv);
  const enc = Buffer.concat([c.update(text, 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), enc]).toString('base64');
}
export function entsiegeln(b64) {
  const b = Buffer.from(b64, 'base64');
  const d = crypto.createDecipheriv('aes-256-gcm', tresorKey(), b.subarray(0, 12));
  d.setAuthTag(b.subarray(12, 28));
  return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
}

// ---------- Passwörter ----------
export function hashen(passwort, salz = crypto.randomBytes(16).toString('base64')) {
  const h = crypto.scryptSync(passwort, salz, 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }).toString('base64');
  return { salz, hash: h };
}
export function passt(passwort, e) {
  if (!e?.hash) return false;
  const h = Buffer.from(hashen(passwort, e.salz).hash, 'base64');
  const s = Buffer.from(e.hash, 'base64');
  return h.length === s.length && crypto.timingSafeEqual(h, s);
}
export const normal = (s) => String(s ?? '').trim().toLowerCase();
export const MIN = 10;
export function pruefeEingaben({ email, name, passwort }) {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email ?? '').trim())) throw new Fehler(400, 'Bitte eine gültige E-Mail-Adresse eingeben.');
  if (!normal(name) || normal(name).includes('@') || normal(name).length > 60) throw new Fehler(400, 'Bitte einen Benutzernamen (ohne @) eingeben.');
  if (String(passwort ?? '').length < MIN) throw new Fehler(400, `Das Passwort braucht mindestens ${MIN} Zeichen.`);
}
export const finde = (d, kennung) => d.konten.find((k) => normal(k.email) === normal(kennung) || normal(k.name) === normal(kennung));

// ---------- Sitzung (signiertes Cookie, verlängert sich bei Nutzung) ----------
const signieren = (s) => crypto.createHmac('sha256', 'sitzung:' + geheimnis()).update(s).digest('base64url');
export function sitzungSetzen(res, konto) {
  const daten = Buffer.from(JSON.stringify({ id: konto.id, exp: Date.now() + JAHR * 1000 })).toString('base64url');
  res.setHeader('Set-Cookie', `${COOKIE}=${daten}.${signieren(daten)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${JAHR}`);
}
export function sitzungLoeschen(res) {
  res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`);
}
export function sitzungLesen(req) {
  const roh = String(req.headers.cookie || '').split(';').map((x) => x.trim()).find((x) => x.startsWith(COOKIE + '='));
  if (!roh) return null;
  const [daten, sig] = roh.slice(COOKIE.length + 1).split('.');
  if (!daten || !sig) return null;
  const soll = signieren(daten);
  if (soll.length !== sig.length || !crypto.timingSafeEqual(Buffer.from(soll), Buffer.from(sig))) return null;
  try { const o = JSON.parse(Buffer.from(daten, 'base64url').toString('utf8')); return o.exp > Date.now() ? o : null; } catch { return null; }
}
export async function angemeldet(req) {
  const s = sitzungLesen(req);
  if (!s) return null;
  const d = await laden();
  const konto = d.konten.find((k) => k.id === s.id);
  return konto ? { konto, daten: d } : null;
}

// ---------- Hilfen ----------
export async function koerper(req) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return req.body;
  const teile = [];
  for await (const t of req) teile.push(t);
  const roh = Buffer.concat(teile);
  return roh;
}
export async function jsonKoerper(req) {
  const b = await koerper(req);
  if (!Buffer.isBuffer(b)) return b;
  if (b.length > 20000) throw new Fehler(413, 'Anfrage zu groß.');
  try { return JSON.parse(b.toString('utf8') || '{}'); } catch { return {}; }
}
export function eigeneHerkunft(req, auchAlteApp = false) {
  const origin = req.headers.origin;
  if (!origin) return true; // gleicher Ursprung ohne Origin-Header (GET)
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  return origin === `https://${host}` || (auchAlteApp && origin === ALTE_APP);
}
export async function githubPruefen(token) {
  const r = await fetch(`https://api.github.com/repos/${DATEN.owner}/${DATEN.repo}`, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
    signal: AbortSignal.timeout(12000),
  });
  if (r.status === 401) throw new Fehler(400, 'Dieser GitHub-Schlüssel ist ungültig oder abgelaufen.');
  if (!r.ok) throw new Fehler(400, 'Mit diesem Schlüssel kommt der Server nicht an „rechnungen-daten“. Beim Schlüssel muss rechnungen-daten angehakt sein.');
  const j = await r.json();
  if (!j.permissions?.push) throw new Fehler(400, 'Der Schlüssel darf nichts speichern – bei „Contents“ muss „Read and write“ stehen.');
}
export const oeffentlich = (k) => ({ name: k.name, email: k.email, rolle: k.rolle });
export function antwortFehler(res, e) {
  const status = e instanceof Fehler ? e.status : 500;
  if (status === 500) console.error('fehler', e?.message);
  res.status(status).json({ fehler: status === 500 ? 'Der Server hat gerade ein Problem. Bitte gleich nochmal versuchen.' : e.message });
}
