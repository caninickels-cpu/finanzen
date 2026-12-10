/**
 * "Angemeldet bleiben": Die Verbindung wird mit einem zufälligen, nicht exportierbaren Geräteschlüssel
 * (AES-GCM, in IndexedDB) verschlüsselt im Browser abgelegt – 30 Tage gültig, "Abmelden" löscht sie.
 */
import type { Verbindung } from './github';

const KEY = 'finanzen.sitzung';
const TAGE = 30;

function db(): Promise<IDBDatabase> {
  return new Promise((ok, err) => {
    const r = indexedDB.open('finanzen', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('schluessel');
    r.onsuccess = () => ok(r.result);
    r.onerror = () => err(r.error);
  });
}
async function idb<T>(modus: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  const d = await db();
  return new Promise((ok, err) => {
    const req = fn(d.transaction('schluessel', modus).objectStore('schluessel'));
    req.onsuccess = () => ok(req.result as T);
    req.onerror = () => err(req.error);
  });
}

const b64 = (b: Uint8Array) => { let s = ''; for (const x of b) s += String.fromCharCode(x); return btoa(s); };
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export function sitzungVorhanden(): boolean {
  return !!localStorage.getItem(KEY);
}

export async function sitzungMerken(v: Verbindung, person: string): Promise<void> {
  try {
    const k = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    await idb('readwrite', (s) => s.put(k, 'sitzung'));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const geheim = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, new TextEncoder().encode(JSON.stringify(v))));
    localStorage.setItem(KEY, JSON.stringify({ iv: b64(iv), geheim: b64(geheim), person, bis: Date.now() + TAGE * 86400000 }));
  } catch { /* privates Fenster o. Ä.: dann eben ohne */ }
}

export async function sitzungLaden(): Promise<{ v: Verbindung; person: string } | null> {
  try {
    const d = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (!d) return null;
    if (d.bis < Date.now()) { await sitzungVergessen(); return null; }
    const k = await idb<CryptoKey | undefined>('readonly', (s) => s.get('sitzung'));
    if (!k) { localStorage.removeItem(KEY); return null; }
    const klar = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(d.iv) as BufferSource }, k, unb64(d.geheim) as BufferSource);
    // Bei jeder Nutzung um 30 Tage verlängern
    localStorage.setItem(KEY, JSON.stringify({ ...d, bis: Date.now() + TAGE * 86400000 }));
    return { v: JSON.parse(new TextDecoder().decode(klar)), person: d.person ?? '' };
  } catch {
    localStorage.removeItem(KEY);
    return null;
  }
}

export async function sitzungVergessen(): Promise<void> {
  localStorage.removeItem(KEY);
  try { await idb('readwrite', (s) => s.delete('sitzung')); } catch { /* egal */ }
}
