/** Datenmodell. Beträge immer in Cent (Ganzzahl), Mengen als Dezimal-Text ("1.5"). */

export interface Firma {
  id: string;
  name: string;
  inhaber?: string;
  strasse: string;
  plz: string;
  ort: string;
  land: string; // ISO 3166-1 alpha-2, z. B. "DE"
  telefon: string;
  email: string;
  web?: string;
  steuernummer?: string;
  ustIdNr?: string;
  kleinunternehmer: boolean;
  bank?: string;
  iban: string;
  bic?: string;
  /** Kürzel für die Rechnungsnummer, z. B. "RE" */
  praefix: string;
  /** Aufbau der Rechnungsnummer, z. B. "{KZ}-{JJJJ}-{NR}" */
  nummernFormat?: string;
  /** Stellen der laufenden Nummer (Standard 4 → 0001) */
  nummerStellen?: number;
  /** Erste laufende Nummer je Nummernkreis (Jahr), z. B. beim Umstieg von einem anderen Programm */
  startNummern?: Record<string, number>;
  zahlungszielTage: number;
  fusstext?: string;
  /** Standardtexte für neue Rechnungen (leer = Text weglassen) */
  texte?: { einleitung?: string; zahlung?: string; schluss?: string; angebotEinleitung?: string; angebotSchluss?: string };
  /** Mahnwesen: Texte je Stufe, Gebühren (Cent), Frist in Tagen */
  mahnwesen?: { texte?: string[]; schluss?: string; gebuehrenCent?: number[]; fristTage?: number };
  /** Kürzel für Angebotsnummern (Standard "AN") */
  angebotPraefix?: string;
  /** Eigene gespeicherte Textbausteine */
  textBausteine?: { art: 'einleitung' | 'zahlung' | 'schluss'; text: string }[];
  mail?: MailEinstellung;
  /** Briefkopf: Zeile unter dem Logo/Namen oben rechts, z. B. "Fotografie · Bildbearbeitung" */
  kopfzeile?: string;
  /** Kleine Absenderzeile über der Kundenanschrift. Leer = "Name · Straße · PLZ Ort" */
  absenderZeile?: string;
  /** Akzentfarbe für Überschrift und Tabellenkopf im PDF (#rrggbb) */
  farbe?: string;
  /** Fußzeile: bis zu 4 Spalten, jeweils mehrzeilig. Leer = automatisch aus den Firmendaten */
  fussSpalten?: string[];
}

export type MailAnbieter = 'gmail' | 'gmx' | 'icloud' | 'andere';

export interface MailEinstellung {
  anbieter: MailAnbieter;
  adresse: string; // Absender = Anmeldename beim Postfach
  host: string;
  port: number;
  kennung: string; // Name des GitHub-Secrets: MAIL_PASSWORT_<KENNUNG>
  kopieAnMich: boolean;
  betreff: string;
  text: string;
}

export const MAIL_VORLAGEN: Record<MailAnbieter, { host: string; port: number; kennung: string; name: string }> = {
  gmail: { host: 'smtp.gmail.com', port: 465, kennung: 'GMAIL', name: 'Google Mail' },
  gmx: { host: 'mail.gmx.net', port: 587, kennung: 'GMX', name: 'GMX' },
  icloud: { host: 'smtp.mail.me.com', port: 587, kennung: 'ICLOUD', name: 'iCloud (Mac)' },
  andere: { host: '', port: 587, kennung: 'MAIL', name: 'Anderer Anbieter' },
};

export const STANDARD_BETREFF = 'Rechnung {nummer} von {firma}';
export const STANDARD_TEXT = `Guten Tag,

anbei erhalten Sie unsere Rechnung {nummer} vom {datum} über {betrag}.
Bitte überweisen Sie den Betrag bis zum {faellig} auf das in der Rechnung angegebene Konto.

Die Rechnung ist eine E-Rechnung im ZUGFeRD-Format (PDF mit eingebetteten XML-Daten) und kann direkt in Ihre Buchhaltung übernommen werden.

Vielen Dank und freundliche Grüße
{absender}`;

export interface Kunde {
  id: string;
  kundennummer: string;
  name: string;
  zusatz?: string;
  strasse: string;
  plz: string;
  ort: string;
  land: string;
  email?: string;
  ustIdNr?: string;
  leitwegId?: string;
  istUnternehmen: boolean;
}

export type UstSatz = 19 | 7;

export interface Position {
  beschreibung: string;
  menge: string;
  einheit: string; // UN/ECE Rec. 20 Code, z. B. HUR, C62
  einzelpreisCent: number;
  ustSatz: UstSatz;
  /** Rabatt auf diese Position in Prozent, z. B. "10" oder "12,5" */
  rabattProzent?: string;
}

/** Steuerliche Behandlung der ganzen Rechnung */
export type Steuerfall = 'inland' | 'eu_leistung' | 'eu_lieferung' | 'ausfuhr' | 'drittland_leistung';

export interface SteuerfallInfo {
  wert: Steuerfall;
  titel: string;
  kurz: string;
  /** Umsatzsteuer-Kategorie nach EN 16931 (UNCL 5305) */
  kategorie: 'S' | 'AE' | 'K' | 'G' | 'O';
  /** Pflichthinweis auf der Rechnung */
  hinweis: string;
  /** Befreiungsgrund in der E-Rechnung (BT-120) */
  grund?: string;
  grundCode?: string;
  kundeUstIdPflicht: boolean;
  firmaUstIdPflicht: boolean;
}

export const STEUERFAELLE: SteuerfallInfo[] = [
  { wert: 'inland', titel: 'Inland', kurz: '19 % / 7 %', kategorie: 'S', hinweis: '', kundeUstIdPflicht: false, firmaUstIdPflicht: false },
  {
    wert: 'eu_leistung', titel: 'EU-Firmenkunde – Dienstleistung', kurz: '0 % · Reverse Charge', kategorie: 'AE',
    hinweis: 'Steuerschuldnerschaft des Leistungsempfängers (Reverse Charge) – die Umsatzsteuer schuldet der Leistungsempfänger.',
    grund: 'Steuerschuldnerschaft des Leistungsempfängers', grundCode: 'VATEX-EU-AE', kundeUstIdPflicht: true, firmaUstIdPflicht: true,
  },
  {
    wert: 'eu_lieferung', titel: 'EU-Firmenkunde – Warenlieferung', kurz: '0 % · innergemeinschaftliche Lieferung', kategorie: 'K',
    hinweis: 'Steuerfreie innergemeinschaftliche Lieferung (§ 4 Nr. 1 Buchst. b i. V. m. § 6a UStG).',
    grund: 'Steuerfreie innergemeinschaftliche Lieferung', grundCode: 'VATEX-EU-IC', kundeUstIdPflicht: true, firmaUstIdPflicht: true,
  },
  {
    wert: 'ausfuhr', titel: 'Außerhalb der EU – Warenlieferung', kurz: '0 % · Ausfuhrlieferung', kategorie: 'G',
    hinweis: 'Steuerfreie Ausfuhrlieferung (§ 4 Nr. 1 Buchst. a i. V. m. § 6 UStG).',
    grund: 'Steuerfreie Ausfuhrlieferung', grundCode: 'VATEX-EU-G', kundeUstIdPflicht: false, firmaUstIdPflicht: true,
  },
  {
    wert: 'drittland_leistung', titel: 'Außerhalb der EU – Dienstleistung', kurz: '0 % · nicht im Inland steuerbar', kategorie: 'O',
    hinweis: 'Nicht im Inland steuerbare Leistung (Leistungsort im Ausland, § 3a Abs. 2 UStG).',
    grund: 'Nicht im Inland steuerbare Leistung', grundCode: 'VATEX-EU-O', kundeUstIdPflicht: false, firmaUstIdPflicht: false,
  },
];

export const steuerfallInfo = (w?: Steuerfall) => STEUERFAELLE.find((x) => x.wert === (w ?? 'inland'))!;

export const LAENDER: Record<string, string> = {
  DE: 'Deutschland', AT: 'Österreich', CH: 'Schweiz', LI: 'Liechtenstein', NL: 'Niederlande', BE: 'Belgien', LU: 'Luxemburg', FR: 'Frankreich',
  IT: 'Italien', ES: 'Spanien', PT: 'Portugal', DK: 'Dänemark', SE: 'Schweden', FI: 'Finnland', PL: 'Polen', CZ: 'Tschechien',
  SK: 'Slowakei', HU: 'Ungarn', SI: 'Slowenien', HR: 'Kroatien', RO: 'Rumänien', BG: 'Bulgarien', GR: 'Griechenland', IE: 'Irland',
  EE: 'Estland', LV: 'Lettland', LT: 'Litauen', MT: 'Malta', CY: 'Zypern', GB: 'Vereinigtes Königreich', NO: 'Norwegen',
  US: 'USA', CA: 'Kanada', AU: 'Australien', TR: 'Türkei', AE: 'Vereinigte Arabische Emirate', CN: 'China', JP: 'Japan',
};

export const EU_LAENDER = ['AT', 'BE', 'BG', 'CY', 'CZ', 'DE', 'DK', 'EE', 'ES', 'FI', 'FR', 'GR', 'HR', 'HU', 'IE', 'IT', 'LT', 'LU', 'LV', 'MT', 'NL', 'PL', 'PT', 'RO', 'SE', 'SI', 'SK'];

/** Rabatt auf die gesamte Rechnung */
export interface Gesamtrabatt {
  art: 'prozent' | 'betrag';
  /** "5" (Prozent) bzw. "50,00" (Euro, netto) */
  wert: string;
  text?: string;
}

export type RechnungsArt = 'rechnung' | 'storno' | 'angebot';
export type RechnungsStatus = 'entwurf' | 'ausgestellt' | 'storniert';

export interface Rechnung {
  id: string;
  art: RechnungsArt;
  status: RechnungsStatus;
  nummer?: string;
  datum: string; // ISO yyyy-mm-dd
  leistungVon?: string;
  leistungBis?: string;
  faelligAm?: string;
  betreff?: string;
  einleitung?: string;
  bemerkung?: string;
  /** Zahlungshinweis unter den Summen (undefined = Standardtext) */
  zahlungstext?: string;
  /** Angebot: gültig bis */
  gueltigBis?: string;
  /** Angebot: Stand beim Kunden */
  angebotStatus?: 'offen' | 'angenommen' | 'abgelehnt';
  /** Angebot: daraus erstellte Rechnung (Entwurf-ID bzw. Nummer) */
  rechnungId?: string;
  rechnungNummer?: string;
  /** Rechnung: zugrunde liegendes Angebot */
  angebotNummer?: string;
  /** Zahlungsziel nur für diese Rechnung (0 = sofort nach Erhalt); leer = Standard der Firma */
  zahlungszielTage?: number;
  /** Schlusstext (undefined = Standard der Firma) */
  schlusstext?: string;
  ihreReferenz?: string; // Bestellnummer o. ä. des Kunden (BT-10, falls keine Leitweg-ID)
  kundeId: string;
  positionen: Position[];
  steuerfall?: Steuerfall;
  rabatt?: Gesamtrabatt;
  bezug?: { nummer: string; datum: string }; // bei Storno: Originalrechnung
  /** Abbilder der Stammdaten zum Zeitpunkt des Ausstellens */
  firma?: Firma;
  kunde?: Kunde;
  ausgestelltAm?: string;
  bezahltAm?: string;
}

/** Einheiten nach UN/ECE Recommendation 20 (Pflicht in der E-Rechnung). */
export const EINHEITEN: { code: string; text: string }[] = [
  { code: 'C62', text: 'Stk.' },
  { code: 'HUR', text: 'Std.' },
  { code: 'MIN', text: 'Min.' },
  { code: 'DAY', text: 'Tag(e)' },
  { code: 'WEE', text: 'Woche(n)' },
  { code: 'MON', text: 'Monat(e)' },
  { code: 'LS', text: 'pauschal' },
  { code: 'KMT', text: 'km' },
  { code: 'MTR', text: 'm' },
  { code: 'MTK', text: 'm²' },
  { code: 'KGM', text: 'kg' },
  { code: 'LTR', text: 'l' },
];

export function einheitText(code: string): string {
  return EINHEITEN.find((e) => e.code === code)?.text ?? code;
}
