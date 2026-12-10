/**
 * "Passwort pro Gerät": Der GitHub-Token wird mit dem Passwort verschlüsselt (AES-GCM,
 * Schlüssel per PBKDF2-SHA256 mit 310.000 Runden) und nur verschlüsselt im Browser gespeichert.
 */
import type { Verbindung } from './github';

const SCHLUESSEL = 'rechnungen.geraet';

export interface GeraetDaten {
  owner: string;
  repo: string;
  branch: string;
  person: string; // wer benutzt dieses Gerät
  salz: string;
  iv: string;
  geheim: string; // verschlüsselter Token
}

const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function schluessel(passwort: string, salz: Uint8Array): Promise<CryptoKey> {
  const basis = await crypto.subtle.importKey('raw', new TextEncoder().encode(passwort), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: salz as BufferSource, iterations: 310_000, hash: 'SHA-256' },
    basis,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export function geraetEingerichtet(): GeraetDaten | null {
  try {
    const roh = localStorage.getItem(SCHLUESSEL);
    return roh ? JSON.parse(roh) : null;
  } catch {
    return null;
  }
}

export async function einrichten(v: Verbindung, passwort: string, person: string): Promise<void> {
  const salz = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const k = await schluessel(passwort, salz);
  const geheim = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, new TextEncoder().encode(v.token)));
  const d: GeraetDaten = { owner: v.owner, repo: v.repo, branch: v.branch, person, salz: b64(salz), iv: b64(iv), geheim: b64(geheim) };
  localStorage.setItem(SCHLUESSEL, JSON.stringify(d));
}

export async function entsperren(passwort: string): Promise<{ v: Verbindung; person: string }> {
  const d = geraetEingerichtet();
  if (!d) throw new Error('Dieses Gerät ist noch nicht eingerichtet.');
  try {
    const k = await schluessel(passwort, unb64(d.salz));
    const klar = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(d.iv) as BufferSource }, k, unb64(d.geheim) as BufferSource);
    return { v: { token: new TextDecoder().decode(klar), owner: d.owner, repo: d.repo, branch: d.branch }, person: d.person };
  } catch {
    throw new Error('Das Passwort ist falsch.');
  }
}

export function geraetZuruecksetzen() {
  localStorage.removeItem(SCHLUESSEL);
}
