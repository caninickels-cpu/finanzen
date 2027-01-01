/**
 * Zugriff auf das private Daten-Repository über die GitHub-API.
 * Schreibvorgänge laufen als EIN Commit (Git Data API). Hat sich das Repository
 * zwischenzeitlich geändert, schlägt der Commit fehl (Konflikt) statt etwas zu überschreiben.
 */

export interface Verbindung {
  token: string;
  owner: string;
  repo: string;
  branch: string;
  /** Rolle des angemeldeten Benutzers – fehlt bei älteren Zugängen (= Admin) */
  rolle?: 'admin' | 'betrachter';
}

export class KonfliktFehler extends Error {
  constructor() {
    super('Die Daten wurden zwischenzeitlich geändert (z. B. auf einem anderen Gerät).');
  }
}

export class GitHubFehler extends Error {
  constructor(public status: number, text: string) {
    super(text);
  }
}

const API = 'https://api.github.com';

function b64ausBytes(bytes: Uint8Array): string {
  let s = '';
  const block = 0x8000;
  for (let i = 0; i < bytes.length; i += block) s += String.fromCharCode(...bytes.subarray(i, i + block));
  return btoa(s);
}

function bytesAusB64(b64: string): Uint8Array {
  const s = atob(b64.replace(/\s/g, ''));
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

export interface Speicher {
  v: Verbindung;
  pruefen(): Promise<{ privat: boolean; schreiben: boolean; login: string; ablauf?: string }>;
  kopf(): Promise<string>;
  alleDateien(commitSha?: string): Promise<{ sha: string; dateien: Map<string, string>; baum?: string }>;
  /** Inhalt eines (selbst geschriebenen) Blobs vormerken, damit er nicht neu geladen werden muss */
  blobMerken?(sha: string, bytes: Uint8Array): void;
  blobBytes(blobSha: string): Promise<Uint8Array>;
  blobText(blobSha: string): Promise<string>;
  commit(basisSha: string, nachricht: string, dateien: { pfad: string; inhalt: string | Uint8Array }[], loeschen?: string[], basisBaum?: string): Promise<string>;
  verlauf(pfad: string, anzahl?: number): Promise<{ sha: string; datum: string; autor: string; nachricht: string }[]>;
  pruefStatus(commitSha: string): Promise<'ok' | 'fehler' | 'laeuft' | 'unbekannt'>;
}

/** Platzhalter: Im Server-Betrieb kennt der Browser keinen Schlüssel – der Server leitet weiter. */
export const SERVER_TOKEN = 'server';

export class GitHubSpeicher implements Speicher {
  constructor(public v: Verbindung) {}

  private async api<T = any>(pfad: string, init: RequestInit = {}, roh = false): Promise<T> {
    const server = this.v.token === SERVER_TOKEN;
    // Lesen darf bei kurzen Server-Aussetzern automatisch wiederholt werden (Schreiben nicht – das bleibt genau einmal)
    const lesen = !init.method || init.method === 'GET';
    const abrufen = () => fetch(server ? `./api/gh?pfad=${encodeURIComponent(pfad)}` : `${API}${pfad}`, {
      // Nie endlos warten: nach 25 s abbrechen (Lesen wird dann wiederholt)
      signal: AbortSignal.timeout?.(25000),
      ...init,
      cache: 'no-store',
      credentials: server ? 'same-origin' : undefined,
      headers: {
        ...(server ? {} : { Authorization: `Bearer ${this.v.token}` }),
        Accept: roh ? 'application/vnd.github.raw+json' : 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        ...(init.headers ?? {}),
      },
    });
    let res: Response | undefined;
    for (const warte of lesen ? [0, 400, 1200, 3000] : [0]) {
      if (warte) await new Promise((r) => setTimeout(r, warte));
      try { res = await abrufen(); } catch (e) {
        if (warte === 3000 || !lesen) throw new GitHubFehler(0, (e as Error)?.name === 'TimeoutError' ? 'Der Server antwortet gerade nicht. Bitte gleich noch einmal versuchen.' : 'Keine Verbindung zum Server.');
        continue;
      }
      if (!lesen || (res.status < 500 && res.status !== 429)) break;
    }
    if (!res) throw new GitHubFehler(0, 'Keine Verbindung zum Server. Bitte gleich noch einmal versuchen.');
    const ab = res.headers.get('github-authentication-token-expiration');
    if (ab) this.ablauf = ab;
    if (!res.ok) {
      let text = res.statusText;
      try {
        const j = await res.json();
        text = j.message ?? j.fehler ?? text;
      } catch {
        /* leer */
      }
      if (server) {
        if (res.status === 401) { location.reload(); text = 'Bitte neu anmelden.'; }
        throw new GitHubFehler(res.status, text);
      }
      if (res.status === 401) text = 'Der Zugangsschlüssel (Token) ist ungültig oder abgelaufen.';
      if (res.status === 404 && pfad.endsWith(`/repos/${this.v.owner}/${this.v.repo}`))
        text = 'Repository nicht gefunden oder der Token hat keinen Zugriff darauf.';
      throw new GitHubFehler(res.status, text);
    }
    if (roh) return (await res.arrayBuffer()) as any;
    return res.status === 204 ? (undefined as any) : await res.json();
  }

  private get basis() {
    return `/repos/${encodeURIComponent(this.v.owner)}/${encodeURIComponent(this.v.repo)}`;
  }

  /** Prüft Token + Repository + Schreibrecht. */
  async pruefen(): Promise<{ privat: boolean; schreiben: boolean; login: string; ablauf?: string }> {
    const [repo, user] = await Promise.all([this.api(this.basis), this.api('/user')]);
    return { privat: !!repo.private, schreiben: !!repo.permissions?.push, login: user.login, ablauf: this.ablauf };
  }

  /** Ablaufdatum des Schlüssels (GitHub schickt es bei jeder Antwort mit, falls er abläuft) */
  ablauf?: string;

  async kopf(): Promise<string> {
    const ref = await this.api(`${this.basis}/git/ref/heads/${encodeURIComponent(this.v.branch)}`);
    return ref.object.sha;
  }

  /** Alle Dateipfade (rekursiv) – eine Anfrage. */
  async alleDateien(commitSha?: string): Promise<{ sha: string; dateien: Map<string, string>; baum: string }> {
    const sha = commitSha ?? (await this.kopf());
    const commit = await this.api(`${this.basis}/git/commits/${sha}`);
    const baum = await this.api(`${this.basis}/git/trees/${commit.tree.sha}?recursive=1`);
    const dateien = new Map<string, string>();
    for (const e of baum.tree) if (e.type === 'blob') dateien.set(e.path, e.sha);
    return { sha, dateien, baum: commit.tree.sha };
  }

  blobMerken(sha: string, bytes: Uint8Array) { this.blobCache.set(sha, Promise.resolve(bytes)); }

  /** Blobs sind über ihre Prüfsumme unveränderlich – einmal geladen, nie wieder holen. */
  private blobCache = new Map<string, Promise<Uint8Array>>();

  async blobBytes(blobSha: string): Promise<Uint8Array> {
    let p = this.blobCache.get(blobSha);
    if (!p) {
      p = this.api(`${this.basis}/git/blobs/${blobSha}`).then((b) => bytesAusB64(b.content));
      p.catch(() => this.blobCache.delete(blobSha));
      this.blobCache.set(blobSha, p);
    }
    return p;
  }

  async blobText(blobSha: string): Promise<string> {
    return new TextDecoder().decode(await this.blobBytes(blobSha));
  }

  /**
   * Schreibt mehrere Dateien als einen Commit auf Basis von `basisSha`.
   * Wirft KonfliktFehler, wenn der Branch inzwischen weitergezogen ist.
   */
  async commit(
    basisSha: string,
    nachricht: string,
    dateien: { pfad: string; inhalt: string | Uint8Array }[],
    loeschen: string[] = [],
    basisBaum?: string,
  ): Promise<string> {
    const baumSha = basisBaum ?? (await this.api(`${this.basis}/git/commits/${basisSha}`)).tree.sha;
    const eintraege: any[] = [];
    for (const d of dateien) {
      // Text direkt in den Baum schreiben (spart eine Anfrage pro Datei)
      if (typeof d.inhalt === 'string') { eintraege.push({ path: d.pfad, mode: '100644', type: 'blob', content: d.inhalt }); continue; }
      const bytes = typeof d.inhalt === 'string' ? new TextEncoder().encode(d.inhalt) : d.inhalt;
      const blob = await this.api(`${this.basis}/git/blobs`, {
        method: 'POST',
        body: JSON.stringify({ content: b64ausBytes(bytes), encoding: 'base64' }),
      });
      eintraege.push({ path: d.pfad, mode: '100644', type: 'blob', sha: blob.sha });
    }
    for (const p of loeschen) eintraege.push({ path: p, mode: '100644', type: 'blob', sha: null });
    const baum = await this.api(`${this.basis}/git/trees`, {
      method: 'POST',
      body: JSON.stringify({ base_tree: baumSha, tree: eintraege }),
    });
    const neu = await this.api(`${this.basis}/git/commits`, {
      method: 'POST',
      body: JSON.stringify({ message: nachricht, tree: baum.sha, parents: [basisSha] }),
    });
    try {
      await this.api(`${this.basis}/git/refs/heads/${encodeURIComponent(this.v.branch)}`, {
        method: 'PATCH',
        body: JSON.stringify({ sha: neu.sha, force: false }),
      });
    } catch (e) {
      if (e instanceof GitHubFehler && (e.status === 422 || e.status === 409)) throw new KonfliktFehler();
      throw e;
    }
    return neu.sha;
  }

  /** Commits, die eine Datei/einen Ordner betreffen (für das Änderungsprotokoll). */
  async verlauf(pfad: string, anzahl = 100): Promise<{ sha: string; datum: string; autor: string; nachricht: string }[]> {
    const liste = await this.api(`${this.basis}/commits?path=${encodeURIComponent(pfad)}&per_page=${anzahl}&sha=${encodeURIComponent(this.v.branch)}`);
    return liste.map((c: any) => ({
      sha: c.sha,
      datum: c.commit.author?.date ?? c.commit.committer?.date,
      autor: c.commit.author?.name ?? c.author?.login ?? '',
      nachricht: String(c.commit.message).split('\n')[0],
    }));
  }

  /** Ergebnis der automatischen E-Rechnungs-Prüfung (Commit-Status aus GitHub Actions). */
  async pruefStatus(commitSha: string): Promise<'ok' | 'fehler' | 'laeuft' | 'unbekannt'> {
    try {
      const s = await this.api(`${this.basis}/commits/${commitSha}/status`);
      const e = s.statuses?.find((x: any) => x.context === 'E-Rechnung');
      if (!e) return 'unbekannt';
      return e.state === 'success' ? 'ok' : e.state === 'pending' ? 'laeuft' : 'fehler';
    } catch {
      return 'unbekannt';
    }
  }
}
