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

export interface HaushaltDaten {
  fixkosten: Fixkosten[];
  ausgaben: HaushaltAusgabe[];
  einkauf: EinkaufEintrag[];
  beitraege: Beitrag[];
}

export interface FirmenDaten {
  /** Personen-Bereich (Name, PIN) – technisch weiter unter firmen/<id>/ gespeichert */
  firma: Firma;
  /** Privates Finanzbuch der Person */
  privat: PrivatBuch;
}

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


const merkzettel = {
  get: (k: string) => { try { return globalThis.localStorage?.getItem(k) ?? undefined; } catch { return undefined; } },
  set: (k: string, v: string) => { try { globalThis.localStorage?.setItem(k, v); } catch { /* egal */ } },
};

// Unsichtbare Steuerzeichen (z. B. aus PDFs kopiert) werden beim Speichern entfernt – sie machen sonst Texte kaputt
const STEUERZEICHEN = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const json = (x: unknown) => JSON.stringify(x, (_k, v) => (typeof v === 'string' ? v.replace(STEUERZEICHEN, '') : v), 2) + '\n';

type Lesen = (pfad: string) => Promise<any | undefined>;
type Aenderung = { dateien: { pfad: string; inhalt: string | Uint8Array }[]; loeschen?: string[] };

export class Daten {
  firmen: Firma[] = [];
  aktiv?: FirmenDaten;
  haushalt: HaushaltDaten = { fixkosten: [], ausgaben: [], einkauf: [], beitraege: [] };
  private dateien = new Map<string, string>();
  kopf = '';
  person = '';

  constructor(public gh: Speicher, public benutzer: string) {}

  private async jsonLesen(pfad: string, dateien = this.dateien): Promise<any | undefined> {
    const sha = dateien.get(pfad);
    if (!sha) return undefined;
    return JSON.parse(await this.gh.blobText(sha));
  }

  /** Lädt Firmenliste (und die aktive Firma). */
  async laden(firmaId?: string): Promise<void> {
    const { sha, dateien } = await this.gh.alleDateien();
    this.kopf = sha;
    this.dateien = dateien;
    const pfade = [...dateien.keys()].filter((p) => /^firmen\/[^/]+\/firma\.json$/.test(p));
    this.firmen = (await Promise.all(pfade.map((p) => this.jsonLesen(p)))).sort((a, b) => a.name.localeCompare(b.name, 'de'));
    const id = firmaId ?? this.aktiv?.firma.id ?? merkzettel.get('rechnungen.firma') ?? this.firmen[0]?.id;
    const firma = this.firmen.find((f) => f.id === id) ?? this.firmen[0];
    const [aktiv, fixkosten, ausgaben, einkauf, beitraege] = await Promise.all([
      firma ? this.firmaLaden(firma) : Promise.resolve(undefined),
      this.jsonLesen('haushalt/fixkosten.json'),
      this.jsonLesen('haushalt/ausgaben.json'),
      this.jsonLesen('haushalt/einkauf.json'),
      this.jsonLesen('haushalt/beitraege.json'),
    ]);
    this.aktiv = aktiv;
    this.haushalt = { fixkosten: fixkosten ?? [], ausgaben: ausgaben ?? [], einkauf: einkauf ?? [], beitraege: beitraege ?? [] };
    if (firma) merkzettel.set('rechnungen.firma', firma.id);
  }

  /** Kleine Einstellungsdateien im (privaten) Daten-Repository, z. B. einstellungen/benutzer.json */
  async einstellungLesen<T>(pfad: string): Promise<T | undefined> {
    const { dateien } = await this.gh.alleDateien();
    return this.jsonLesen(pfad, dateien);
  }

  async einstellungAendern<T>(pfad: string, nachricht: string, fn: (alt: T | undefined) => T): Promise<void> {
    await this.transaktion(nachricht, async (lesen) => ({ dateien: [{ pfad, inhalt: json(fn(await lesen(pfad))) }] }));
  }


  /** Personen-Bereich laden: genutzt wird nur noch das private Finanzbuch (die Firmenteile gibt es nicht mehr) */
  private async firmaLaden(firma: Firma): Promise<FirmenDaten> {
    const privat: PrivatBuch = { ...LEERES_BUCH, ...((await this.jsonLesen(`firmen/${firma.id}/privat.json`)) ?? {}) };
    return { firma, privat };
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
    for (let versuch = 0; versuch < 3; versuch++) {
      const { sha, dateien } = await this.gh.alleDateien();
      const lesen: Lesen = (p) => this.jsonLesen(p, dateien);
      const a = await fn(lesen);
      try {
        const neu = await this.gh.commit(sha, nachricht, a.dateien, a.loeschen);
        await this.laden();
        return neu;
      } catch (e) {
        letzter = e;
        if (!(e instanceof KonfliktFehler)) throw e;
      }
    }
    throw letzter;
  }

  private fid(): string {
    if (!this.aktiv) throw new Error('Keine Firma ausgewählt.');
    return this.aktiv.firma.id;
  }

  // ------------------------------------------------------------- Firmen ----
  async firmaSpeichern(f: Firma, logo?: { bytes: Uint8Array; typ: 'png' | 'jpg' } | null): Promise<void> {
    const neu = !this.firmen.some((x) => x.id === f.id);
    const b = `firmen/${f.id}`;
    await this.transaktion(`${neu ? 'Firma angelegt' : 'Firmendaten geändert'}: ${f.name}`, async () => {
      const dateien: Aenderung['dateien'] = [{ pfad: `${b}/firma.json`, inhalt: json(f) }];
      const loeschen: string[] = [];
      if (logo) {
        dateien.push({ pfad: `${b}/logo.${logo.typ}`, inhalt: logo.bytes });
        const anderer = `${b}/logo.${logo.typ === 'png' ? 'jpg' : 'png'}`;
        if (this.dateien.has(anderer)) loeschen.push(anderer);
      } else if (logo === null) {
        for (const t of ['png', 'jpg']) if (this.dateien.has(`${b}/logo.${t}`)) loeschen.push(`${b}/logo.${t}`);
      }
      return { dateien, loeschen };
    });
    await this.laden(f.id);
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

  async einkaufAendern(nachricht: string, fn: (liste: EinkaufEintrag[]) => EinkaufEintrag[]): Promise<void> {
    await this.haushaltAendern(`Einkaufsliste: ${nachricht}`, 'einkauf', fn);
  }

  // ---------------------------------------------------- Privatbuch ----
  async privatAendern(nachricht: string, fn: (b: PrivatBuch) => PrivatBuch): Promise<void> {
    const fd = this.aktiv!;
    const pfad = `firmen/${fd.firma.id}/privat.json`;
    await this.transaktion(`Privat ${fd.firma.name}: ${nachricht}`, async (lesen) => {
      const buch: PrivatBuch = { ...LEERES_BUCH, ...((await lesen(pfad)) ?? {}) };
      return { dateien: [{ pfad, inhalt: json(fn(buch)) }] };
    });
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

  /** Abgelegte Fassungen der Verfahrensdokumentation (neueste zuerst) */
  get verfahrensdokus(): string[] {
    return [...this.dateien.keys()].filter((p) => p.startsWith('verfahrensdoku/')).sort().reverse();
  }

  // ---------- Google Drive ----------
  drive?: { url: string; schluessel: string };

  /** Gesamtes Archiv der aktiven Firma als Dateiliste (für den Export). */
  archivPfade(): string[] {
    const b = `firmen/${this.fid()}/`;
    return [...this.dateien.keys()].filter((p) => p.startsWith(b)).sort();
  }

}
