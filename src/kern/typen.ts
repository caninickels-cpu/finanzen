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
  /** Gespeicherte Produkte/Leistungen zum schnellen Einfügen in Rechnungen und Angebote */
  produkte?: Produkt[];
  /** Optionale PIN für diesen Personen-Bereich */
  sperre?: import('./sperre').Sperre;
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

/** Steuersatz in Prozent: 19, 7, 0 oder ein eigener (z. B. 20 oder 25,5 für das Zielland) */
export type UstSatz = number;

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
/** Rechnungsart (steuerliche Behandlung der ganzen Rechnung) – angelehnt an Lexware Office */
export type Steuerfall =
  | 'inland' | 'bau13b' | 'eu_leistung' | 'eu_lieferung' | 'fernverkauf' | 'edienst'
  | 'drittland_leistung' | 'ausfuhr' | 'differenz' | 'photovoltaik';

export interface SteuerfallInfo {
  wert: Steuerfall;
  titel: string;
  gruppe: string;
  kurz: string;
  /** Umsatzsteuer-Kategorie nach EN 16931 (UNCL 5305) */
  kategorie: 'S' | 'AE' | 'K' | 'G' | 'O' | 'E' | 'Z';
  /** Pflichthinweis auf der Rechnung */
  hinweis: string;
  /** Befreiungsgrund in der E-Rechnung (BT-120/121) */
  grund?: string;
  grundCode?: string;
  kundeUstIdPflicht: boolean;
  firmaUstIdPflicht: boolean;
  /** Steuersatz je Position frei wählbar (sonst immer 0 %) */
  satzWaehlbar: boolean;
}

export const STEUERFAELLE: SteuerfallInfo[] = [
  { wert: 'inland', titel: 'Normale Rechnung', gruppe: '', kurz: '19 % / 7 % / 0 % / eigener Satz', kategorie: 'S', hinweis: '', kundeUstIdPflicht: false, firmaUstIdPflicht: false, satzWaehlbar: true },
  {
    wert: 'bau13b', titel: 'Bauleistung – Reverse Charge (§ 13b UStG)', gruppe: 'Firmenkunde in Deutschland', kurz: '0 % · Leistungsempfänger schuldet die Steuer', kategorie: 'AE',
    hinweis: 'Steuerschuldnerschaft des Leistungsempfängers (§ 13b Abs. 2 Nr. 4 i. V. m. Abs. 5 UStG).',
    grund: 'Steuerschuldnerschaft des Leistungsempfängers', grundCode: 'VATEX-EU-AE', kundeUstIdPflicht: true, firmaUstIdPflicht: false, satzWaehlbar: false,
  },
  {
    wert: 'eu_leistung', titel: 'EU-Ausland', gruppe: 'Firmenkunde in der EU', kurz: '0 % · Reverse Charge', kategorie: 'AE',
    hinweis: 'Steuerschuldnerschaft des Leistungsempfängers nach § 13b UStG (Leistungsort gemäß § 3a Abs. 2 UStG / Reverse Charge).',
    grund: 'Steuerschuldnerschaft des Leistungsempfängers', grundCode: 'VATEX-EU-AE', kundeUstIdPflicht: true, firmaUstIdPflicht: true, satzWaehlbar: false,
  },
  {
    wert: 'eu_lieferung', titel: 'Innergemeinschaftliche Lieferung (steuerfrei)', gruppe: 'Firmenkunde in der EU', kurz: '0 % · steuerfreie Warenlieferung', kategorie: 'K',
    hinweis: 'Steuerfreie innergemeinschaftliche Lieferung (§ 4 Nr. 1 Buchst. b i. V. m. § 6a UStG).',
    grund: 'Steuerfreie innergemeinschaftliche Lieferung', grundCode: 'VATEX-EU-IC', kundeUstIdPflicht: true, firmaUstIdPflicht: true, satzWaehlbar: false,
  },
  {
    wert: 'fernverkauf', titel: 'Fernverkauf – Umsatzsteuer des Ziellandes (OSS)', gruppe: 'Privatkunde in der EU', kurz: 'Satz des Ziellandes', kategorie: 'S',
    hinweis: 'Innergemeinschaftlicher Fernverkauf: Umsatzsteuer des Bestimmungslandes (§ 3c UStG), erklärt im OSS-Verfahren (§ 18j UStG).',
    kundeUstIdPflicht: false, firmaUstIdPflicht: false, satzWaehlbar: true,
  },
  {
    wert: 'edienst', titel: 'Elektronische Dienstleistung – Umsatzsteuer des Ziellandes (OSS)', gruppe: 'Privatkunde in der EU', kurz: 'Satz des Verbraucherlandes', kategorie: 'S',
    hinweis: 'Elektronisch erbrachte Dienstleistung: Umsatzsteuer des Mitgliedstaats des Leistungsempfängers (§ 3a Abs. 5 UStG), erklärt im OSS-Verfahren (§ 18j UStG).',
    kundeUstIdPflicht: false, firmaUstIdPflicht: false, satzWaehlbar: true,
  },
  {
    wert: 'drittland_leistung', titel: 'Drittland', gruppe: 'Kunde außerhalb der EU', kurz: '0 % · Leistungsort im Ausland', kategorie: 'O',
    hinweis: 'Nicht im Inland steuerbare Leistung gemäß § 3a Abs. 2 UStG (Not subject to German VAT).',
    grund: 'Nicht im Inland steuerbare Leistung', grundCode: 'VATEX-EU-O', kundeUstIdPflicht: false, firmaUstIdPflicht: false, satzWaehlbar: false,
  },
  {
    wert: 'ausfuhr', titel: 'Ausfuhrlieferung Drittland (steuerfrei)', gruppe: 'Kunde außerhalb der EU', kurz: '0 % · steuerfreie Warenlieferung', kategorie: 'G',
    hinweis: 'Steuerfreie Ausfuhrlieferung (§ 4 Nr. 1 Buchst. a i. V. m. § 6 UStG).',
    grund: 'Steuerfreie Ausfuhrlieferung', grundCode: 'VATEX-EU-G', kundeUstIdPflicht: false, firmaUstIdPflicht: true, satzWaehlbar: false,
  },
  {
    wert: 'differenz', titel: 'Gebrauchtwaren – Differenzbesteuerung (§ 25a UStG)', gruppe: 'Sonderfälle', kurz: 'ohne Steuerausweis', kategorie: 'E',
    hinweis: 'Gebrauchtgegenstände / Sonderregelung (Differenzbesteuerung nach § 25a UStG). Die Umsatzsteuer wird nicht gesondert ausgewiesen.',
    grund: 'Gebrauchtgegenstände / Sonderregelung', grundCode: 'VATEX-EU-F', kundeUstIdPflicht: false, firmaUstIdPflicht: false, satzWaehlbar: false,
  },
  {
    wert: 'photovoltaik', titel: 'Photovoltaikanlage – Nullsteuersatz (§ 12 Abs. 3 UStG)', gruppe: 'Sonderfälle', kurz: '0 %', kategorie: 'Z',
    hinweis: 'Umsatzsteuersatz 0 % nach § 12 Abs. 3 UStG (Lieferung und Installation einer Photovoltaikanlage).',
    kundeUstIdPflicht: false, firmaUstIdPflicht: false, satzWaehlbar: false,
  },
];

/** Vorschläge für den Befreiungsgrund, wenn in einer normalen Rechnung eine Position 0 % hat */
export const BEFREIUNGEN = [
  'Steuerfreie Leistung gemäß § 4 Nr. 8 UStG (Finanz- und Kreditumsätze)',
  'Steuerfreie Leistung gemäß § 4 Nr. 11 UStG (Versicherungsvermittlung)',
  'Steuerfreie Leistung gemäß § 4 Nr. 12 UStG (Vermietung von Grundstücken)',
  'Steuerfreie Leistung gemäß § 4 Nr. 14 UStG (Heilbehandlung)',
  'Steuerfreie Leistung gemäß § 4 Nr. 21 UStG (Unterricht / Bildung)',
  'Durchlaufender Posten – nicht steuerbar (§ 10 Abs. 1 Satz 5 UStG)',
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
  /** Grund für 0-%-Positionen in einer normalen Rechnung (Pflicht nach § 14 Abs. 4 Nr. 8 UStG) */
  befreiung?: string;
  /** Empfänger ohne Kundenstamm (frei eingegeben) */
  empfaenger?: Kunde;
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

/** Produkt oder Leistung, z. B. „Travel Day“ – Preis netto */
export interface Produkt {
  id: string;
  name: string;
  /** Zusätzlicher Text unter dem Namen (optional) */
  details?: string;
  einheit: string;
  preisCent: number;
  ustSatz: number;
}
