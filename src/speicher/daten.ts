/**
 * Fachliche Datenhaltung im Daten-Repository.
 *
 * Aufbau (private Finanz-App, seit 01.01.2027 ohne Firmenteile):
 *   haushalt/*.json                 Zuhause: Einkaufsliste, Ausgaben, Fixkosten, Beiträge
 *   firmen/<id>/firma.json          Personen-Bereich (Daniela, Carsten): Name und PIN
 *   firmen/<id>/privat.json         privates Finanzbuch der Person
 *   einstellungen/benutzer.json     Benutzerliste
 */
import { KonfliktFehler, type Speicher } from './github';
import type { Firma } from '../kern/typen';
import type { Beitrag, EinkaufEintrag, Fixkosten, HaushaltAusgabe } from '../kern/haushalt';
import { LEERES_BUCH, type PrivatArt, type PrivatBuch, type PrivatBuchung } from '../kern/privat';
import { privatLaden, privatSpeichern, type PrivatStand } from './privatbuch';
import { schnappschussSchreiben, type Schnappschuss, type StartAntwort } from './start';

export interface HaushaltDaten {
  fixkosten: Fixkosten[];
  ausgaben: HaushaltAusgabe[];
  einkauf: EinkaufEintrag[];
  beitraege: Beitrag[];
  notizen: Notiz[];
  /** Einnahmen aufs gemeinsame Konto (Erstattungen, Gutschriften …) */
  einnahmen: GemeinsameEinnahme[];
}

export interface GemeinsameEinnahme { id: string; datum: string; betragCent: number; text: string; kategorie?: string; wer?: string }

/** Gemeinsame Notiz oder Aufgabe (für beide sichtbar) */
export interface Notiz { id: string; text: string; erledigt: boolean; faellig?: string; von?: string; zeit: string; /** Liste: Aktivitäten, Essensideen – sonst Notiz */ liste?: 'aktivitaet' | 'essen' }


export function neueId(): string {
  return crypto.randomUUID().replace(/-/g, '').slice(0, 10);
}

export function heute(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function plusTage(iso: string, tage: number): string {
  const d = new Date(iso + 'T12:00:00');
  d.setDate(d.getDate() + tage);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}



// Unsichtbare Steuerzeichen (z. B. aus PDFs kopiert) werden beim Speichern entfernt – sie machen sonst Texte kaputt
const STEUERZEICHEN = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const json = (x: unknown) => JSON.stringify(x, (_k, v) => (typeof v === 'string' ? v.replace(STEUERZEICHEN, '') : v), 2) + '\n';

type Lesen = (pfad: string) => Promise<any | undefined>;
type Aenderung = { dateien: { pfad: string; inhalt: string | Uint8Array }[]; loeschen?: string[] };

export class Daten {
  firmen: Firma[] = [];
  haushalt: HaushaltDaten = { fixkosten: [], ausgaben: [], einkauf: [], beitraege: [], notizen: [], einnahmen: [] };
  /** Eigenes privates Finanzbuch (nur das des angemeldeten Benutzers) */
  privat: PrivatBuch = { ...LEERES_BUCH };
  privatStand?: PrivatStand;
  private dateien = new Map<string, string>();
  kopf = '';
  private baum?: string;
  person = '';

  constructor(public gh: Speicher, public benutzer: string) {}

  private async jsonLesen(pfad: string, dateien = this.dateien): Promise<any | undefined> {
    const sha = dateien.get(pfad);
    if (!sha) return undefined;
    return JSON.parse(await this.gh.blobText(sha));
  }

  /** Lädt Firmenliste (und die aktive Firma). */
  async laden(): Promise<void> {
    const { sha, dateien, baum } = await this.gh.alleDateien();
    this.kopf = sha;
    this.baum = baum;
    this.dateien = dateien;
    await this.ausDateien();
    this.merken();
  }

  /** Stand aus der Start-Anfrage übernehmen (eine Anfrage statt vieler) */
  async ausStart(j: StartAntwort): Promise<void> {
    for (const [sha, b64] of Object.entries(j.inhalte)) {
      const roh = atob(b64); const bytes = new Uint8Array(roh.length);
      for (let i = 0; i < roh.length; i++) bytes[i] = roh.charCodeAt(i);
      this.gh.blobMerken?.(sha, bytes);
    }
    this.kopf = j.kopf;
    this.baum = j.baum;
    this.dateien = new Map(j.dateien);
    this.privatStand = { ...j.privat, buch: { ...LEERES_BUCH, ...j.privat.buch } };
    this.privat = this.privatStand!.buch;
    await this.ausDateien();
  }

  /** Letzten Stand sofort zeigen (bis der frische vom Server da ist) */
  ausSchnappschuss(s: Schnappschuss): void {
    this.haushalt = { fixkosten: [], ausgaben: [], einkauf: [], beitraege: [], notizen: [], einnahmen: [], ...s.haushalt };
    this.firmen = s.firmen;
    this.privatStand = s.privat;
    this.privat = { ...LEERES_BUCH, ...s.privat?.buch };
    this.kopf = ''; // Speichern holt dann zuerst den aktuellen Stand vom Server
  }

  /** Aktuellen Stand fürs nächste Öffnen auf dem Gerät merken */
  merken(ich?: Schnappschuss['ich']): void {
    if (this.benutzer === 'demo' || !this.gh.v?.owner) return;
    const alt = ich ?? this.ich;
    if (!alt) return;
    this.ich = alt;
    schnappschussSchreiben({ ich: alt, daten: { owner: this.gh.v.owner, repo: this.gh.v.repo, branch: this.gh.v.branch }, haushalt: this.haushalt, firmen: this.firmen, privat: this.privatStand, zeit: new Date().toISOString() });
  }
  ich?: Schnappschuss['ich'];

  private async ausDateien(): Promise<void> {
    const dateien = this.dateien;
    // Personen (Name) – für die Einzahlungen aufs gemeinsame Konto
    const pfade = [...dateien.keys()].filter((p) => /^firmen\/[^/]+\/firma\.json$/.test(p));
    this.firmen = (await Promise.all(pfade.map((p) => this.jsonLesen(p)))).sort((a, b) => a.name.localeCompare(b.name, 'de'));
    const [fixkosten, ausgaben, einkauf, beitraege, notizen, einnahmen] = await Promise.all([
      this.jsonLesen('haushalt/fixkosten.json'),
      this.jsonLesen('haushalt/ausgaben.json'),
      this.jsonLesen('haushalt/einkauf.json'),
      this.jsonLesen('haushalt/beitraege.json'),
      this.jsonLesen('haushalt/notizen.json'),
      this.jsonLesen('haushalt/einnahmen.json'),
    ]);
    this.haushalt = { fixkosten: fixkosten ?? [], ausgaben: ausgaben ?? [], einkauf: einkauf ?? [], beitraege: beitraege ?? [], notizen: notizen ?? [], einnahmen: einnahmen ?? [] };
  }

  /** Kleine Einstellungsdateien im (privaten) Daten-Repository, z. B. einstellungen/benutzer.json */
  async einstellungLesen<T>(pfad: string): Promise<T | undefined> {
    const { dateien } = await this.gh.alleDateien();
    return this.jsonLesen(pfad, dateien);
  }

  async einstellungAendern<T>(pfad: string, nachricht: string, fn: (alt: T | undefined) => T): Promise<void> {
    await this.transaktion(nachricht, async (lesen) => ({ dateien: [{ pfad, inhalt: json(fn(await lesen(pfad))) }] }));
  }



  /** Führt eine Änderung als einen Commit aus; bei Konflikt mit frischem Stand bis zu 3x wiederholen. */
  /** Änderungen nacheinander ausführen (z. B. mehrere schnell eingetippte Einkäufe) */
  private kette: Promise<unknown> = Promise.resolve();

  transaktion(nachricht: string, fn: (lesen: Lesen) => Promise<Aenderung>): Promise<string> {
    const lauf = this.kette.catch(() => undefined).then(() => this.transaktionJetzt(nachricht, fn));
    this.kette = lauf;
    return lauf;
  }

  /** Betrachter dürfen nur ansehen */
  get nurLesen(): boolean { return this.gh.v?.rolle === 'betrachter'; }

  private async transaktionJetzt(nachricht: string, fn: (lesen: Lesen) => Promise<Aenderung>): Promise<string> {
    if (this.nurLesen) throw new Error('Du bist als Betrachter angemeldet und kannst nur ansehen, nichts ändern.');
    let letzter: unknown;
    for (let versuch = 0; versuch < 4; versuch++) {
      // Erster Versuch auf dem eigenen, bekannten Stand (GitHub meldet direkt nach dem Speichern manchmal noch den alten)
      const stand = versuch === 0 && this.kopf
        ? { sha: this.kopf, dateien: this.dateien, baum: this.baum }
        : await this.gh.alleDateien();
      const lesen: Lesen = (p) => this.jsonLesen(p, stand.dateien);
      const a = await fn(lesen);
      try {
        const neu = await this.gh.commit(stand.sha, nachricht, a.dateien, a.loeschen, stand.baum);
        await this.lokalUebernehmen(neu, stand.dateien, a);
        return neu;
      } catch (e) {
        letzter = e;
        if (!(e instanceof KonfliktFehler)) throw e;
        this.baum = undefined;
        if (versuch) await new Promise((r) => setTimeout(r, 400 * versuch));
      }
    }
    throw letzter;
  }

  /** Nach dem Speichern den eigenen Stand direkt übernehmen, statt alles neu zu laden */
  private async lokalUebernehmen(kopf: string, basis: Map<string, string>, a: Aenderung): Promise<void> {
    const dateien = new Map(basis);
    for (const p of a.loeschen ?? []) dateien.delete(p);
    for (const d of a.dateien) {
      const bytes = typeof d.inhalt === 'string' ? new TextEncoder().encode(d.inhalt) : d.inhalt;
      const kopfzeile = new TextEncoder().encode(`blob ${bytes.length}\0`);
      const alles = new Uint8Array(kopfzeile.length + bytes.length); alles.set(kopfzeile); alles.set(bytes, kopfzeile.length);
      const sha = [...new Uint8Array(await crypto.subtle.digest('SHA-1', alles))].map((x) => x.toString(16).padStart(2, '0')).join('');
      this.gh.blobMerken?.(sha, bytes);
      dateien.set(d.pfad, sha);
    }
    this.kopf = kopf;
    this.baum = undefined; // neuer Baum unbekannt → nächster Commit holt ihn (eine Anfrage)
    this.dateien = dateien;
    await this.ausDateien();    this.merken();
  }

  // ---------------------------------------------------------- Haushalt ----
  private async haushaltAendern<K extends keyof HaushaltDaten>(nachricht: string, datei: K, fn: (liste: HaushaltDaten[K]) => HaushaltDaten[K]): Promise<void> {
    await this.transaktion(nachricht, async (lesen) => {
      const liste = ((await lesen(`haushalt/${datei}.json`)) ?? []) as HaushaltDaten[K];
      return { dateien: [{ pfad: `haushalt/${datei}.json`, inhalt: json(fn(liste)) }] };
    });
  }

  async fixkostenSpeichern(f: Fixkosten): Promise<void> {
    await this.haushaltAendern(`Fixkosten: ${f.name}`, 'fixkosten', (l) => {
      const i = l.findIndex((x) => x.id === f.id);
      const neu = i >= 0 ? l.map((x) => (x.id === f.id ? f : x)) : [...l, f];
      return neu.sort((a, b) => a.gruppe.localeCompare(b.gruppe) || a.name.localeCompare(b.name, 'de'));
    });
  }

  async fixkostenLoeschen(id: string): Promise<void> {
    await this.haushaltAendern('Fixkosten gelöscht', 'fixkosten', (l) => l.filter((x) => x.id !== id));
  }

  async haushaltAusgabeSpeichern(a: HaushaltAusgabe): Promise<void> {
    await this.haushaltAendern(`Ausgabe: ${a.wofuer}`, 'ausgaben', (l) => {
      const i = l.findIndex((x) => x.id === a.id);
      const neu = i >= 0 ? l.map((x) => (x.id === a.id ? a : x)) : [a, ...l];
      return neu.sort((x, y) => y.datum.localeCompare(x.datum));
    });
  }

  async haushaltAusgabeLoeschen(id: string): Promise<void> {
    await this.haushaltAendern('Ausgabe gelöscht', 'ausgaben', (l) => l.filter((x) => x.id !== id));
  }

  /** Monatlichen Beitrag einer Person aufs gemeinsame Konto setzen (0 = keiner) */
  async beitragSetzen(id: string, name: string, betragCent: number): Promise<void> {
    await this.haushaltAendern(`Beitrag gemeinsames Konto: ${name}`, 'beitraege', (l) =>
      [...l.filter((b) => b.id !== id), ...(betragCent > 0 ? [{ id, name, betragCent }] : [])].sort((a, b) => a.name.localeCompare(b.name, 'de')));
  }

  async gemeinsameEinnahmeSpeichern(e: GemeinsameEinnahme): Promise<void> {
    await this.haushaltAendern(`Einnahme gemeinsam: ${e.text}`, 'einnahmen', (l) => [e, ...l.filter((x) => x.id !== e.id)].sort((a, b) => b.datum.localeCompare(a.datum)));
  }
  async gemeinsameEinnahmeLoeschen(id: string): Promise<void> {
    await this.haushaltAendern('Einnahme gemeinsam gelöscht', 'einnahmen', (l) => l.filter((x) => x.id !== id));
  }

  async notizenAendern(nachricht: string, fn: (liste: Notiz[]) => Notiz[]): Promise<void> {
    await this.haushaltAendern(`Notizen: ${nachricht}`, 'notizen', fn);
  }

  async einkaufAendern(nachricht: string, fn: (liste: EinkaufEintrag[]) => EinkaufEintrag[]): Promise<void> {
    await this.haushaltAendern(`Einkaufsliste: ${nachricht}`, 'einkauf', fn);
  }

  // ---------------------------------------------------- Privatbuch ----
  /** Eigenes Finanzbuch vom Server holen (einmal beim Start) */
  async privatHolen(demo: boolean): Promise<void> {
    this.privatStand = await privatLaden(demo, this.person);
    this.privat = this.privatStand.buch;
  }
  get personId(): string { return this.privatStand?.personId ?? 'ich'; }
  get personName(): string { return this.privatStand?.personName || this.person; }

  async privatAendern(_nachricht: string, fn: (b: PrivatBuch) => PrivatBuch): Promise<void> {
    if (this.nurLesen) throw new Error('Du bist als Betrachter angemeldet und kannst nur ansehen, nichts ändern.');
    const demo = this.benutzer === 'demo';
    for (let versuch = 0; versuch < 2; versuch++) {
      if (!this.privatStand) await this.privatHolen(demo);
      const neu = fn({ ...LEERES_BUCH, ...this.privat });
      try {
        const version = await privatSpeichern(demo, this.privatStand!, neu);
        this.privatStand = { ...this.privatStand!, buch: neu, version };
        this.privat = neu;
        this.merken();
        return;
      } catch (e) {
        // Auf einem anderen Gerät geändert: frisch holen und die Änderung darauf noch einmal anwenden
        if (!(e as { konflikt?: boolean }).konflikt || versuch) throw e;
        await this.privatHolen(demo);
      }
    }
  }

  async privatBuchungSpeichern(art: PrivatArt, x: PrivatBuchung): Promise<void> {
    const feld = art === 'einnahme' ? 'einnahmen' : 'ausgaben';
    await this.privatAendern(`${art === 'einnahme' ? 'Einnahme' : 'Ausgabe'}: ${x.text}`, (b) => {
      const l = b[feld];
      const neu = l.some((y) => y.id === x.id) ? l.map((y) => (y.id === x.id ? x : y)) : [x, ...l];
      return { ...b, [feld]: neu.sort((p, q) => q.datum.localeCompare(p.datum)) };
    });
  }

  async privatBuchungLoeschen(art: PrivatArt, id: string): Promise<void> {
    const feld = art === 'einnahme' ? 'einnahmen' : 'ausgaben';
    await this.privatAendern('Eintrag gelöscht', (b) => ({ ...b, [feld]: b[feld].filter((y) => y.id !== id) }));
  }

  async privatFixSpeichern(f: Fixkosten): Promise<void> {
    await this.privatAendern(`Fixkosten: ${f.name}`, (b) => {
      const neu = b.fixkosten.some((y) => y.id === f.id) ? b.fixkosten.map((y) => (y.id === f.id ? f : y)) : [...b.fixkosten, f];
      return { ...b, fixkosten: neu.sort((p, q) => p.gruppe.localeCompare(q.gruppe) || p.name.localeCompare(q.name, 'de')) };
    });
  }

  async privatFixLoeschen(id: string): Promise<void> {
    await this.privatAendern('Fixkosten gelöscht', (b) => ({ ...b, fixkosten: b.fixkosten.filter((y) => y.id !== id) }));
  }
}
