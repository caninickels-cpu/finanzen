// Gemeinsamer Server-Kern für C&D Finanzen (Vercel-Funktionen).
// Hält den GitHub-Zugang ausschließlich auf dem Server: Benutzer melden sich mit E-Mail/Benutzername + Passwort an.
import crypto from 'node:crypto';
import { ablageLesen, ablageSchreiben } from './_ablage.js';

export const DATEN = { owner: 'caninickels-cpu', repo: 'rechnungen-daten', branch: 'main' };
export const ALTE_APP = 'https://caninickels-cpu.github.io';
/** Bisherige Adresse auf Vercel – von dort kommt der einmalige Umzug */
const DATEI = 'zugang/konten.json';
const COOKIE = 'cdf_sitzung';
const JAHR = 365 * 24 * 3600;

// Server-Geheimnis: als Umgebungsvariable (Vercel) oder beim ersten Start zufällig erzeugt und in der privaten
// Ablage gespeichert – so muss niemand von Hand einen Wert eintragen.
let geheimCache = null;
export async function bereit() {
  if (geheimCache) return;
  const env = process.env.SITZUNG_GEHEIMNIS;
  if (env && env.length >= 32) { geheimCache = env; return; }
  const gespeichert = JSON.parse((await ablageLesen('zugang/geheimnis.json')) || 'null');
  if (gespeichert?.wert?.length >= 32) { geheimCache = gespeichert.wert; return; }
  await ablageSchreiben('zugang/geheimnis.json', JSON.stringify({ wert: crypto.randomBytes(48).toString('base64url'), erstellt: new Date().toISOString() }));
  // Erneut lesen: Starten zwei Aufrufe gleichzeitig, gilt für beide derselbe gespeicherte Wert
  geheimCache = JSON.parse(await ablageLesen('zugang/geheimnis.json')).wert;
}
function geheimnis() {
  const g = geheimCache || process.env.SITZUNG_GEHEIMNIS;
  if (!g || g.length < 32) throw new Fehler(503, 'Server ist noch nicht fertig eingerichtet (Server-Geheimnis fehlt).');
  return g;
}
export class Fehler extends Error { constructor(status, text) { super(text); this.status = status; } }

// ---------- Ablage ----------
const LEER = () => ({ konten: [], token: null, einladung: null, version: 1 });
export async function laden() {
  const text = await ablageLesen(DATEI);
  const d = text ? JSON.parse(text) : LEER();
  kontenCache = { zeit: Date.now(), d: JSON.stringify(d) };
  return d;
}
export async function speichern(daten) {
  await ablageSchreiben(DATEI, JSON.stringify(daten));
  kontenCache = { zeit: Date.now(), d: JSON.stringify(daten) };
  // Logins zusätzlich verschlüsselt bei GitHub sichern (ohne den GitHub-Schlüssel selbst)
  try { await kontenSichern(daten); } catch (e) { console.error('sicherung konten', e?.message); }
}

const KONTEN_SICHERUNG = 'sicherung/konten.enc';
async function ghInhalt(token, pfad, init = {}) {
  const r = await fetch(`https://api.github.com/repos/${DATEN.owner}/${DATEN.repo}/contents/${pfad}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(15000),
  });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`GitHub ${r.status}`);
  return r.json();
}
export async function kontenSichern(daten) {
  if (!daten.token) return;
  const token = entsiegeln(daten.token);
  const alt = await ghInhalt(token, KONTEN_SICHERUNG).catch(() => null);
  const text = versiegeln(JSON.stringify({ konten: daten.konten, gesichert: new Date().toISOString() }));
  await ghInhalt(token, KONTEN_SICHERUNG, { method: 'PUT', body: JSON.stringify({ message: 'Sicherung Logins (verschlüsselt)', content: Buffer.from(text).toString('base64'), branch: DATEN.branch, ...(alt?.sha ? { sha: alt.sha } : {}) }) });
}
/** Einmal prüfen, ob es schon eine Sicherung gibt – sonst jetzt anlegen (z. B. für Logins von vor dieser Funktion) */
let kontenGeprueft = false;
export async function kontenSicherungPruefen(daten) {
  if (kontenGeprueft || !daten.token) return;
  kontenGeprueft = true;
  const da = await ghInhalt(entsiegeln(daten.token), KONTEN_SICHERUNG).catch(() => 'unklar');
  if (da === null) await kontenSichern(daten);
}
/** Gesicherte Logins mit einem (neuen) GitHub-Schlüssel zurückholen – null, wenn es keine gibt */
export async function kontenAusSicherung(token) {
  try {
    const f = await ghInhalt(token, KONTEN_SICHERUNG);
    return f ? JSON.parse(entsiegeln(Buffer.from(f.content, 'base64').toString('utf8'))).konten : null;
  } catch { return null; }
}
// Beim Laden der App kommen viele Leseanfragen gleichzeitig. Damit nicht jede einzeln die Benutzerliste aus dem
// Speicher holt, gilt eine eben gelesene Liste 15 Sekunden (nur zum Prüfen der Anmeldung bei Lesezugriffen).
let kontenCache = null;
async function ladenFuerLesen() {
  if (kontenCache && Date.now() - kontenCache.zeit < 15000) return JSON.parse(kontenCache.d);
  return laden();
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
export async function angemeldet(req, nurLesen = false) {
  const s = sitzungLesen(req);
  if (!s) return null;
  const d = nurLesen ? await ladenFuerLesen() : await laden();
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
  if (status === 500) {
    console.error('fehler', e?.stack || e?.message);
    // Für die Fehlersuche: knappe Beschreibung ohne Inhalte (Text in Anführungszeichen wird entfernt)
    const ohneInhalt = (t) => String(t ?? '').replace(/(["'`„“]).*?\1/g, '…').slice(0, 200);
    res.__cdfFehler = globalThis.__cdfFehler = {
      zeit: new Date().toISOString(),
      fehler: `${e?.name || 'Error'}: ${ohneInhalt(e?.message)}`,
      stelle: String(e?.stack || '').split('\n').slice(1, 5).map((z) => ohneInhalt(z.trim().replace(/\(?file:\/\/[^)]*\/(?=[^/]+:\d+)/, '('))),
    };
  }
  res.status(status).json({ fehler: status === 500 ? 'Der Server hat gerade ein Problem. Bitte gleich nochmal versuchen.' : e.message });
}
