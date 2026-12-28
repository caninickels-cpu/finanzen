import { festgeschrieben, faelligeDauerbuchungen } from '../kern/euer';
import { loginEmail, versandPostfach } from '../kern/absender';
/**
 * Fachliche Datenhaltung im Daten-Repository.
 *
 * Aufbau je Firma:
 *   firmen/<id>/firma.json          Stammdaten
 *   firmen/<id>/logo.png|jpg        optionales Logo
 *   firmen/<id>/kunden.json         Kundenliste
 *   firmen/<id>/entwuerfe.json      Rechnungsentwürfe (frei änderbar)
 *   firmen/<id>/index.json          Nummernkreise + Übersicht ausgestellter Rechnungen (Status, Zahlung)
 *   firmen/<id>/rechnungen/<jahr>/<nummer>.json|.pdf|.xml
 *                                   Ausgestellte Rechnungen – werden NIE wieder geändert (GoBD).
 *                                   .pdf = ZUGFeRD (PDF/A-3 mit XML), .xml = XRechnung
 */
import { KonfliktFehler, type Speicher } from './github';
import type { Firma, Kunde, Rechnung } from '../kern/typen';
import { summen } from '../kern/betraege';
import { erzeugeRechnungsPdf, type Schriften } from '../kern/pdf';
import { erzeugeXRechnung, erzeugeZugferd } from '../kern/erechnung';
import { pruefeRechnung } from '../kern/pruefung';
import { kreis, naechsteLfd, rechnungsnummer } from '../kern/nummer';
import { standardText, zielTage } from '../kern/texte';
import { mahnBrief, type Mahnung } from '../kern/mahnung';
import { abgleich, liesKontoauszug, type Umsatz } from '../kern/bank';
import type { Beitrag, EinkaufEintrag, Fixkosten, HaushaltAusgabe } from '../kern/haushalt';
import { LEERES_BUCH, type PrivatArt, type PrivatBuch, type PrivatBuchung } from '../kern/privat';
import type { Betriebsbuchung } from '../kern/euer';

export interface HaushaltDaten {
  fixkosten: Fixkosten[];
  ausgaben: HaushaltAusgabe[];
  einkauf: EinkaufEintrag[];
  beitraege: Beitrag[];
}

export interface IndexEintrag {
  id: string;
  nummer: string;
  art: 'rechnung' | 'storno';
  status: 'ausgestellt' | 'storniert';
  datum: string;
  faelligAm?: string;
  kundeId: string;
  kundeName: string;
  nettoCent: number;
  bruttoCent: number;
  pfad: string; // ohne Endung
  sha256: { pdf: string; xml: string; json: string };
  commit?: string;
  ausgestelltAm: string;
  ausgestelltVon: string;
  bezahltAm?: string;
  stornoNummer?: string;
  bezugNummer?: string;
  mahnungen?: Mahnung[];
  /** frei eingegebener Empfänger (ohne Kundenstamm) */
  empfaenger?: Kunde;
}

/** Empfänger einer Rechnung: frei eingegeben oder aus dem Kundenstamm */
export function kundeFuer(r: { kundeId: string; empfaenger?: Kunde }, kunden: Kunde[]): Kunde | undefined {
  return r.empfaenger ?? kunden.find((k) => k.id === r.kundeId);
}

export interface FirmenIndex {
  nummernkreis: Record<string, number>;
  rechnungen: IndexEintrag[];
}

export interface EingangEintrag {
  id: string;
  pfad: string;
  originalName: string;
  nummer: string;
  absender: string;
  datum: string;
  betrag: string;
  waehrung: string;
  faellig?: string;
  sha256: string;
  abgelegtAm: string;
  abgelegtVon: string;
  commit?: string;
  bezahltAm?: string;
}

export interface VersandEintrag {
  id: string;
  rechnung?: string;
  an: string;
  betreff: string;
  status: 'wartet' | 'gesendet' | 'fehler';
  zeit: string;
  fehler?: string;
}

export interface FirmenDaten {
  firma: Firma;
  eingang: EingangEintrag[];
  bank: Umsatz[];
  versand: VersandEintrag[];
  betrieb: Betriebsbuchung[];
  kunden: Kunde[];
  entwuerfe: Rechnung[];
  angebote: Rechnung[];
  sicherungen: SicherungEintrag[];
  index: FirmenIndex;
  /** Privates Finanzbuch der Person hinter der Firma */
  privat: PrivatBuch;
  logo?: { bytes: Uint8Array; typ: 'png' | 'jpg' };
}

export interface SicherungEintrag { zeitraum: string; titel: string; zeit: string; von: string; neu: number; vorhanden: number }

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

async function sha256(bytes: Uint8Array | string): Promise<string> {
  const b = typeof bytes === 'string' ? new TextEncoder().encode(bytes) : bytes;
  const h = await crypto.subtle.digest('SHA-256', b as BufferSource);
  return [...new Uint8Array(h)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

const merkzettel = {
  get: (k: string) => { try { return globalThis.localStorage?.getItem(k) ?? undefined; } catch { return undefined; } },
  set: (k: string, v: string) => { try { globalThis.localStorage?.setItem(k, v); } catch { /* egal */ } },
};

// Unsichtbare Steuerzeichen (z. B. aus PDFs kopiert) werden beim Speichern entfernt – sie machen sonst Text und E-Rechnungen kaputt
const STEUERZEICHEN = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const json = (x: unknown) => JSON.stringify(x, (_k, v) => (typeof v === 'string' ? v.replace(STEUERZEICHEN, '') : v), 2) + '\n';
const LEER_INDEX: FirmenIndex = { nummernkreis: {}, rechnungen: [] };

type Lesen = (pfad: string) => Promise<any | undefined>;
type Aenderung = { dateien: { pfad: string; inhalt: string | Uint8Array }[]; loeschen?: string[] };

export class Daten {
  firmen: Firma[] = [];
  aktiv?: FirmenDaten;
  haushalt: HaushaltDaten = { fixkosten: [], ausgaben: [], einkauf: [], beitraege: [] };
  private dateien = new Map<string, string>();
  kopf = '';
  person = '';

  constructor(public gh: Speicher, private schriften: () => Promise<Schriften>, public benutzer: string) {}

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
    this.drive = await this.jsonLesen('einstellungen/google-drive.json');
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

  /** Rechnungsliste einer (nicht geöffneten) Firma – für die Startseite */
  async indexVon(id: string): Promise<FirmenIndex | undefined> {
    if (this.aktiv?.firma.id === id) return this.aktiv.index;
    return this.jsonLesen(`firmen/${id}/index.json`);
  }

  private async firmaLaden(firma: Firma): Promise<FirmenDaten> {
    const b = `firmen/${firma.id}`;
    const wartend = [...this.dateien.keys()].filter((p) => p.startsWith(`${b}/postausgang/`) && p.endsWith('.json'));
    const [kunden, entwuerfe, index, eingang, bank, versand, ...auftraege] = await Promise.all([
      this.jsonLesen(`${b}/kunden.json`),
      this.jsonLesen(`${b}/entwuerfe.json`),
      this.jsonLesen(`${b}/index.json`),
      this.jsonLesen(`${b}/eingang.json`),
      this.jsonLesen(`${b}/bank/umsaetze.json`),
      this.jsonLesen(`${b}/versand.json`),
      ...wartend.map((p) => this.jsonLesen(p)),
    ]);
    const betrieb: Betriebsbuchung[] = (await this.jsonLesen(`${b}/betrieb.json`)) ?? [];
    const angebote: Rechnung[] = (await this.jsonLesen(`${b}/angebote.json`)) ?? [];
    const sicherungen: SicherungEintrag[] = (await this.jsonLesen(`${b}/sicherungen.json`)) ?? [];
    const privat: PrivatBuch = { ...LEERES_BUCH, ...((await this.jsonLesen(`${b}/privat.json`)) ?? {}) };
    const versandListe: VersandEintrag[] = [
      ...auftraege.map((a: any) => ({ id: a.id, rechnung: a.rechnung, an: a.an, betreff: a.betreff, status: 'wartet' as const, zeit: a.erstellt })),
      ...((versand as VersandEintrag[]) ?? []),
    ];
    let logo: FirmenDaten['logo'];
    for (const typ of ['png', 'jpg'] as const) {
      const sha = this.dateien.get(`${b}/logo.${typ}`);
      if (sha) logo = { bytes: await this.gh.blobBytes(sha), typ };
    }
    return { firma, kunden: kunden ?? [], entwuerfe: entwuerfe ?? [], index: index ?? structuredClone(LEER_INDEX), eingang: eingang ?? [], bank: bank ?? [], versand: versandListe, betrieb, angebote, sicherungen, privat, logo };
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
        if ((this.gh as { v?: { token?: string } }).v?.token === 'server' && a.dateien.some((x) => x.pfad.startsWith('firmen/'))) archivAnstossen();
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
      if (neu) {
        dateien.push({ pfad: `${b}/kunden.json`, inhalt: json([]) });
        dateien.push({ pfad: `${b}/entwuerfe.json`, inhalt: json([]) });
        dateien.push({ pfad: `${b}/index.json`, inhalt: json(LEER_INDEX) });
      }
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

  // ------------------------------------------------------------- Kunden ----
  async kundeSpeichern(k: Kunde): Promise<Kunde> {
    const pfad = `firmen/${this.fid()}/kunden.json`;
    let gespeichert = k;
    await this.transaktion(`Kunde gespeichert: ${k.name}`, async (lesen) => {
      const liste: Kunde[] = (await lesen(pfad)) ?? [];
      if (!k.kundennummer) {
        const max = liste.reduce((m, x) => Math.max(m, Number(x.kundennummer.replace(/\D/g, '')) || 0), 0);
        gespeichert = { ...k, kundennummer: `K${String(max + 1).padStart(4, '0')}` };
      }
      const i = liste.findIndex((x) => x.id === k.id);
      if (i >= 0) liste[i] = gespeichert;
      else liste.push(gespeichert);
      liste.sort((a, b) => a.name.localeCompare(b.name, 'de'));
      return { dateien: [{ pfad, inhalt: json(liste) }] };
    });
    return gespeichert;
  }

  // ---------------------------------------------------------- Entwürfe ----
  async entwurfSpeichern(r: Rechnung): Promise<void> {
    const pfad = `firmen/${this.fid()}/entwuerfe.json`;
    await this.transaktion(`Entwurf gespeichert`, async (lesen) => {
      const liste: Rechnung[] = (await lesen(pfad)) ?? [];
      const i = liste.findIndex((x) => x.id === r.id);
      if (i >= 0) liste[i] = r;
      else liste.unshift(r);
      return { dateien: [{ pfad, inhalt: json(liste) }] };
    });
  }

  async entwurfLoeschen(id: string): Promise<void> {
    const pfad = `firmen/${this.fid()}/entwuerfe.json`;
    await this.transaktion(`Entwurf gelöscht`, async (lesen) => {
      const liste: Rechnung[] = (await lesen(pfad)) ?? [];
      return { dateien: [{ pfad, inhalt: json(liste.filter((x) => x.id !== id)) }] };
    });
  }

  // -------------------------------------------------------- Ausstellen ----
  /**
   * Stellt einen Entwurf aus: vergibt lückenlos die nächste Nummer, erzeugt ZUGFeRD-PDF und
   * XRechnung und legt alles in EINEM Commit unveränderlich ab.
   */
  async ausstellen(entwurfId: string): Promise<IndexEintrag> {
    const fd = this.aktiv!;
    const b = `firmen/${fd.firma.id}`;
    const schriften = await this.schriften();
    let ergebnis!: IndexEintrag;
    await this.transaktion('Rechnung ausgestellt', async (lesen) => {
      const firma: Firma = await lesen(`${b}/firma.json`);
      const entwuerfe: Rechnung[] = (await lesen(`${b}/entwuerfe.json`)) ?? [];
      const kunden: Kunde[] = (await lesen(`${b}/kunden.json`)) ?? [];
      const index: FirmenIndex = (await lesen(`${b}/index.json`)) ?? structuredClone(LEER_INDEX);
      const entwurf = entwuerfe.find((x) => x.id === entwurfId);
      if (!entwurf) throw new Error('Entwurf nicht gefunden – wurde er schon ausgestellt?');
      const kunde = kundeFuer(entwurf, kunden);
      const p = pruefeRechnung(entwurf, firma, kunde, heute());
      if (p.fehler.length) throw new Error(p.fehler.join('\n'));

      const jahr = entwurf.datum.slice(0, 4);
      const nk = kreis(firma, entwurf.datum);
      const lfd = naechsteLfd(firma, index.nummernkreis, entwurf.datum);
      const nummer = rechnungsnummer(firma, entwurf.datum, lfd);
      if (index.rechnungen.some((x) => x.nummer === nummer)) throw new Error(`Die Rechnungsnummer ${nummer} wurde schon vergeben – bitte unter Firma → Nummern die Startnummer prüfen.`);
      const r: Rechnung = {
        ...entwurf,
        status: 'ausgestellt',
        nummer,
        faelligAm: plusTage(entwurf.datum, zielTage(entwurf, firma)),
        firma,
        kunde: kunde!,
        ausgestelltAm: new Date().toISOString(),
      };
      const dok = await this.dokumente(r, firma, kunde!, schriften, fd.logo);
      const pfad = `${b}/rechnungen/${jahr}/${nummer}`;
      if (this.dateien.has(`${pfad}.json`)) throw new Error(`Rechnungsnummer ${nummer} existiert bereits.`);
      const s = summen(r, firma.kleinunternehmer);
      ergebnis = {
        id: r.id, nummer, art: 'rechnung', status: 'ausgestellt', datum: r.datum, faelligAm: r.faelligAm,
        kundeId: entwurf.empfaenger ? '' : kunde!.id, kundeName: kunde!.name, ...(entwurf.empfaenger ? { empfaenger: entwurf.empfaenger } : {}), nettoCent: s.nettoCent, bruttoCent: s.bruttoCent,
        pfad, sha256: dok.sha, ausgestelltAm: r.ausgestelltAm!, ausgestelltVon: this.benutzer,
      };
      index.nummernkreis[nk] = lfd;
      index.rechnungen.unshift(ergebnis);
      // Angebot vermerken, aus dem diese Rechnung entstanden ist
      let angebotsDatei: Rechnung[] | undefined;
      if (entwurf.angebotNummer) {
        const ang: Rechnung[] = (await lesen(`${b}/angebote.json`)) ?? [];
        const x = ang.find((y) => y.rechnungId === entwurfId);
        if (x) { x.rechnungNummer = nummer; angebotsDatei = ang; }
      }
      return {
        dateien: [
          { pfad: `${pfad}.json`, inhalt: dok.json },
          { pfad: `${pfad}.pdf`, inhalt: dok.pdf },
          { pfad: `${pfad}.xml`, inhalt: dok.xml },
          { pfad: `${b}/index.json`, inhalt: json(index) },
          { pfad: `${b}/entwuerfe.json`, inhalt: json(entwuerfe.filter((x) => x.id !== entwurfId)) },
          ...(angebotsDatei ? [{ pfad: `${b}/angebote.json`, inhalt: json(angebotsDatei) }] : []),
        ],
      };
    }).then(async (sha) => {
      ergebnis.commit = sha;
      await this.indexAendern(`Prüf-Referenz ${ergebnis.nummer}`, (i) => {
        const e = i.rechnungen.find((x) => x.nummer === ergebnis.nummer);
        if (e) e.commit = sha;
      });
    });
    return ergebnis;
  }

  private async dokumente(r: Rechnung, firma: Firma, kunde: Kunde, schriften: Schriften, logo?: FirmenDaten['logo']) {
    const sicht = await erzeugeRechnungsPdf(r, firma, kunde, schriften, logo ? { logo: logo.bytes, logoTyp: logo.typ } : {});
    const pdf = await erzeugeZugferd(r, firma, kunde, sicht);
    const xml = await erzeugeXRechnung(r, firma, kunde);
    const jsonText = json(r);
    return {
      pdf,
      xml,
      json: jsonText,
      sha: { pdf: await sha256(pdf), xml: await sha256(xml), json: await sha256(jsonText) },
    };
  }

  /** Muster-Rechnung mit (noch nicht gespeicherten) Firmendaten – für die Briefkopf-Vorschau. */
  async musterPdf(firma: Firma, logo?: { bytes: Uint8Array; typ: 'png' | 'jpg' }): Promise<Uint8Array> {
    const d = heute();
    const r: Rechnung = {
      id: 'muster', art: 'rechnung', status: 'entwurf', nummer: rechnungsnummer(firma, d, naechsteLfd(firma, {}, d)), datum: d,
      faelligAm: plusTage(d, zielTage({}, firma)), kundeId: 'm', betreff: 'Muster', einleitung: standardText(firma, 'einleitung'), zahlungstext: standardText(firma, 'zahlung'), schlusstext: standardText(firma, 'schluss'),
      positionen: [
        { beschreibung: 'Beispielleistung\nmit kurzer Beschreibung', menge: '3', einheit: 'HUR', einzelpreisCent: 8500, ustSatz: 19 },
        { beschreibung: 'Material', menge: '1', einheit: 'LS', einzelpreisCent: 4990, ustSatz: 19 },
      ],
    };
    const kunde: Kunde = { id: 'm', kundennummer: 'K0001', name: 'Musterkunde GmbH', zusatz: 'z. Hd. Frau Beispiel', strasse: 'Musterstraße 1', plz: '12345', ort: 'Musterstadt', land: 'DE', istUnternehmen: true };
    return erzeugeRechnungsPdf(r, firma, kunde, await this.schriften(), logo ? { logo: logo.bytes, logoTyp: logo.typ } : {});
  }

  /** Vorschau-PDF (mit ENTWURF-Wasserzeichen), ohne etwas zu speichern. */
  async vorschau(r: Rechnung): Promise<Uint8Array> {
    const fd = this.aktiv!;
    const kunde = kundeFuer(r, fd.kunden);
    const v = { ...r, faelligAm: plusTage(r.datum, zielTage(r, fd.firma)) };
    return erzeugeRechnungsPdf(v, fd.firma, kunde, await this.schriften(), {
      entwurf: true,
      ...(fd.logo ? { logo: fd.logo.bytes, logoTyp: fd.logo.typ } : {}),
    });
  }

  private async indexAendern(nachricht: string, fn: (i: FirmenIndex) => void): Promise<void> {
    const pfad = `firmen/${this.fid()}/index.json`;
    await this.transaktion(nachricht, async (lesen) => {
      const i: FirmenIndex = (await lesen(pfad)) ?? structuredClone(LEER_INDEX);
      fn(i);
      return { dateien: [{ pfad, inhalt: json(i) }] };
    });
  }

  async zahlung(nummer: string, bezahltAm: string | null): Promise<void> {
    await this.indexAendern(bezahltAm ? `Zahlung erfasst: ${nummer}` : `Zahlung zurückgesetzt: ${nummer}`, (i) => {
      const e = i.rechnungen.find((x) => x.nummer === nummer);
      if (!e) throw new Error('Rechnung nicht gefunden.');
      if (bezahltAm) e.bezahltAm = bezahltAm;
      else delete e.bezahltAm;
    });
  }

  /** Storno: neue Rechnung (Typ 384) mit negativen Mengen und eigener Nummer. */
  async stornieren(nummer: string, grund: string): Promise<IndexEintrag> {
    const fd = this.aktiv!;
    const b = `firmen/${fd.firma.id}`;
    const schriften = await this.schriften();
    let ergebnis!: IndexEintrag;
    const sha = await this.transaktion(`Rechnung storniert: ${nummer}`, async (lesen) => {
      const index: FirmenIndex = await lesen(`${b}/index.json`);
      const orig = index.rechnungen.find((x) => x.nummer === nummer);
      if (!orig || orig.status !== 'ausgestellt' || orig.art !== 'rechnung') throw new Error('Nur offene, ausgestellte Rechnungen können storniert werden.');
      const original: Rechnung = await lesen(`${orig.pfad}.json`);
      const firmaAktuell: Firma = await lesen(`${b}/firma.json`);
      // Steuerliche Behandlung wie im Original, Anschrift/Bank aktuell
      const firma: Firma = { ...firmaAktuell, kleinunternehmer: original.firma!.kleinunternehmer };
      const datum = heute();
      const jahr = datum.slice(0, 4);
      const nk = kreis(firma, datum);
      const lfd = naechsteLfd(firma, index.nummernkreis, datum);
      const sNummer = rechnungsnummer(firma, datum, lfd);
      if (index.rechnungen.some((x) => x.nummer === sNummer)) throw new Error(`Die Rechnungsnummer ${sNummer} wurde schon vergeben.`);
      const st: Rechnung = {
        id: neueId(), art: 'storno', status: 'ausgestellt', nummer: sNummer, datum,
        leistungVon: original.leistungVon, leistungBis: original.leistungBis,
        kundeId: original.kundeId, ihreReferenz: original.ihreReferenz,
        positionen: original.positionen.map((p) => ({ ...p, menge: p.menge.startsWith('-') ? p.menge.slice(1) : '-' + p.menge })),
        steuerfall: original.steuerfall, rabatt: original.rabatt, befreiung: original.befreiung, empfaenger: original.empfaenger,
        bezug: { nummer: original.nummer!, datum: original.datum },
        bemerkung: grund ? `Grund: ${grund}` : undefined,
        firma, kunde: original.kunde, ausgestelltAm: new Date().toISOString(),
      };
      const dok = await this.dokumente(st, firma, original.kunde!, schriften, fd.logo);
      const pfad = `${b}/rechnungen/${jahr}/${sNummer}`;
      const s = summen(st, firma.kleinunternehmer);
      ergebnis = {
        id: st.id, nummer: sNummer, art: 'storno', status: 'ausgestellt', datum, kundeId: st.kundeId, ...(orig.empfaenger ? { empfaenger: orig.empfaenger } : {}),
        kundeName: original.kunde!.name, nettoCent: s.nettoCent, bruttoCent: s.bruttoCent, pfad, sha256: dok.sha,
        ausgestelltAm: st.ausgestelltAm!, ausgestelltVon: this.benutzer, bezugNummer: nummer,
      };
      orig.status = 'storniert';
      orig.stornoNummer = sNummer;
      index.nummernkreis[nk] = lfd;
      index.rechnungen.unshift(ergebnis);
      return {
        dateien: [
          { pfad: `${pfad}.json`, inhalt: dok.json },
          { pfad: `${pfad}.pdf`, inhalt: dok.pdf },
          { pfad: `${pfad}.xml`, inhalt: dok.xml },
          { pfad: `${b}/index.json`, inhalt: json(index) },
        ],
      };
    });
    await this.indexAendern(`Prüf-Referenz ${ergebnis.nummer}`, (i) => {
      const e = i.rechnungen.find((x) => x.nummer === ergebnis.nummer);
      if (e) e.commit = sha;
    });
    return { ...ergebnis, commit: sha };
  }

  // ----------------------------------------------------------- Eingang ----
  /** Erhaltene E-Rechnung im Originalformat unveränderlich archivieren (GoBD). */
  async eingangAblegen(datei: { name: string; bytes: Uint8Array }, info: { nummer: string; absender: string; datum: string; betrag: string; waehrung: string; faellig?: string }): Promise<EingangEintrag> {
    const b = `firmen/${this.fid()}`;
    const hash = await sha256(datei.bytes);
    const endung = (datei.name.match(/\.(xml|pdf)$/i)?.[1] ?? 'xml').toLowerCase();
    const sauber = (x: string) => x.replace(/[^\p{L}\p{N}._-]+/gu, '_').replace(/_+/g, '_').slice(0, 60);
    const jahr = (info.datum || heute()).slice(0, 4);
    const pfad = `${b}/eingang/${jahr}/${info.datum}_${sauber(info.absender)}_${sauber(info.nummer)}_${hash.slice(0, 8)}.${endung}`;
    let eintrag!: EingangEintrag;
    const sha = await this.transaktion(`Eingangsrechnung abgelegt: ${info.nummer} von ${info.absender}`, async (lesen) => {
      const liste: EingangEintrag[] = (await lesen(`${b}/eingang.json`)) ?? [];
      if (liste.some((x) => x.sha256 === hash)) throw new Error('Diese Datei ist bereits im Archiv abgelegt.');
      const norm = (x: string) => x.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
      const doppelt = liste.find((x) => norm(x.nummer) === norm(info.nummer) && norm(x.absender) === norm(info.absender) && info.nummer !== 'ohne-Nummer');
      if (doppelt) throw new Error(`Rechnung ${info.nummer} von ${info.absender} ist bereits abgelegt (am ${doppelt.abgelegtAm.slice(0, 10).split('-').reverse().join('.')}, Datei „${doppelt.originalName}“). Doppelt erfasste Rechnungen würden die Vorsteuer doppelt zählen.`);
      eintrag = { id: neueId(), pfad, originalName: datei.name, ...info, sha256: hash, abgelegtAm: new Date().toISOString(), abgelegtVon: this.benutzer };
      liste.unshift(eintrag);
      return { dateien: [{ pfad, inhalt: datei.bytes }, { pfad: `${b}/eingang.json`, inhalt: json(liste) }] };
    });
    await this.transaktion(`Prüf-Referenz Eingang ${info.nummer}`, async (lesen) => {
      const liste: EingangEintrag[] = (await lesen(`${b}/eingang.json`)) ?? [];
      const e = liste.find((x) => x.id === eintrag.id);
      if (e) e.commit = sha;
      return { dateien: [{ pfad: `${b}/eingang.json`, inhalt: json(liste) }] };
    });
    return { ...eintrag, commit: sha };
  }

  async eingangBezahlt(id: string, datum: string | null): Promise<void> {
    const pfad = `firmen/${this.fid()}/eingang.json`;
    await this.transaktion(datum ? 'Eingangsrechnung bezahlt' : 'Zahlung Eingangsrechnung zurückgesetzt', async (lesen) => {
      const liste: EingangEintrag[] = (await lesen(pfad)) ?? [];
      const e = liste.find((x) => x.id === id);
      if (!e) throw new Error('Eingangsrechnung nicht gefunden.');
      if (datum) e.bezahltAm = datum;
      else delete e.bezahltAm;
      return { dateien: [{ pfad, inhalt: json(liste) }] };
    });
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

  // ------------------------------------------------- EÜR / Betrieb ----
  async betriebSpeichern(b: Betriebsbuchung, beleg?: { name: string; bytes: Uint8Array }): Promise<void> {
    const f = `firmen/${this.fid()}`;
    const vorher = this.aktiv?.betrieb.find((x) => x.id === b.id);
    if (vorher && festgeschrieben(vorher.datum, heute())) throw new Error('Diese Buchung ist festgeschrieben und kann nicht mehr geändert werden. Bitte stornieren (Korrekturbuchung) und neu erfassen.');
    await this.transaktion(vorher ? `EÜR geändert: ${vorher.beschreibung} ${(vorher.bruttoCent / 100).toFixed(2)} € → ${b.beschreibung} ${(b.bruttoCent / 100).toFixed(2)} €` : `EÜR: ${b.beschreibung}`, async (lesen) => {
      const liste: Betriebsbuchung[] = (await lesen(`${f}/betrieb.json`)) ?? [];
      const dateien: { pfad: string; inhalt: string | Uint8Array }[] = [];
      if (beleg) {
        const endung = (beleg.name.match(/\.([a-z0-9]{2,5})$/i)?.[1] ?? 'pdf').toLowerCase();
        b.beleg = `${f}/belege/${b.datum.slice(0, 4)}/${b.datum}_${b.id}.${endung}`;
        b.belegName = beleg.name;
        dateien.push({ pfad: b.beleg, inhalt: beleg.bytes });
      }
      const i = liste.findIndex((x) => x.id === b.id);
      const neu = (i >= 0 ? liste.map((x) => (x.id === b.id ? b : x)) : [b, ...liste]).sort((x, y) => y.datum.localeCompare(x.datum));
      dateien.push({ pfad: `${f}/betrieb.json`, inhalt: json(neu) });
      return { dateien };
    });
  }

  async betriebLoeschen(id: string): Promise<void> {
    const f = `firmen/${this.fid()}`;
    const alt = this.aktiv?.betrieb.find((x) => x.id === id);
    // Protokoll: was genau gelöscht wurde (Beleg-Datei bleibt erhalten, frühere Fassung liegt im Archiv)
    const was = alt ? `${alt.datum} · ${alt.beschreibung} · ${(alt.bruttoCent / 100).toFixed(2).replace('.', ',')} € · ${alt.kategorie}${alt.beleg ? ` · Beleg ${alt.beleg.split('/').pop()}` : ''}` : id;
    // Festgeschrieben → nicht löschen, sondern Korrekturbuchung (Storno) anlegen
    if (alt && festgeschrieben(alt.datum, heute())) {
      await this.transaktion(`EÜR: Korrekturbuchung zu festgeschriebener Buchung (${was})`, async (lesen) => {
        const liste: Betriebsbuchung[] = (await lesen(`${f}/betrieb.json`)) ?? [];
        const orig = liste.find((x) => x.id === id);
        if (!orig) throw new Error('Buchung nicht gefunden.');
        if (orig.korrigiertDurch || orig.korrekturZu) throw new Error('Diese Buchung wurde bereits korrigiert.');
        const k: Betriebsbuchung = { id: neueId(), datum: heute(), beschreibung: `Korrektur (Storno) zu: ${orig.beschreibung} vom ${orig.datum}`, kategorie: orig.kategorie, bruttoCent: -orig.bruttoCent, ustSatz: orig.ustSatz, korrekturZu: orig.id };
        orig.korrigiertDurch = k.id;
        return { dateien: [{ pfad: `${f}/betrieb.json`, inhalt: json([k, ...liste].sort((x, y) => y.datum.localeCompare(x.datum))) }] };
      });
      return;
    }
    await this.transaktion(`EÜR: Buchung gelöscht (${was})`, async (lesen) => {
      const liste: Betriebsbuchung[] = (await lesen(`${f}/betrieb.json`)) ?? [];
      const weg = liste.find((x) => x.id === id);
      // Automatisch erzeugte Monatsbuchung gelöscht → diesen Monat nicht erneut erzeugen
      const vorlage = weg?.aus ? liste.find((x) => x.id === weg.aus) : undefined;
      if (vorlage?.monatlich && weg) vorlage.monatlich = { ...vorlage.monatlich, ohne: [...(vorlage.monatlich.ohne ?? []), weg.datum.slice(0, 7)] };
      return { dateien: [{ pfad: `${f}/betrieb.json`, inhalt: json(liste.filter((x) => x.id !== id)) }] };
    });
  }

  /** Abgelegte Fassungen der Verfahrensdokumentation (neueste zuerst) */
  get verfahrensdokus(): string[] {
    return [...this.dateien.keys()].filter((p) => p.startsWith('verfahrensdoku/')).sort().reverse();
  }

  /** Neue Fassung der Verfahrensdokumentation ablegen – alte Fassungen bleiben, alles wird unveränderbar archiviert */
  async verfahrensdokuAblegen(datei: { name: string; bytes: Uint8Array }): Promise<void> {
    if (!/\.pdf$/i.test(datei.name)) throw new Error('Bitte die Verfahrensdokumentation als PDF ablegen.');
    const pfad = `verfahrensdoku/${heute()}_${Date.now().toString(36)}_Verfahrensdokumentation.pdf`;
    await this.transaktion(`Verfahrensdokumentation: neue Fassung abgelegt (${datei.name})`, async () => ({ dateien: [{ pfad, inhalt: datei.bytes }] }));
    if ((this.gh as { v?: { token?: string } }).v?.token === 'server') archivAnstossen();
  }

  /** Monatlich wiederkehrende Ausgaben aller Firmen bis heute nachbuchen (idempotent, ein Eintrag im Protokoll) */
  async dauerbuchungenNachholen(): Promise<number> {
    if (this.nurLesen) return 0;
    const pfade = [...this.dateien.keys()].filter((p) => /^firmen\/[^/]+\/betrieb\.json$/.test(p));
    let offen = 0;
    for (const p of pfade) offen += faelligeDauerbuchungen((await this.jsonLesen(p)) ?? [], heute()).length;
    if (!offen) return 0;
    let anzahl = 0;
    await this.transaktion(`EÜR: ${offen} wiederkehrende Ausgabe(n) automatisch gebucht`, async (lesen) => {
      const dateien: Aenderung['dateien'] = [];
      anzahl = 0;
      for (const p of pfade) {
        const liste: Betriebsbuchung[] = (await lesen(p)) ?? [];
        const neu = faelligeDauerbuchungen(liste, heute());
        if (!neu.length) continue;
        anzahl += neu.length;
        dateien.push({ pfad: p, inhalt: json([...neu, ...liste].sort((x, y) => y.datum.localeCompare(x.datum))) });
      }
      return { dateien };
    });
    return anzahl;
  }

  /** Beleg zu einer Buchung nachreichen. Ändert keine Beträge – nur die fehlende Belegdatei kommt dazu (auch nach der Festschreibung, protokolliert). */
  async belegNachreichen(id: string, beleg: { name: string; bytes: Uint8Array }): Promise<void> {
    const f = `firmen/${this.fid()}`;
    const alt = this.aktiv?.betrieb.find((x) => x.id === id);
    await this.transaktion(`EÜR: Beleg nachgereicht zu ${alt ? `${alt.datum} · ${alt.beschreibung}` : id} (${beleg.name})`, async (lesen) => {
      const liste: Betriebsbuchung[] = (await lesen(`${f}/betrieb.json`)) ?? [];
      const b = liste.find((x) => x.id === id);
      if (!b) throw new Error('Buchung nicht gefunden.');
      if (b.beleg) throw new Error('Diese Buchung hat schon einen Beleg.');
      const endung = (beleg.name.match(/\.([a-z0-9]{2,5})$/i)?.[1] ?? 'pdf').toLowerCase();
      b.beleg = `${f}/belege/${b.datum.slice(0, 4)}/${b.datum}_${b.id}.${endung}`;
      b.belegName = beleg.name;
      return { dateien: [{ pfad: b.beleg, inhalt: beleg.bytes }, { pfad: `${f}/betrieb.json`, inhalt: json(liste) }] };
    });
  }

  /** Wiederholung einer monatlichen Ausgabe beenden: ab dem nächsten Monat wird nichts mehr gebucht. Beträge bleiben unverändert. */
  async dauerBeenden(id: string): Promise<void> {
    const f = `firmen/${this.fid()}`;
    const bis = heute().slice(0, 7);
    await this.transaktion(`EÜR: Monatliche Wiederholung beendet (letzter Monat ${bis})`, async (lesen) => {
      const liste: Betriebsbuchung[] = (await lesen(`${f}/betrieb.json`)) ?? [];
      const v = liste.find((x) => x.id === id);
      if (!v?.monatlich) throw new Error('Diese Buchung wiederholt sich nicht.');
      v.monatlich = { bis };
      return { dateien: [{ pfad: `${f}/betrieb.json`, inhalt: json(liste) }] };
    });
  }

  // -------------------------------------------------------------- Bank ----
  /**
   * Kontoauszug importieren: neue Umsätze übernehmen (Dubletten werden erkannt), Original ablegen
   * und eindeutige Zahlungseingänge automatisch den offenen Rechnungen zuordnen.
   */
  async kontoauszugImportieren(datei: { name: string; bytes: Uint8Array }): Promise<{ neu: number; doppelt: number; zugeordnet: string[]; format: string }> {
    const b = `firmen/${this.fid()}`;
    const ergebnis = liesKontoauszug(datei.bytes, datei.name);
    if (!ergebnis.umsaetze.length) throw new Error('In der Datei wurden keine Umsätze gefunden.');
    let info!: { neu: number; doppelt: number; zugeordnet: string[]; format: string };
    await this.transaktion(`Kontoauszug importiert: ${datei.name}`, async (lesen) => {
      const liste: Umsatz[] = (await lesen(`${b}/bank/umsaetze.json`)) ?? [];
      const index: FirmenIndex = (await lesen(`${b}/index.json`)) ?? structuredClone(LEER_INDEX);
      const vorhanden = new Set(liste.map((u) => u.id));
      const neue = ergebnis.umsaetze.filter((u) => !vorhanden.has(u.id));
      const zugeordnet: string[] = [];
      for (const u of neue) {
        const offen = index.rechnungen.filter((r) => r.art === 'rechnung' && r.status === 'ausgestellt' && !r.bezahltAm)
          .map((r) => ({ nummer: r.nummer, bruttoCent: r.bruttoCent, kundeName: r.kundeName }));
        const v = abgleich(u, offen);
        if (v?.sicher) {
          u.rechnung = v.nummer;
          u.zuordnung = 'automatisch';
          const r = index.rechnungen.find((x) => x.nummer === v.nummer)!;
          r.bezahltAm = u.datum;
          zugeordnet.push(v.nummer);
        }
      }
      const gesamt = [...neue, ...liste].sort((a, c) => c.datum.localeCompare(a.datum));
      info = { neu: neue.length, doppelt: ergebnis.umsaetze.length - neue.length, zugeordnet, format: ergebnis.format };
      const sauber = datei.name.replace(/[^\p{L}\p{N}._-]+/gu, '_');
      return {
        dateien: [
          { pfad: `${b}/bank/umsaetze.json`, inhalt: json(gesamt) },
          { pfad: `${b}/bank/importe/${heute()}_${Date.now()}_${sauber}`, inhalt: datei.bytes },
          ...(zugeordnet.length ? [{ pfad: `${b}/index.json`, inhalt: json(index) }] : []),
        ],
      };
    });
    return info;
  }

  /** Umsatz manuell einer Rechnung zuordnen (oder Zuordnung lösen / ignorieren). */
  async umsatzZuordnen(umsatzId: string, aktion: { nummer: string } | { loesen: true } | { ignorieren: boolean }): Promise<void> {
    const b = `firmen/${this.fid()}`;
    await this.transaktion('Zahlung zugeordnet', async (lesen) => {
      const liste: Umsatz[] = (await lesen(`${b}/bank/umsaetze.json`)) ?? [];
      const index: FirmenIndex = (await lesen(`${b}/index.json`)) ?? structuredClone(LEER_INDEX);
      const u = liste.find((x) => x.id === umsatzId);
      if (!u) throw new Error('Umsatz nicht gefunden.');
      if ('nummer' in aktion) {
        const r = index.rechnungen.find((x) => x.nummer === aktion.nummer);
        if (!r) throw new Error('Rechnung nicht gefunden.');
        u.rechnung = aktion.nummer;
        u.zuordnung = 'manuell';
        u.ignoriert = false;
        r.bezahltAm = u.datum;
      } else if ('loesen' in aktion) {
        const r = index.rechnungen.find((x) => x.nummer === u.rechnung);
        if (r && r.bezahltAm === u.datum) delete r.bezahltAm;
        delete u.rechnung;
        delete u.zuordnung;
      } else u.ignoriert = aktion.ignorieren;
      return { dateien: [{ pfad: `${b}/bank/umsaetze.json`, inhalt: json(liste) }, { pfad: `${b}/index.json`, inhalt: json(index) }] };
    });
  }

  // ------------------------------------------------------------ E-Mail ----
  /** Versandauftrag ablegen – die GitHub Action im Daten-Repository verschickt ihn. */
  async mailSenden(nummer: string, mail: { an: string; cc?: string; betreff: string; text: string; xml: boolean; anhaenge?: { pfad: string; name: string }[] }): Promise<void> {
    const fd = this.aktiv!;
    const m = versandPostfach(fd.firma.mail, loginEmail());
    if (!m?.adresse) throw new Error('Für den Versand fehlt eine Absender-Adresse – bitte mit deiner E-Mail-Adresse anmelden oder unter Firma → E-Mail-Versand ein Postfach eintragen.');
    if (!m.host) throw new Error(`Für ${m.adresse} kenne ich den Postausgangsserver nicht – bitte unter Firma → E-Mail-Versand („Anderer Anbieter“) eintragen.`);
    const e = fd.index.rechnungen.find((x) => x.nummer === nummer);
    if (!e && !mail.anhaenge) throw new Error('Rechnung nicht gefunden.');
    const id = `${new Date().toISOString().replace(/[:.]/g, '-')}_${nummer}`;
    const auftrag = {
      id, rechnung: nummer, erstellt: new Date().toISOString(), von: this.benutzer,
      an: mail.an, cc: mail.cc || undefined, bcc: m.kopieAnMich ? m.adresse : undefined,
      betreff: mail.betreff, text: mail.text,
      absender: { adresse: m.adresse, name: fd.firma.name },
      antwortAn: m.vomLogin ? m.adresse : fd.firma.email || m.adresse,
      server: { host: m.host, port: m.port, kennung: m.kennung },
      anhaenge: mail.anhaenge ?? [{ pfad: `${e!.pfad}.pdf`, name: `${nummer}.pdf` }, ...(mail.xml ? [{ pfad: `${e!.pfad}.xml`, name: `${nummer}_xrechnung.xml` }] : [])],
    };
    await this.transaktion(`E-Mail-Versand beauftragt: ${nummer} an ${mail.an}`, async () => ({
      dateien: [{ pfad: `firmen/${fd.firma.id}/postausgang/${id}.json`, inhalt: json(auftrag) }],
    }));
  }

  // ---------- Google Drive ----------
  drive?: { url: string; schluessel: string };

  async driveSpeichern(z: { url: string; schluessel: string } | null): Promise<void> {
    await this.transaktion(z ? 'Google-Drive-Sicherung eingerichtet' : 'Google-Drive-Sicherung entfernt', async () =>
      z ? { dateien: [{ pfad: 'einstellungen/google-drive.json', inhalt: json(z) }] } : { dateien: [], loeschen: ['einstellungen/google-drive.json'] });
  }

  async sicherungVermerken(e: SicherungEintrag): Promise<void> {
    const pfad = `firmen/${this.fid()}/sicherungen.json`;
    await this.transaktion(`Google-Drive-Sicherung: ${e.titel}`, async (lesen) => {
      const liste: SicherungEintrag[] = (await lesen(pfad)) ?? [];
      return { dateien: [{ pfad, inhalt: json([e, ...liste].slice(0, 100)) }] };
    });
  }

  // ---------- Angebote ----------
  async angebotSpeichern(a: Rechnung): Promise<void> {
    const pfad = `firmen/${this.fid()}/angebote.json`;
    await this.transaktion(a.nummer ? `Angebot ${a.nummer} geändert` : 'Angebotsentwurf gespeichert', async (lesen) => {
      const liste: Rechnung[] = (await lesen(pfad)) ?? [];
      const i = liste.findIndex((x) => x.id === a.id);
      if (i >= 0) liste[i] = a; else liste.unshift(a);
      return { dateien: [{ pfad, inhalt: json(liste) }] };
    });
  }

  async angebotLoeschen(id: string): Promise<void> {
    const pfad = `firmen/${this.fid()}/angebote.json`;
    await this.transaktion('Angebotsentwurf gelöscht', async (lesen) => {
      const liste: Rechnung[] = (await lesen(pfad)) ?? [];
      const a = liste.find((x) => x.id === id);
      if (a?.nummer) throw new Error('Fertige Angebote bleiben erhalten – bitte als „abgelehnt“ markieren.');
      return { dateien: [{ pfad, inhalt: json(liste.filter((x) => x.id !== id)) }] };
    });
  }

  /** Angebot fertigstellen: Nummer vergeben, PDF ablegen. */
  async angebotFertigstellen(a: Rechnung): Promise<Rechnung> {
    const fd = this.aktiv!;
    const b = `firmen/${fd.firma.id}`;
    const schriften = await this.schriften();
    let fertig!: Rechnung;
    await this.transaktion('Angebot erstellt', async (lesen) => {
      const firma: Firma = await lesen(`${b}/firma.json`);
      const liste: Rechnung[] = (await lesen(`${b}/angebote.json`)) ?? [];
      const index: FirmenIndex = (await lesen(`${b}/index.json`)) ?? structuredClone(LEER_INDEX);
      const kunden: Kunde[] = (await lesen(`${b}/kunden.json`)) ?? [];
      const nf = { ...firma, praefix: firma.angebotPraefix || 'AN' };
      const nk = 'angebot-' + kreis(nf, a.datum);
      const lfd = Math.max((index.nummernkreis[nk] ?? 0) + 1, 1);
      const nummer = rechnungsnummer(nf, a.datum, lfd);
      if (liste.some((x) => x.nummer === nummer)) throw new Error(`Angebotsnummer ${nummer} ist schon vergeben.`);
      fertig = { ...a, nummer, status: 'ausgestellt', angebotStatus: 'offen', ausgestelltAm: new Date().toISOString() };
      const pdf = await erzeugeRechnungsPdf(fertig, firma, kundeFuer(a, kunden), schriften, fd.logo ? { logo: fd.logo.bytes, logoTyp: fd.logo.typ } : {});
      index.nummernkreis[nk] = lfd;
      const i = liste.findIndex((x) => x.id === a.id);
      if (i >= 0) liste[i] = fertig; else liste.unshift(fertig);
      return {
        dateien: [
          { pfad: `${b}/angebote/${a.datum.slice(0, 4)}/${nummer}.pdf`, inhalt: pdf },
          { pfad: `${b}/angebote.json`, inhalt: json(liste) },
          { pfad: `${b}/index.json`, inhalt: json(index) },
        ],
      };
    });
    return fertig;
  }

  async angebotPdf(a: Rechnung): Promise<Uint8Array> {
    const p = `firmen/${this.fid()}/angebote/${a.datum.slice(0, 4)}/${a.nummer}.pdf`;
    const sha = this.dateien.get(p);
    if (!sha) throw new Error('PDF des Angebots nicht gefunden.');
    return this.gh.blobBytes(sha);
  }

  /** Aus einem Angebot einen Rechnungsentwurf machen. */
  async angebotZuRechnung(a: Rechnung): Promise<string> {
    const fd = this.aktiv!;
    const id = neueId();
    const de = (iso: string) => iso.split('-').reverse().join('.');
    const r: Rechnung = {
      id, art: 'rechnung', status: 'entwurf', datum: heute(), kundeId: a.kundeId, empfaenger: a.empfaenger, befreiung: a.befreiung, positionen: structuredClone(a.positionen),
      steuerfall: a.steuerfall, rabatt: a.rabatt, betreff: a.betreff, ihreReferenz: a.ihreReferenz, angebotNummer: a.nummer,
      einleitung: `Gemäß unserem Angebot ${a.nummer} vom ${de(a.datum)} berechnen wir Ihnen folgende Leistungen:`,
      zahlungstext: '', schlusstext: standardText(fd.firma, 'schluss'),
    };
    const b = `firmen/${fd.firma.id}`;
    await this.transaktion(`Rechnung aus Angebot ${a.nummer}`, async (lesen) => {
      const entwuerfe: Rechnung[] = (await lesen(`${b}/entwuerfe.json`)) ?? [];
      const liste: Rechnung[] = (await lesen(`${b}/angebote.json`)) ?? [];
      const x = liste.find((y) => y.id === a.id);
      if (x) { x.angebotStatus = 'angenommen'; x.rechnungId = id; }
      return { dateien: [{ pfad: `${b}/entwuerfe.json`, inhalt: json([r, ...entwuerfe]) }, { pfad: `${b}/angebote.json`, inhalt: json(liste) }] };
    });
    return id;
  }

  // ---------- Mahnwesen ----------
  async mahnungErstellen(nummer: string, o: { stufe: number; fristTage: number; gebuehrCent: number; text: string; schluss: string }): Promise<Mahnung> {
    const fd = this.aktiv!;
    const b = `firmen/${fd.firma.id}`;
    const schriften = await this.schriften();
    let neu!: Mahnung;
    await this.transaktion(`Mahnung erstellt: ${nummer}`, async (lesen) => {
      const index: FirmenIndex = await lesen(`${b}/index.json`);
      const e = index.rechnungen.find((x) => x.nummer === nummer);
      if (!e) throw new Error('Rechnung nicht gefunden.');
      if (e.bezahltAm) throw new Error('Die Rechnung ist bereits bezahlt.');
      const firma: Firma = await lesen(`${b}/firma.json`);
      const kunden: Kunde[] = (await lesen(`${b}/kunden.json`)) ?? [];
      const d = heute();
      const frist = plusTage(d, o.fristTage);
      const { brief } = mahnBrief({ stufe: o.stufe, e, firma, kunde: kundeFuer(e, kunden), datum: d, frist, gebuehrCent: o.gebuehrCent, text: o.text, schluss: o.schluss });
      const pdf = await erzeugeRechnungsPdf({ id: '', art: 'rechnung', status: 'ausgestellt', datum: d, kundeId: e.kundeId, positionen: [] }, firma,
        kundeFuer(e, kunden), schriften, { brief, ...(fd.logo ? { logo: fd.logo.bytes, logoTyp: fd.logo.typ } : {}) });
      const pfad = `${b}/mahnungen/${d.slice(0, 4)}/${nummer}-stufe${o.stufe}-${d}`;
      neu = { stufe: o.stufe, datum: d, frist, gebuehrCent: o.gebuehrCent, pfad };
      e.mahnungen = [...(e.mahnungen ?? []), neu];
      return { dateien: [{ pfad: `${pfad}.pdf`, inhalt: pdf }, { pfad: `${b}/index.json`, inhalt: json(index) }] };
    });
    return neu;
  }

  async mahnungVorschau(nummer: string, o: { stufe: number; fristTage: number; gebuehrCent: number; text: string; schluss: string }): Promise<Uint8Array> {
    const fd = this.aktiv!;
    const e = fd.index.rechnungen.find((x) => x.nummer === nummer)!;
    const kunde = kundeFuer(e, fd.kunden);
    const d = heute();
    const { brief } = mahnBrief({ stufe: o.stufe, e, firma: fd.firma, kunde, datum: d, frist: plusTage(d, o.fristTage), gebuehrCent: o.gebuehrCent, text: o.text, schluss: o.schluss });
    return erzeugeRechnungsPdf({ id: '', art: 'rechnung', status: 'entwurf', datum: d, kundeId: e.kundeId, positionen: [] }, fd.firma, kunde, await this.schriften(),
      { brief, entwurf: true, ...(fd.logo ? { logo: fd.logo.bytes, logoTyp: fd.logo.typ } : {}) });
  }

  async dateiPdf(pfad: string): Promise<Uint8Array> {
    const sha = this.dateien.get(pfad);
    if (!sha) throw new Error(`Datei ${pfad} nicht gefunden.`);
    return this.gh.blobBytes(sha);
  }

  /** Archivdatei laden und gegen die beim Ausstellen gespeicherte Prüfsumme kontrollieren. */
  async archivDatei(e: IndexEintrag, typ: 'pdf' | 'xml' | 'json'): Promise<{ bytes: Uint8Array; unveraendert: boolean }> {
    const sha = this.dateien.get(`${e.pfad}.${typ}`);
    if (!sha) throw new Error(`Archivdatei ${e.pfad}.${typ} fehlt!`);
    const bytes = await this.gh.blobBytes(sha);
    return { bytes, unveraendert: (await sha256(bytes)) === e.sha256[typ] };
  }

  /** Gesamtes Archiv der aktiven Firma als Dateiliste (für den Export). */
  archivPfade(): string[] {
    const b = `firmen/${this.fid()}/`;
    return [...this.dateien.keys()].filter((p) => p.startsWith(b)).sort();
  }

  async dateiBytes(pfad: string): Promise<Uint8Array> {
    const sha = this.dateien.get(pfad);
    if (!sha) throw new Error(`Datei fehlt: ${pfad}`);
    return this.gh.blobBytes(sha);
  }
}

/** Server-Betrieb: geschäftliche Änderungen kurz danach ins unveränderbare Archiv übernehmen (gebündelt). */
let archivTimer: ReturnType<typeof setTimeout> | undefined;
export function archivAnstossen(verzoegerung = 15000) {
  clearTimeout(archivTimer);
  archivTimer = setTimeout(() => { fetch('./api/archiv?aktion=abgleich', { method: 'POST', credentials: 'same-origin' }).catch(() => undefined); }, verzoegerung);
}
