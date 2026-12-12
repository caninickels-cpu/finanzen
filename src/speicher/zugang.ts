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
export interface ZugangDatei {
  version: 1;
  benutzer: Record<string, Eintrag>;
  /** Wiederherstellungscodes: derselbe Schlüssel, aber mit dem Code statt dem Passwort verschlüsselt */
  codes?: Record<string, Eintrag>;
  /** Für „Passwort vergessen per E-Mail“: dieselbe Kopie, verschlüsselt mit einem Geheimnis, das nur das Mail-Skript kennt */
  mail?: Record<string, Eintrag>;
  /** Adresse des E-Mail-Skripts (Google Apps Script, öffentlich) */
  mailDienst?: string;
}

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

async function zugangSchreiben(neu: ZugangDatei, sha: string | undefined, v: Verbindung, nachricht: string): Promise<void> {
  const { owner, repo } = appRepo();
  const inhalt = b64(new TextEncoder().encode(JSON.stringify(neu, null, 2) + '\n'));
  const r = await fetch(`https://api.github.com/repos/${owner}/${repo}/contents/${DATEI}`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${v.token}`, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: nachricht, content: inhalt, sha, branch: 'main' }),
  });
  if (r.status === 403 || r.status === 404)
    throw new Error(`Der GitHub-Schlüssel darf noch nicht ins Repository „${repo}“ schreiben. Bitte beim Schlüssel unter „Repository access“ zusätzlich „${repo}“ auswählen (siehe Anleitung) und nochmal versuchen.`);
  if (!r.ok) throw new Error(`Anmeldung konnte nicht gespeichert werden (GitHub ${r.status}).`);
}

/** Gibt es diesen Benutzernamen schon? */
export async function benutzerVorhanden(name: string): Promise<boolean> {
  const { datei } = await zugangLaden();
  return !!datei?.benutzer[await namensSchluessel(name)];
}

/** Anzahl eingerichteter Benutzer (Namen sind nur als Prüfsumme gespeichert) */
export async function benutzerAnzahl(): Promise<number> {
  const { datei } = await zugangLaden();
  return datei ? Object.keys(datei.benutzer).length : 0;
}

/** Benutzer anlegen oder Passwort ändern – schreibt zugang.json mit dem Token ins App-Repository. */
export async function benutzerSpeichern(name: string, passwort: string, v: Verbindung, email?: string): Promise<void> {
  if (!normal(name)) throw new Error('Bitte einen Benutzernamen eingeben.');
  if (passwort.length < MIN_LAENGE) throw new Error(`Das Passwort braucht mindestens ${MIN_LAENGE} Zeichen.`);
  const { datei, sha } = await zugangLaden();
  const neu: ZugangDatei = datei ?? { version: 1, benutzer: {} };
  neu.benutzer[await namensSchluessel(name)] = await verschluesseln(name, passwort, v);
  if (email && normal(email)) neu.benutzer[await namensSchluessel(email)] = await verschluesseln(email, passwort, { ...v, person: name.trim() } as Verbindung);
  await zugangSchreiben(neu, sha, v, `Anmeldung gespeichert (${normal(name).slice(0, 1)}…)`);
}

/** Link, der bei GitHub einen passenden Schlüssel vorausfüllt (Name, Ablauf, Inhalte lesen & schreiben) */
export const SCHLUESSEL_LINK = 'https://github.com/settings/personal-access-tokens/new?name=C%26D+Finanzen&description=Anmeldung+f%C3%BCr+die+App+C%26D+Finanzen&target_name=caninickels-cpu&expires_in=none&contents=write';

/** Ist für diese Verbindung schon irgendeine Anmeldung eingerichtet? */
export async function irgendeinBenutzer(): Promise<boolean> {
  const { datei } = await zugangLaden();
  return !!datei && Object.keys(datei.benutzer).length > 0;
}

/**
 * Registrieren: eigener Benutzername + E-Mail + Passwort. Anmelden geht danach mit Benutzername ODER E-Mail.
 * `ueberschreiben`: mit Einladungscode darf ein vorhandener Zugang neu gesetzt werden (= Passwort vergessen).
 */
export async function registrieren(email: string, name: string, passwort: string, v: Verbindung, ueberschreiben = false): Promise<void> {
  if (!normal(name)) throw new Error('Bitte einen Benutzernamen eingeben.');
  if (normal(name).includes('@')) throw new Error('Der Benutzername darf kein @ enthalten.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) throw new Error('Bitte eine gültige E-Mail-Adresse eingeben.');
  if (passwort.length < MIN_LAENGE) throw new Error(`Das Passwort braucht mindestens ${MIN_LAENGE} Zeichen.`);
  const { datei, sha } = await zugangLaden();
  const neu: ZugangDatei = datei ?? { version: 1, benutzer: {} };
  const kn = await namensSchluessel(name), ke = await namensSchluessel(email);
  if (!ueberschreiben && neu.benutzer[kn]) throw new Error(`Den Benutzernamen „${name.trim()}“ gibt es schon. Bitte einen anderen wählen.`);
  if (!ueberschreiben && neu.benutzer[ke]) throw new Error('Mit dieser E-Mail-Adresse ist schon jemand registriert.');
  const mitName = { ...v, person: name.trim() } as Verbindung;
  neu.benutzer[kn] = await verschluesseln(name, passwort, mitName);
  neu.benutzer[ke] = await verschluesseln(email, passwort, mitName);
  await zugangSchreiben(neu, sha, v, 'Registrierung');
}

// ------------------------------------------------ Einladungscode ----
const EINLADUNG = '#einladung';

/** Kurzer Code wie „K7QF-M9XR-4HWP“ (60 Bit Zufall) */
export function einladungscodeErzeugen(): string {
  const z = crypto.getRandomValues(new Uint8Array(12));
  return [...z].map((x) => CODE_ZEICHEN[x % 32]).join('').match(/.{4}/g)!.join('-');
}

export async function einladungAktiv(): Promise<boolean> {
  const { datei } = await zugangLaden();
  return !!datei?.codes?.[await namensSchluessel(EINLADUNG)];
}

export async function einladungSetzen(code: string | null, v: Verbindung): Promise<void> {
  const { datei, sha } = await zugangLaden();
  if (!datei) throw new Error('Bitte zuerst dein eigenes Login für alle Geräte einrichten.');
  const k = await namensSchluessel(EINLADUNG);
  datei.codes = { ...(datei.codes ?? {}) };
  if (code) datei.codes[k] = await verschluesseln(EINLADUNG, codeNormal(code), v); else delete datei.codes[k];
  await zugangSchreiben(datei, sha, v, code ? 'Einladungscode erstellt' : 'Einladungscode gelöscht');
}

export async function einladungEinloesen(code: string): Promise<Verbindung> {
  const { datei } = await zugangLaden();
  const e = datei?.codes?.[await namensSchluessel(EINLADUNG)];
  if (!e) throw new Error('Es gibt gerade keinen gültigen Einladungscode. Bitte in der App unter Einstellungen → „Person einladen“ einen erstellen lassen.');
  try { return await entschluesseln(EINLADUNG, codeNormal(code), e); } catch { throw new Error('Der Einladungscode stimmt nicht.'); }
}

// ------------------------------------------------ Wiederherstellung ----
// Jeder Benutzer kann sich selbst einen Wiederherstellungscode erzeugen. Damit setzt er ein vergessenes
// Passwort ohne fremde Hilfe neu – ohne E-Mail, ohne Admin.
const CODE_ZEICHEN = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // ohne 0/O/1/I
const codeNormal = (c: string) => c.toUpperCase().replace(/[^A-Z0-9]/g, '');
const codeName = (name: string) => `${normal(name)}#wiederherstellung`;

/** Neuer Code wie „K7QF2-M9XRT-4HWPA-3NDZE“ (100 Bit Zufall) */
export function codeErzeugen(): string {
  const z = crypto.getRandomValues(new Uint8Array(20));
  const s = [...z].map((x) => CODE_ZEICHEN[x % 32]).join('');
  return s.match(/.{5}/g)!.join('-');
}

export async function hatCode(name: string): Promise<boolean> {
  const { datei } = await zugangLaden();
  return !!datei?.codes?.[await namensSchluessel(codeName(name))];
}

/** Code für den angemeldeten Benutzer speichern (ersetzt einen früheren Code). */
export async function codeSpeichern(name: string, code: string, v: Verbindung): Promise<void> {
  const { datei, sha } = await zugangLaden();
  if (!datei?.benutzer[await namensSchluessel(name)]) throw new Error(`Für „${name.trim()}“ ist noch keine Anmeldung für alle Geräte eingerichtet. Bitte zuerst oben einrichten.`);
  datei.codes = { ...(datei.codes ?? {}), [await namensSchluessel(codeName(name))]: await verschluesseln(codeName(name), codeNormal(code), v) };
  await zugangSchreiben(datei, sha, v, 'Wiederherstellungscode gespeichert');
}

/** Passwort vergessen: mit dem Code ein neues Passwort setzen. Gibt die Verbindung zurück (= gleich angemeldet). */
export async function mitCodeNeuesPasswort(name: string, code: string, neuesPasswort: string): Promise<Verbindung> {
  if (neuesPasswort.length < MIN_LAENGE) throw new Error(`Das neue Passwort braucht mindestens ${MIN_LAENGE} Zeichen.`);
  const { datei } = await zugangLaden();
  const e = datei?.codes?.[await namensSchluessel(codeName(name))];
  if (!e || !datei?.benutzer[await namensSchluessel(name)]) throw new Error('Benutzername oder Notfall-Code ist falsch.');
  let v: Verbindung;
  try { v = await entschluesseln(codeName(name), codeNormal(code), e); } catch { throw new Error('Benutzername oder Notfall-Code ist falsch.'); }
  await benutzerSpeichern(name, neuesPasswort, v);
  return v;
}

// ------------------------------------------------ Zurücksetzen per E-Mail ----
const mailName = (name: string) => `${normal(name)}#mail`;

export async function mailDienstLesen(): Promise<string | undefined> {
  return (await zugangLaden()).datei?.mailDienst;
}

export async function mailDienstSetzen(url: string, v: Verbindung): Promise<void> {
  const { datei, sha } = await zugangLaden();
  const neu: ZugangDatei = datei ?? { version: 1, benutzer: {} };
  neu.mailDienst = url;
  await zugangSchreiben(neu, sha, v, 'E-Mail-Dienst eingerichtet');
}

export async function geheimnisEintragen(name: string, geheimnis: string, v: Verbindung): Promise<void> {
  const { datei, sha } = await zugangLaden();
  if (!datei?.benutzer[await namensSchluessel(name)]) throw new Error(`Für „${name.trim()}“ ist noch keine Anmeldung für alle Geräte eingerichtet.`);
  datei.mail = { ...(datei.mail ?? {}), [await namensSchluessel(mailName(name))]: await verschluesseln(mailName(name), geheimnis, v) };
  await zugangSchreiben(datei, sha, v, 'E-Mail-Zurücksetzen hinterlegt');
}

export async function mitGeheimnisNeuesPasswort(name: string, geheimnis: string, neuesPasswort: string): Promise<Verbindung> {
  if (neuesPasswort.length < MIN_LAENGE) throw new Error(`Das neue Passwort braucht mindestens ${MIN_LAENGE} Zeichen.`);
  const { datei } = await zugangLaden();
  const e = datei?.mail?.[await namensSchluessel(mailName(name))];
  if (!e) throw new Error('Dieser Link ist nicht mehr gültig. Bitte auf der Anmeldeseite neu anfordern.');
  let v: Verbindung;
  try { v = await entschluesseln(mailName(name), geheimnis, e); } catch { throw new Error('Dieser Link ist nicht mehr gültig. Bitte auf der Anmeldeseite neu anfordern.'); }
  await benutzerSpeichern(name, neuesPasswort, v);
  return v;
}

/** Benutzer entfernen (nicht den gerade angemeldeten). */
export async function benutzerEntfernen(name: string, v: Verbindung, email?: string): Promise<void> {
  const { datei, sha } = await zugangLaden();
  const k = await namensSchluessel(name);
  if (!datei?.benutzer[k]) throw new Error(`Einen Benutzer „${name.trim()}“ gibt es nicht.`);
  const ke = email ? await namensSchluessel(email) : '';
  if (Object.keys(datei.benutzer).filter((x) => x !== k && x !== ke).length === 0) throw new Error('Der letzte Benutzer kann nicht entfernt werden.');
  delete datei.benutzer[k];
  if (ke) delete datei.benutzer[ke];
  if (datei.codes) delete datei.codes[await namensSchluessel(codeName(name))];
  if (datei.mail) delete datei.mail[await namensSchluessel(mailName(name))];
  await zugangSchreiben(datei, sha, v, 'Anmeldung entfernt');
}
