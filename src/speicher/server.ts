/** Server-Betrieb (Netlify, bis zum Umzug Vercel): Anmeldung mit E-Mail/Benutzername + Passwort, der GitHub-Zugang bleibt auf dem Server. */
export interface ServerIch { name: string; email: string; rolle: 'admin' | 'betrachter' }
export interface ServerStatus { server: true; eingerichtet: boolean; umgezogen?: string | null; ich: ServerIch | null; daten: { owner: string; repo: string; branch: string } | null }

export const NEUE_ADRESSE = 'https://cd-finanzen.vercel.app';
/** Ziel des Umzugs (kostenloser Netlify-Tarif erlaubt die geschäftliche Nutzung) */
export const NETLIFY_ADRESSE = 'https://cd-finanzen.netlify.app';
export const aufVercel = () => location.hostname.endsWith('.vercel.app') || localStorage.getItem('finanzen.umzugtest') === '1';

export async function serverStatus(basis = '.'): Promise<ServerStatus | null> {
  try {
    const r = await fetch(`${basis}/api/konto?aktion=status`, { cache: 'no-store', credentials: basis === '.' ? 'same-origin' : 'omit' });
    if (!r.ok) return null;
    const j = await r.json();
    return j?.server ? j : null;
  } catch { return null; }
}

export async function konto<T = any>(aktion: string, daten?: unknown, basis = '.'): Promise<T> {
  const abrufen = () => fetch(`${basis}/api/konto?aktion=${aktion}`, {
    method: daten === undefined ? 'GET' : 'POST',
    headers: daten === undefined ? {} : { 'Content-Type': 'application/json' },
    body: daten === undefined ? undefined : JSON.stringify(daten),
    credentials: basis === '.' ? 'same-origin' : 'omit',
    cache: 'no-store',
  });
  // Nur Abfragen (GET) bei kurzen Server-Aussetzern wiederholen
  let r = await abrufen();
  for (const warte of daten === undefined ? [400, 1200] : []) {
    if (r.status < 500) break;
    await new Promise((x) => setTimeout(x, warte));
    r = await abrufen();
  }
  let j: any = {};
  try { j = await r.json(); } catch { /* leer */ }
  if (!r.ok) throw new Error(j.fehler || `Fehler ${r.status}`);
  return j as T;
}
