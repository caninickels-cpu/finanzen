/**
 * Schneller App-Start: alles Nötige in einer Anfrage (/api/start) und
 * ein Schnappschuss des letzten Stands auf dem Gerät, damit die App sofort etwas zeigt.
 */
import type { ServerIch } from './server';

export interface StartAntwort {
  ich: ServerIch;
  daten: { owner: string; repo: string; branch: string };
  kopf: string;
  baum: string;
  dateien: [string, string][];
  inhalte: Record<string, string>;
  privat: any;
}

export class NichtAngemeldet extends Error {}

export async function startHolen(): Promise<StartAntwort> {
  let letzter: unknown;
  for (const warte of [0, 800, 2500]) {
    if (warte) await new Promise((r) => setTimeout(r, warte));
    try {
      const r = await fetch('./api/start', { credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout?.(20000) });
      if (r.status === 401) throw new NichtAngemeldet();
      const j = await r.json().catch(() => ({}));
      if (r.ok) return j;
      letzter = new Error(j.fehler || `Fehler ${r.status}`);
      if (r.status < 500 && r.status !== 429) break;
    } catch (e) {
      if (e instanceof NichtAngemeldet) throw e;
      letzter = (e as Error)?.name === 'TimeoutError' ? new Error('Der Server antwortet gerade nicht.') : e;
    }
  }
  throw letzter;
}

const SCHNAPPSCHUSS = 'finanzen.stand';
export interface Schnappschuss { ich: ServerIch; daten: StartAntwort['daten']; haushalt: any; firmen: any[]; privat: any; zeit: string }
export function schnappschussLesen(): Schnappschuss | null {
  try { return JSON.parse(localStorage.getItem(SCHNAPPSCHUSS) ?? 'null'); } catch { return null; }
}
export function schnappschussSchreiben(s: Schnappschuss) {
  try { localStorage.setItem(SCHNAPPSCHUSS, JSON.stringify(s)); } catch { /* voll – egal */ }
}
export function schnappschussLoeschen() {
  try { localStorage.removeItem(SCHNAPPSCHUSS); } catch { /* egal */ }
}
