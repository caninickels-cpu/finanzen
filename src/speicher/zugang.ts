/**
 * Anmeldung mit Benutzername + Passwort auf jedem Gerät.
 *
 * Der GitHub-Token wird mit dem Passwort verschlüsselt (AES-GCM 256, Schlüssel per PBKDF2-SHA256,
 * 600.000 Runden, zufälliges Salz) und als zugang.json im öffentlichen App-Repository abgelegt.
 * Ohne Passwort ist der Inhalt nicht lesbar; Benutzernamen stehen nur als SHA-256-Prüfsumme darin.
 * Deshalb: ein langes Passwort wählen (mind. 10 Zeichen).
 */
import type { Verbindung } from './github';

const RUNDEN = 600_000;
const DATEI = 'zugang.json';
export const MIN_LAENGE = 10;

interface Eintrag { salz: string; iv: string; geheim: string; runden: number }
export interface ZugangDatei { version: 1; benutzer: Record<string, Eintrag> }

const b64 = (b: Uint8Array) => { let s = ''; for (const x of b) s += String.fromCharCode(x); return btoa(s); };
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/** Öffentliches App-Repository aus der Adresse ableiten (caninickels-cpu.github.io/finanzen). */
export function appRepo(): { owner: string; repo: string } {
  const m = /^([a-z0-9-]+)\.github\.io$/i.exec(location.hostname);
  const pfad = location.pathname.split('/').filter(Boolean)[0];
  return m && pfad ? { owner: m[1], repo: pfad } : { owner: 'caninickels-cpu', repo: 'finanzen' };
}

const normal = (name: string) => name.trim().toLowerCase();

async function namensSchluessel(name: string): Promise<string> {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`finanzen:${normal(name)}`));
  return [...new Uint8Array(h)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

async function schluessel(name: string, passwort: string, salz: Uint8Array, runden: number): Promise<CryptoKey> {
  const basis = await crypto.subtle.importKey('raw', new TextEncoder().encode(`${normal(name)}\u0000${passwort}`), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: salz as BufferSource, iterations: runden, hash: 'SHA-256' }, basis,
    { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export async function verschluesseln(name: string, passwort: string, v: Verbindung, runden = RUNDEN): Promise<Eintrag> {
  const salz = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const k = await schluessel(name, passwort, salz, runden);
  const klar = new TextEncoder().encode(JSON.stringify(v));
  const geheim = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, klar));
  return { salz: b64(salz), iv: b64(iv), geheim: b64(geheim), runden };
}

export async function entschluesseln(name: string, passwort: string, e: Eintrag): Promise<Verbindung> {
  try {
    const k = await schluessel(name, passwort, unb64(e.salz), e.runden);
    const klar = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(e.iv) as BufferSource }, k, unb64(e.geheim) as BufferSource);
    return JSON.parse(new TextDecoder().decode(klar));
  } catch {
    throw new Error('Benutzername oder Passwort ist falsch.');
  }
}

/** zugang.json lesen (ohne Anmeldung, das Repository ist öffentlich). */
export async function zugangLaden(): Promise<{ datei: ZugangDatei | null; sha?: string }> {
  const { owner, repo } = appRepo();
  const r = await fetch(`https://api.github.com/repos/${owner}/${repo}/contents/${DATEI}?t=${Date.now()}`, {
    headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store',
  });
  if (r.status === 404) return { datei: null };
  if (!r.ok) throw new Error(`Anmeldedaten konnten nicht geladen werden (GitHub ${r.status}). Bitte Internetverbindung prüfen.`);
  const j = await r.json();
  const text = new TextDecoder().decode(unb64(String(j.content).replace(/\s/g, '')));
  return { datei: JSON.parse(text), sha: j.sha };
}

export async function anmelden(name: string, passwort: string): Promise<Verbindung> {
  const { datei } = await zugangLaden();
  const e = datei?.benutzer[await namensSchluessel(name)];
  if (!e) throw new Error(datei ? 'Benutzername oder Passwort ist falsch.' : 'Es ist noch keine Anmeldung eingerichtet.');
  return entschluesseln(name, passwort, e);
}

/** Benutzer anlegen oder Passwort ändern – schreibt zugang.json mit dem Token ins App-Repository. */
export async function benutzerSpeichern(name: string, passwort: string, v: Verbindung): Promise<void> {
  if (!normal(name)) throw new Error('Bitte einen Benutzernamen eingeben.');
  if (passwort.length < MIN_LAENGE) throw new Error(`Das Passwort braucht mindestens ${MIN_LAENGE} Zeichen.`);
  const { owner, repo } = appRepo();
  const { datei, sha } = await zugangLaden();
  const neu: ZugangDatei = datei ?? { version: 1, benutzer: {} };
  neu.benutzer[await namensSchluessel(name)] = await verschluesseln(name, passwort, v);
  const inhalt = b64(new TextEncoder().encode(JSON.stringify(neu, null, 2) + '\n'));
  const r = await fetch(`https://api.github.com/repos/${owner}/${repo}/contents/${DATEI}`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${v.token}`, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: `Anmeldung gespeichert (${normal(name).slice(0, 1)}…)`, content: inhalt, sha, branch: 'main' }),
  });
  if (r.status === 403 || r.status === 404)
    throw new Error(`Der GitHub-Schlüssel darf noch nicht ins Repository „${repo}“ schreiben. Bitte beim Schlüssel unter „Repository access“ zusätzlich „${repo}“ auswählen (siehe Anleitung) und nochmal versuchen.`);
  if (!r.ok) throw new Error(`Anmeldung konnte nicht gespeichert werden (GitHub ${r.status}).`);
}
