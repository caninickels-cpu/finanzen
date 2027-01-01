/**
 * Demo-Speicher im Browser (localStorage) – zum Ausprobieren ohne GitHub-Token.
 * Bildet dieselben Git-Eigenschaften nach: Commits, Konflikterkennung, Historie.
 */
import { KonfliktFehler, type Speicher, type Verbindung } from './github';

interface Stand { kopf: string; commits: Record<string, { baum: Record<string, string>; parent?: string; nachricht: string; datum: string }>; blobs: Record<string, string> }

const SCHLUESSEL = 'rechnungen.demo';

function b64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
function vonB64(s: string): Uint8Array {
  const r = atob(s);
  const out = new Uint8Array(r.length);
  for (let i = 0; i < r.length; i++) out[i] = r.charCodeAt(i);
  return out;
}
async function hash(s: string): Promise<string> {
  const h = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(s));
  return [...new Uint8Array(h)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

export class DemoSpeicher implements Speicher {
  v: Verbindung = { token: 'demo', owner: 'demo', repo: 'demo-daten (nur in diesem Browser)', branch: 'main' };
  private stand: Stand;

  constructor() {
    const roh = localStorage.getItem(SCHLUESSEL);
    this.stand = roh ? JSON.parse(roh) : { kopf: 'start', commits: { start: { baum: {}, nachricht: 'Start', datum: new Date().toISOString() } }, blobs: {} };
  }
  private sichern() {
    try {
      localStorage.setItem(SCHLUESSEL, JSON.stringify(this.stand));
    } catch {
      throw new Error('Der Demo-Speicher im Browser ist voll. Bitte „Demo zurücksetzen“ oder mit GitHub verbinden.');
    }
  }
  static zuruecksetzen() {
    localStorage.removeItem(SCHLUESSEL);
  }
  async pruefen() { return { privat: true, schreiben: true, login: 'demo' }; }
  async kopf() { return this.stand.kopf; }
  async alleDateien(sha?: string) {
    const s = sha ?? this.stand.kopf;
    return { sha: s, dateien: new Map(Object.entries(this.stand.commits[s].baum)) };
  }
  async blobBytes(sha: string) { return vonB64(this.stand.blobs[sha]); }
  async blobText(sha: string) { return new TextDecoder().decode(await this.blobBytes(sha)); }
  async commit(basis: string, nachricht: string, dateien: { pfad: string; inhalt: string | Uint8Array }[], loeschen: string[] = [], _baum?: string) {
    if (basis !== this.stand.kopf) throw new KonfliktFehler();
    const baum = { ...this.stand.commits[basis].baum };
    for (const d of dateien) {
      const inhalt = b64(typeof d.inhalt === 'string' ? new TextEncoder().encode(d.inhalt) : d.inhalt);
      const sha = await hash(inhalt);
      this.stand.blobs[sha] = inhalt;
      baum[d.pfad] = sha;
    }
    for (const p of loeschen) delete baum[p];
    const datum = new Date().toISOString();
    const sha = await hash(basis + nachricht + datum + Math.random());
    this.stand.commits[sha] = { baum, parent: basis, nachricht, datum };
    this.stand.kopf = sha;
    this.sichern();
    return sha;
  }
  async verlauf(pfad: string, anzahl = 100) {
    const out: { sha: string; datum: string; autor: string; nachricht: string }[] = [];
    let s: string | undefined = this.stand.kopf;
    while (s && out.length < anzahl) {
      const c: Stand['commits'][string] = this.stand.commits[s];
      const vorher = c.parent ? this.stand.commits[c.parent].baum : {};
      const betroffen = Object.keys({ ...vorher, ...c.baum }).some((p) => p.startsWith(pfad) && vorher[p] !== c.baum[p]);
      if (betroffen) out.push({ sha: s, datum: c.datum, autor: 'demo', nachricht: c.nachricht });
      s = c.parent;
    }
    return out;
  }
  async pruefStatus() { return 'unbekannt' as const; }
}
