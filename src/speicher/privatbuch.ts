/**
 * Private Finanzbücher: liegen getrennt pro Login auf dem Server (/api/privat) –
 * jede Person bekommt nur ihr eigenes zu sehen. Im Demo-Modus im Browser.
 */
import { LEERES_BUCH, type PrivatBuch } from '../kern/privat';

export interface PrivatStand { buch: PrivatBuch; version: number; personId: string; personName: string }

const DEMO = 'finanzen.demo.privat';

export async function privatLaden(demo: boolean, name: string): Promise<PrivatStand> {
  if (demo) {
    try { const s = JSON.parse(localStorage.getItem(DEMO) ?? 'null'); if (s) return s; } catch { /* neu */ }
    return { buch: { ...LEERES_BUCH }, version: 1, personId: 'demo', personName: name || 'Demo' };
  }
  let r: Response | undefined;
  for (const warte of [0, 500, 1500]) {
    if (warte) await new Promise((x) => setTimeout(x, warte));
    r = await fetch('./api/privat', { credentials: 'same-origin', cache: 'no-store' }).catch(() => undefined);
    if (r && r.status < 500) break;
  }
  if (!r) throw new Error('Keine Verbindung zum Server.');
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.fehler || `Fehler ${r.status}`);
  return { ...j, buch: { ...LEERES_BUCH, ...j.buch } };
}

export async function privatSpeichern(demo: boolean, stand: PrivatStand, buch: PrivatBuch): Promise<number> {
  if (demo) {
    const neu = { ...stand, buch, version: stand.version + 1 };
    localStorage.setItem(DEMO, JSON.stringify(neu));
    return neu.version;
  }
  const r = await fetch('./api/privat', {
    method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ buch, version: stand.version }),
  });
  const j = await r.json().catch(() => ({}));
  if (r.status === 409) { const e = new Error(j.fehler); (e as Error & { konflikt?: boolean }).konflikt = true; throw e; }
  if (!r.ok) throw new Error(j.fehler || `Fehler ${r.status}`);
  return j.version;
}

export const DEMO_PRIVAT = DEMO;
