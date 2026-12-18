/**
 * Einnahmenüberschussrechnung (§ 4 Abs. 3 EStG) – Zufluss-/Abflussprinzip.
 * Gegliedert in Anlehnung an die Anlage EÜR. Ersetzt keine steuerliche Beratung.
 */
import type { IndexEintrag } from '../speicher/daten';

export type EuerKategorie =
  | 'waren' | 'fremd' | 'raum' | 'bewirtung' | 'geschenke' | 'telefon' | 'buero' | 'software' | 'fahrzeug' | 'reise' | 'werbung'
  | 'fortbildung' | 'versicherung' | 'gwg' | 'bank' | 'beratung' | 'sonstige' | 'ust_zahlung'
  | 'einnahme_sonstige' | 'ust_erstattung';

export const EUER_KATEGORIEN: { wert: EuerKategorie; text: string; einnahme?: boolean; ohneUst?: boolean }[] = [
  { wert: 'waren', text: 'Waren, Material, Rohstoffe' },
  { wert: 'fremd', text: 'Fremdleistungen' },
  { wert: 'raum', text: 'Miete & Raumkosten' },
  { wert: 'telefon', text: 'Telefon & Internet' },
  { wert: 'buero', text: 'Büromaterial & Porto' },
  { wert: 'software', text: 'Software & Lizenzen' },
  { wert: 'fahrzeug', text: 'Fahrzeugkosten' },
  { wert: 'reise', text: 'Reisekosten' },
  { wert: 'werbung', text: 'Werbung & Marketing' },
  { wert: 'bewirtung', text: 'Bewirtung (70 % abziehbar)' },
  { wert: 'geschenke', text: 'Geschenke an Geschäftspartner (bis 50 € netto/Person/Jahr)' },
  { wert: 'fortbildung', text: 'Fortbildung & Fachliteratur' },
  { wert: 'versicherung', text: 'Versicherungen & Beiträge', ohneUst: true },
  { wert: 'gwg', text: 'Geringwertige Wirtschaftsgüter (bis 800 € netto)' },
  { wert: 'bank', text: 'Bank- & Kontoführungsgebühren', ohneUst: true },
  { wert: 'beratung', text: 'Rechts- & Steuerberatung' },
  { wert: 'sonstige', text: 'Sonstige Betriebsausgaben' },
  { wert: 'ust_zahlung', text: 'An das Finanzamt gezahlte Umsatzsteuer', ohneUst: true },
  { wert: 'einnahme_sonstige', text: 'Sonstige Betriebseinnahmen', einnahme: true },
  { wert: 'ust_erstattung', text: 'Vom Finanzamt erstattete Umsatzsteuer', einnahme: true, ohneUst: true },
];

export interface Betriebsbuchung {
  id: string;
  datum: string; // Tag der Zahlung (Abfluss/Zufluss)
  beschreibung: string;
  kategorie: EuerKategorie;
  bruttoCent: number; // positiv
  ustSatz: 0 | 7 | 19;
  beleg?: string; // Pfad im Daten-Repository
  belegName?: string;
  quelle?: string; // z. B. "Eingang: RE-123 von X"
  /** Korrekturbuchung (Storno) zu einer festgeschriebenen Buchung: negativer Betrag, verweist auf das Original */
  korrekturZu?: string;
  /** Diese Buchung wurde durch eine Korrekturbuchung aufgehoben */
  korrigiertDurch?: string;
}

/**
 * Festschreibung (GoBD Rz. 107 ff.): Buchungen eines Monats werden am 11. des Folgemonats festgeschrieben
 * (spätestens zum Termin der Umsatzsteuer-Voranmeldung). Danach ändern oder löschen nicht mehr möglich –
 * nur noch eine Korrekturbuchung, die das Original sichtbar aufhebt.
 */
export function festgeschrieben(datum: string, heute: string): boolean {
  const [j, m] = datum.slice(0, 7).split('-').map(Number);
  const frist = new Date(Date.UTC(j, m, 11)); // 11. des Folgemonats (Monat ist 0-basiert → m = Folgemonat)
  return heute >= frist.toISOString().slice(0, 10);
}

export function nettoUndSteuer(b: Pick<Betriebsbuchung, 'bruttoCent' | 'ustSatz'>, kleinunternehmer: boolean): { netto: number; steuer: number } {
  if (kleinunternehmer || !b.ustSatz) return { netto: b.bruttoCent, steuer: 0 };
  const netto = Math.round((b.bruttoCent * 100) / (100 + b.ustSatz));
  return { netto, steuer: b.bruttoCent - netto };
}

export interface EuerAuswertung {
  jahr: string;
  kleinunternehmer: boolean;
  umsatzNetto: number; // Zeile: Betriebseinnahmen (netto bzw. brutto bei KU)
  umsatzsteuer: number; // vereinnahmte USt
  sonstigeEinnahmen: number;
  ustErstattung: number;
  einnahmenGesamt: number;
  ausgaben: { kategorie: EuerKategorie; text: string; netto: number }[];
  vorsteuer: number;
  ustZahlungen: number;
  ausgabenGesamt: number;
  ergebnis: number;
  /** nicht abziehbarer Teil der Bewirtung (30 %) – zur Info */
  nichtAbziehbar: number;
  rechnungen: { nummer: string; datum: string; kunde: string; netto: number; ust: number }[];
}

/** Rechnungen zählen im Jahr des Zahlungseingangs (bezahltAm). */
/** Zeitraum: Jahr ("2026") oder von–bis (ISO, jeweils einschließlich) */
export type EuerZeitraum = string | { von: string; bis: string };
const drin = (d: string | undefined, z: EuerZeitraum) => !!d && (typeof z === 'string' ? d.startsWith(z) : d >= z.von && d <= z.bis);

export function auswertung(zeitraum: EuerZeitraum, rechnungen: IndexEintrag[], buchungen: Betriebsbuchung[], kleinunternehmer: boolean): EuerAuswertung {
  const jahr = typeof zeitraum === 'string' ? zeitraum : `${zeitraum.von} – ${zeitraum.bis}`;
  // Zufluss: bezahlte Rechnungen. Wurde eine bezahlte Rechnung storniert und das Geld erstattet,
  // mindert die Stornorechnung (negative Beträge) die Einnahmen im Jahr der Erstattung.
  const bezahlt = rechnungen.filter((r) => (r.art === 'rechnung' || r.art === 'storno') && drin(r.bezahltAm, zeitraum));
  const liste = bezahlt.map((r) => ({ nummer: r.nummer, datum: r.bezahltAm!, kunde: r.kundeName, netto: r.nettoCent, ust: r.bruttoCent - r.nettoCent }));
  const umsatzNetto = liste.reduce((s, r) => s + r.netto, 0);
  const umsatzsteuer = liste.reduce((s, r) => s + r.ust, 0);
  const imJahr = buchungen.filter((b) => drin(b.datum, zeitraum));
  let sonstigeEinnahmen = 0, ustErstattung = 0, vorsteuer = 0, ustZahlungen = 0, nichtAbziehbar = 0;
  const proKat = new Map<EuerKategorie, number>();
  for (const b of imJahr) {
    const { netto, steuer } = nettoUndSteuer(b, kleinunternehmer);
    if (b.kategorie === 'einnahme_sonstige') { sonstigeEinnahmen += netto; vorsteuer -= 0; continue; }
    if (b.kategorie === 'ust_erstattung') { ustErstattung += b.bruttoCent; continue; }
    if (b.kategorie === 'ust_zahlung') { ustZahlungen += b.bruttoCent; continue; }
    // Bewirtung: nur 70 % der Nettokosten sind Betriebsausgabe (§ 4 Abs. 5 Nr. 2 EStG), die Vorsteuer voll
    const abziehbar = b.kategorie === 'bewirtung' ? Math.round(netto * 0.7) : netto;
    if (b.kategorie === 'bewirtung') nichtAbziehbar += netto - abziehbar;
    proKat.set(b.kategorie, (proKat.get(b.kategorie) ?? 0) + abziehbar);
    vorsteuer += steuer;
  }
  const ausgaben = EUER_KATEGORIEN.filter((k) => proKat.has(k.wert)).map((k) => ({ kategorie: k.wert, text: k.text, netto: proKat.get(k.wert)! }));
  const einnahmenGesamt = umsatzNetto + umsatzsteuer + sonstigeEinnahmen + ustErstattung;
  const ausgabenGesamt = ausgaben.reduce((s, a) => s + a.netto, 0) + vorsteuer + ustZahlungen;
  return {
    jahr, kleinunternehmer, umsatzNetto, umsatzsteuer, sonstigeEinnahmen, ustErstattung, einnahmenGesamt,
    ausgaben, vorsteuer, ustZahlungen, ausgabenGesamt, ergebnis: einnahmenGesamt - ausgabenGesamt, nichtAbziehbar, rechnungen: liste,
  };
}

/** Hinweise zu einer Buchung, bevor sie gespeichert wird (GWG-Grenze, 10-Tage-Regel, Geschenke) */
export function buchungsHinweise(b: Pick<Betriebsbuchung, 'kategorie' | 'bruttoCent' | 'ustSatz' | 'datum'>, kleinunternehmer: boolean): string[] {
  const h: string[] = [];
  const { netto } = nettoUndSteuer(b, kleinunternehmer);
  if (b.kategorie === 'gwg' && netto > 80000) h.push('Über 800 € netto ist das kein GWG mehr: Das Wirtschaftsgut muss über die Nutzungsdauer abgeschrieben werden (AfA). In WISO Steuer als Anlagegut mit Abschreibung (AfA) erfassen statt hier als Betriebsausgabe.');
  if (b.kategorie !== 'gwg' && b.kategorie !== 'ust_zahlung' && b.kategorie !== 'einnahme_sonstige' && b.kategorie !== 'ust_erstattung' && b.kategorie !== 'raum' && b.kategorie !== 'versicherung' && b.kategorie !== 'beratung' && b.kategorie !== 'fremd' && netto > 80000)
    h.push('Ein Betrag über 800 € netto – falls das ein Gegenstand ist, den ihr länger als ein Jahr nutzt (z. B. Laptop, Fahrrad), muss er abgeschrieben werden (AfA).');
  if (b.kategorie === 'geschenke' && netto > 5000) h.push('Geschenke über 50 € netto pro Person und Jahr sind nicht als Betriebsausgabe abziehbar.');
  if ((b.kategorie === 'ust_zahlung' || b.kategorie === 'ust_erstattung') && /-01-(0[1-9]|10)$/.test(b.datum))
    h.push('Zahlung zwischen 1. und 10. Januar: Umsatzsteuer-Zahlungen für das Vorjahr gehören nach der 10-Tage-Regel (§ 11 EStG) noch ins alte Jahr. Dann das Datum auf den 31.12. setzen.');
  if (b.kategorie === 'bewirtung') h.push('Bewirtungsbeleg aufheben und Anlass sowie Teilnehmer notieren (z. B. in der Beschreibung).');
  return h;
}

/** Kleinunternehmer-Grenzen (§ 19 UStG seit 2025): Vorjahr max. 25.000 €, laufendes Jahr max. 100.000 € Umsatz */
export function kleinunternehmerWarnung(rechnungen: IndexEintrag[], jahr: number): string | undefined {
  const summe = (j: number) => rechnungen.filter((r) => r.datum.startsWith(String(j)) && r.status !== 'storniert' && (r.art === 'rechnung' || r.art === 'storno')).reduce((s, r) => s + r.bruttoCent, 0);
  const vj = summe(jahr - 1), lj = summe(jahr);
  if (lj > 10000000) return `Achtung: Der Umsatz ${jahr} liegt über 100.000 €. Ab dem Umsatz, der die Grenze überschreitet, gilt die Kleinunternehmerregelung nicht mehr – Rechnungen müssen ab dann Umsatzsteuer ausweisen. In den Firmendaten den Kleinunternehmer-Haken entfernen und das Finanzamt informieren.`;
  if (vj > 2500000) return `Der Umsatz ${jahr - 1} lag über 25.000 €. Dann ist die Kleinunternehmerregelung ${jahr} nicht mehr möglich – bitte prüfen und ggf. in den Firmendaten abschalten.`;
  if (lj > 2000000) return `Hinweis: Der Umsatz ${jahr} nähert sich 25.000 €. Liegt er am Jahresende darüber, ist die Kleinunternehmerregelung im nächsten Jahr nicht mehr möglich.`;
  return undefined;
}
