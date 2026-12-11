/** PIN-Sperre für einen Personen-Bereich (Sichtschutz – die Daten selbst bleiben unverschlüsselt). */
export interface Sperre { salz: string; hash: string; runden: number; von?: string }

const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const ausB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function ableiten(pin: string, salz: Uint8Array, runden: number): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: salz as BufferSource, iterations: runden }, key, 256);
  return b64(new Uint8Array(bits));
}

export async function sperreErzeugen(pin: string, von?: string, runden = 150_000): Promise<Sperre> {
  const salz = crypto.getRandomValues(new Uint8Array(16));
  return { salz: b64(salz), hash: await ableiten(pin, salz, runden), runden, von };
}

export async function pinPruefen(pin: string, s: Sperre): Promise<boolean> {
  return (await ableiten(pin, ausB64(s.salz), s.runden)) === s.hash;
}

// Entsperrt bleibt ein Bereich, solange man darin arbeitet – nach 15 Minuten außerhalb wird er wieder gesperrt.
const DAUER = 15 * 60 * 1000;
const schluessel = (id: string) => `entsperrt.${id}`;
export function istEntsperrt(id: string): boolean {
  try { return Date.now() - Number(sessionStorage.getItem(schluessel(id)) ?? 0) < DAUER; } catch { return false; }
}
export function entsperren(id: string): void { try { sessionStorage.setItem(schluessel(id), String(Date.now())); } catch { /* egal */ } }
export function sperren(id: string): void { try { sessionStorage.removeItem(schluessel(id)); } catch { /* egal */ } }
